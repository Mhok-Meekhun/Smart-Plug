import {
  availabilityPayloadSchema,
  commandAcknowledgementPayloadSchema,
  deviceStatePayloadSchema,
  deviceTopic,
  parseDeviceTopic,
  relayCommandPayloadSchema,
  telemetryPayloadSchema,
  topicDeviceIdMatchesPayload
} from "@smart-home/contracts";
import { nextRepeatingRun } from "@smart-home/domain";
import mqtt, { type MqttClient } from "mqtt";
import { Pool } from "pg";
import { z } from "zod";
import type { WorkerConfig } from "./config.js";
import { RealtimePublisher } from "./realtime.js";
import { canSyncCurrentLimit } from "./limit-sync.js";

const uuidSchema = z.string().uuid();
const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

interface OutboxCommand {
  command_id: string;
  device_id: string;
  desired_relay_state: boolean;
  current_limit_revision: number;
  requested_at: Date;
  expires_at: Date;
}

interface DueSchedule {
  id: string;
  device_id: string;
  created_by: string;
  kind: "ONCE" | "REPEATING";
  desired_relay_state: boolean;
  timezone: string;
  local_time: string | null;
  weekdays: number[];
  next_run_at: Date;
  eligible: boolean;
}

export class IotWorker {
  private readonly pool: Pool;
  private readonly realtime: RealtimePublisher;
  private readonly mqtt: MqttClient;
  private stopping = false;
  private mqttReady = false;
  private lastMaintenanceAt = 0;
  private lastCurrentLimitSyncAt = 0;
  private readonly deviceBootTimes = new Map<string, number>();
  private readonly deviceBootLimitRevisions = new Map<string, number>();

  constructor(private readonly config: WorkerConfig) {
    this.pool = new Pool({
      connectionString: config.DATABASE_URL,
      max: 3,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      query_timeout: 8_000,
      keepAlive: true,
    });
    this.realtime = new RealtimePublisher(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY);
    this.mqtt = mqtt.connect(config.MQTT_URL, {
      username: config.MQTT_USERNAME,
      password: config.MQTT_PASSWORD,
      clientId: config.MQTT_CLIENT_ID,
      clean: config.RELAY_PILOT_ENABLED,
      resubscribe: false,
      reconnectPeriod: 1_000,
      connectTimeout: 20_000,
      rejectUnauthorized: true,
      ...(config.MQTT_CA_PEM ? { ca: config.MQTT_CA_PEM.replaceAll("\\n", "\n") } : {})
    });
  }

  async start() {
    this.mqtt.on("connect", () => {
      this.log("info", "mqtt_connected");
      const base = `v1/devices/${this.config.TELEMETRY_ONLY ? this.config.MQTT_DEVICE_ID : "+"}`;
      const topics = [`${base}/telemetry`, `${base}/availability`];
      if (!this.config.TELEMETRY_ONLY || this.config.RELAY_PILOT_ENABLED) topics.push(`${base}/state`, `${base}/acks`);
      this.mqtt.subscribe(topics, { qos: 1 }, (error, subscriptions) => {
        this.mqttReady = !error && this.mqtt.connected &&
          subscriptions?.length === topics.length && subscriptions.every(({ qos }) => qos === 1);
        if (!this.mqttReady) {
          this.log("error", "mqtt_subscription_failed", { topics, message: error?.message });
        }
      });
    });
    this.mqtt.on("close", () => { this.mqttReady = false; });
    this.mqtt.on("message", (topic, payload, packet) => void this.handleMessage(topic, payload, packet.retain));
    this.mqtt.on("error", (error) => this.log("error", "mqtt_error", { message: error.message }));
    void this.runOutbox();
  }

  async stop() {
    this.stopping = true;
    await new Promise<void>((resolve, reject) =>
      this.mqtt.end(false, {}, (error) => error ? reject(error) : resolve())
    );
    await this.realtime.close();
    await this.pool.end();
  }

  private async handleMessage(topic: string, bytes: Buffer, retained: boolean) {
    const parsedTopic = parseDeviceTopic(topic);
    if (!parsedTopic || parsedTopic.kind === "commands") return;
    if (this.config.TELEMETRY_ONLY && parsedTopic.deviceId !== this.config.MQTT_DEVICE_ID) return;
    if (this.config.TELEMETRY_ONLY && (parsedTopic.kind === "state" || parsedTopic.kind === "acks") &&
        (!this.config.RELAY_PILOT_ENABLED || retained)) return;
    if (!uuidSchema.safeParse(parsedTopic.deviceId).success) {
      this.log("warn", "invalid_device_topic", { topic }); return;
    }
    let json: unknown;
    try { json = JSON.parse(bytes.toString("utf8")); }
    catch { this.log("warn", "invalid_json", { topic }); return; }

    if (!topicDeviceIdMatchesPayload(parsedTopic.deviceId, json)) {
      this.log("warn", "topic_payload_device_id_mismatch", { topic });
      return;
    }

    try {
      if (parsedTopic.kind === "telemetry") await this.ingestTelemetry(telemetryPayloadSchema.parse(json));
      else if (parsedTopic.kind === "state") await this.ingestState(deviceStatePayloadSchema.parse(json));
      else if (parsedTopic.kind === "availability") await this.ingestAvailability(availabilityPayloadSchema.parse(json));
      else if (parsedTopic.kind === "acks") await this.ingestAcknowledgement(commandAcknowledgementPayloadSchema.parse(json));
    } catch (error) {
      this.log("warn", "message_rejected", { topic, message: error instanceof Error ? error.message : "unknown" });
    }
  }

  private async ingestTelemetry(message: z.infer<typeof telemetryPayloadSchema>) {
    const result = await this.pool.query<{ home_id: string }>(`
      with inserted as (
        insert into public.telemetry_readings
          (message_id, device_id, sequence, device_timestamp, voltage_v, current_a, power_w, energy_kwh,
           frequency_hz, power_factor, signal_strength_dbm, boot_id, session_energy_kwh, phase_relation)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        on conflict (device_id, message_id) do nothing
        returning device_id
      ), updated as (
        insert into public.device_states
          (device_id, connection_status, voltage_v, current_a, power_w, energy_kwh, sequence, last_seen_at)
        select $2, 'ONLINE', $5, $6, $7, $8, $3, now() from inserted
        on conflict (device_id) do update set
          connection_status='ONLINE', voltage_v=excluded.voltage_v,
          current_a=excluded.current_a, power_w=excluded.power_w,
          energy_kwh=excluded.energy_kwh, sequence=excluded.sequence,
          last_seen_at=excluded.last_seen_at
        where public.device_states.sequence is null or excluded.sequence >= public.device_states.sequence
        returning device_id
      )
      select d.home_id from updated join public.devices d on d.id=updated.device_id
    `, [message.messageId, message.deviceId, message.sequence, message.deviceTimestamp,
      message.voltageV, message.currentA, message.powerW, message.energyKwh,
      message.frequencyHz ?? null, message.powerFactor ?? null, message.rssiDbm ?? null,
      message.bootId ?? null, message.sessionEnergyKwh ?? null, message.phaseRelation ?? null]);
    const homeId = result.rows[0]?.home_id;
    if (homeId) await this.realtime.publish(homeId, "telemetry.updated", { ...message });
  }

  private async ingestState(message: z.infer<typeof deviceStatePayloadSchema>) {
    const priorBoot = this.deviceBootTimes.get(message.deviceId);
    if (message.bootTimestampMs && priorBoot && message.bootTimestampMs > priorBoot) {
      this.deviceBootTimes.delete(message.deviceId);
      this.deviceBootLimitRevisions.delete(message.deviceId);
    }
    const result = await this.pool.query<{ home_id: string }>(`
      insert into public.device_states
        (device_id, connection_status, relay_state, voltage_v, current_a, power_w, energy_kwh, sequence, last_seen_at,
          applied_limit_revision, current_limit_status)
      values ($1,'ONLINE',$2,$3,$4,$5,$6,$7,now(),$8,$9)
      on conflict (device_id) do update set relay_state=excluded.relay_state,
        connection_status='ONLINE', voltage_v=coalesce(excluded.voltage_v, public.device_states.voltage_v),
        current_a=coalesce(excluded.current_a, public.device_states.current_a),
        power_w=coalesce(excluded.power_w, public.device_states.power_w),
        energy_kwh=coalesce(excluded.energy_kwh, public.device_states.energy_kwh),
        sequence=excluded.sequence, last_seen_at=excluded.last_seen_at,
        applied_limit_revision=excluded.applied_limit_revision, current_limit_status=excluded.current_limit_status
      where public.device_states.sequence is null or excluded.sequence >= public.device_states.sequence
      returning (select home_id from public.devices where id=$1) as home_id
    `, [message.deviceId, message.relayState, message.voltageV ?? null, message.currentA ?? null, message.powerW ?? null, message.energyKwh ?? null, message.sequence,
      message.appliedLimitRevision ?? null, message.currentLimitStatus ?? null]);
    const homeId = result.rows[0]?.home_id;
    if (homeId && message.currentLimitStatus === "DISARMED" && message.bootTimestampMs &&
        this.deviceBootTimes.get(message.deviceId) !== message.bootTimestampMs) {
      const { rows: [device] } = await this.pool.query<{ current_limit_revision: number }>(
        "select current_limit_revision from public.devices where id=$1", [message.deviceId]);
      if (device) {
        this.deviceBootLimitRevisions.set(message.deviceId, device.current_limit_revision);
        this.deviceBootTimes.set(message.deviceId, message.bootTimestampMs);
      }
    }
    if (homeId) await this.realtime.publish(homeId, "device.state", { deviceId: message.deviceId, relayState: message.relayState, sequence: message.sequence });
  }

  private async ingestAvailability(message: z.infer<typeof availabilityPayloadSchema>) {
    const ageMs = Date.now() - Date.parse(message.deviceTimestamp);
    if (this.config.RELAY_PILOT_ENABLED && message.online && (ageMs < -5_000 || ageMs > 45_000)) return;
    const status = message.online ? "ONLINE" : "OFFLINE";
    const result = await this.pool.query<{ home_id: string }>(`
      with state as (
        insert into public.device_states (device_id, connection_status, last_seen_at)
        values ($1,$2,now()) on conflict (device_id) do update
        set connection_status=excluded.connection_status, last_seen_at=excluded.last_seen_at
        returning device_id
      ), firmware as (
        update public.devices set firmware_version=$3
        where id in (select device_id from state) and $4::boolean
          and firmware_version is distinct from $3
      )
      select d.home_id from state join public.devices d on d.id=state.device_id
    `, [message.deviceId, status, message.firmwareVersion ?? null, this.config.RELAY_PILOT_ENABLED && message.online]);
    const homeId = result.rows[0]?.home_id;
    if (homeId) await this.realtime.publish(homeId, "device.availability", { deviceId: message.deviceId, online: message.online, reason: message.reason });
  }

  private async ingestAcknowledgement(message: z.infer<typeof commandAcknowledgementPayloadSchema>) {
    if (!uuidSchema.safeParse(message.commandId).success) throw new Error("Acknowledgement commandId must be a UUID");
    const result = await this.pool.query<{ home_id: string; status: string }>(`
      with changed as (
        update public.device_commands
        set status=case when $3='ACKNOWLEDGED' and desired_relay_state<>$6
            then 'FAILED'::public.device_command_status else $3::public.device_command_status end,
          acknowledged_at=now(), failure_code=case when $3='ACKNOWLEDGED' and desired_relay_state<>$6
            then 'RELAY_STATE_MISMATCH' else $4 end, acknowledgement_payload=$5::jsonb
        where id=$1 and device_id=$2 and status in ('PENDING','SENT') and expires_at >= now()
        returning device_id, status
      ), state as (
        update public.device_states set relay_state=$6, last_seen_at=now()
        where not $7::boolean and device_id in (select device_id from changed)
      )
      select d.home_id, changed.status from changed join public.devices d on d.id=changed.device_id
    `, [message.commandId, message.deviceId, message.status, message.errorCode ?? null, JSON.stringify(message), message.confirmedRelayState, this.config.RELAY_PILOT_ENABLED]);
    const command = result.rows[0];
    if (command) await this.realtime.publish(command.home_id, "command.updated", { commandId: message.commandId, deviceId: message.deviceId, status: command.status, confirmedRelayState: message.confirmedRelayState });
  }

  private async runOutbox() {
    while (!this.stopping) {
      try {
        if (!this.config.TELEMETRY_ONLY || this.config.RELAY_PILOT_ENABLED) await this.executeDueSchedule();
        if (!this.config.TELEMETRY_ONLY || this.config.RELAY_PILOT_ENABLED) {
          const scope = this.config.RELAY_PILOT_ENABLED ? this.config.MQTT_DEVICE_ID! : null;
          await this.timeoutExpired(scope);
          if (this.mqttReady) await this.publishOne(scope);
          if (scope && this.mqttReady && Date.now() - this.lastCurrentLimitSyncAt >= 3_000) {
            this.lastCurrentLimitSyncAt = Date.now();
            await this.syncCurrentLimit(scope);
          }
        }
        if (Date.now() - this.lastMaintenanceAt >= 60_000) {
          await this.runMaintenance();
          this.lastMaintenanceAt = Date.now();
        }
      }
      catch (error) { this.log("error", "outbox_error", { message: error instanceof Error ? error.message : "unknown" }); }
      await sleep(this.config.OUTBOX_POLL_MS);
    }
  }

  private async syncCurrentLimit(deviceId: string) {
    const { rows: [device] } = await this.pool.query<{ current_limit_ma: number; current_limit_revision: number; current_limit_status: string | null }>(`
      select d.current_limit_ma, d.current_limit_revision, s.current_limit_status
      from public.devices d join public.device_states s on s.device_id=d.id
      where d.id=$1 and d.firmware_version='esp32-current-limit-1' and d.lifecycle_status='ACTIVE'
        and d.current_limit_ma is not null and s.connection_status='ONLINE'
        and s.last_seen_at > now() - interval '45 seconds'
        and d.current_limit_revision is distinct from s.applied_limit_revision
    `, [deviceId]);
    if (!device) return;
    // A worker restart also establishes a new baseline: a pending setting may
    // need to be saved again, but an old setting is never silently rearmed.
    if (!canSyncCurrentLimit(device.current_limit_status, device.current_limit_revision,
      this.deviceBootTimes.get(deviceId), this.deviceBootLimitRevisions.get(deviceId))) return;
    await this.publishCommand(deviceId, {
      schemaVersion: 1, deviceId, type: "SET_CURRENT_LIMIT",
      currentLimitMa: device.current_limit_ma, revision: device.current_limit_revision,
    });
  }

  private async publishOne(deviceId: string | null) {
    const { rows: [command] } = await this.pool.query<OutboxCommand>(`
      with next_command as (
        select o.command_id, c.device_id, c.desired_relay_state, c.requested_at, c.expires_at, d.current_limit_revision
        from public.device_command_outbox o join public.device_commands c on c.id=o.command_id
        join public.devices d on d.id=c.device_id
        left join public.device_states s on s.device_id=d.id
        where o.published_at is null and o.available_at <= now() and c.status='PENDING'
          and c.expires_at > now() and ($1::uuid is null or c.device_id=$1)
          and (not c.desired_relay_state or s.current_limit_status is distinct from 'OVERCURRENT'
            or not exists (select 1 from public.schedule_executions se where se.command_id=c.id))
          and (not c.desired_relay_state or d.current_limit_ma is null or s.current_limit_status='DISARMED' or
            (d.firmware_version='esp32-current-limit-1' and d.current_limit_revision=s.applied_limit_revision))
          and (o.locked_at is null or o.locked_at < now() - interval '8 seconds')
        order by o.available_at for update of o skip locked limit 1
      )
      update public.device_command_outbox o set locked_at=now(), locked_by=$2
      from next_command c where o.command_id=c.command_id
      returning c.command_id, c.device_id, c.desired_relay_state, c.requested_at, c.expires_at, c.current_limit_revision
    `, [deviceId, this.config.MQTT_CLIENT_ID]);
    if (!command) return;

    const payload = relayCommandPayloadSchema.parse({
      schemaVersion: 1, commandId: command.command_id, deviceId: command.device_id,
      type: "SET_RELAY", requestedState: command.desired_relay_state,
      issuedAt: command.requested_at.toISOString(), expiresAt: command.expires_at.toISOString(),
      ...(command.desired_relay_state && command.current_limit_revision > 0
        ? { currentLimitRevision: command.current_limit_revision } : {}),
    });
    await this.publishCommand(command.device_id, payload);
    await this.pool.query(`
      with sent as (
        update public.device_commands
        set status='SENT', sent_at=now(), attempt_count=attempt_count+1
        where id=$1 and status='PENDING'
      )
      update public.device_command_outbox
      set published_at=now(), locked_at=null, locked_by=null
      where command_id=$1
    `, [command.command_id]);
  }

  private async publishCommand(deviceId: string, payload: object) {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("MQTT publish acknowledgement timed out")), 4_000);
      this.mqtt.publish(deviceTopic(deviceId, "commands"), JSON.stringify(payload), { qos: 1, retain: false }, (error) => {
        clearTimeout(timeout);
        if (error) reject(error);
        else resolve();
      });
    });
  }

  private async timeoutExpired(deviceId: string | null) {
    await this.pool.query(`
      update public.device_commands set status='TIMED_OUT', failure_code='ACK_TIMEOUT'
      where status in ('PENDING','SENT') and expires_at < now()
        and ($1::uuid is null or device_id=$1)
    `, [deviceId]);
  }

  private async runMaintenance() {
    await this.pool.query(`
      update public.device_states
      set connection_status='OFFLINE'
      where connection_status <> 'OFFLINE'
        and (last_seen_at is null or last_seen_at < now() - interval '45 seconds')
    `);
    for (const [bucketSize, truncation, lookback] of [
      ["MINUTE", "minute", "3 hours"],
      ["HOUR", "hour", "3 days"],
      ["DAY", "day", "45 days"]
    ] as const) {
      await this.pool.query(`
        with ordered as (
          select device_id, server_received_at, power_w, voltage_v, energy_kwh,
            lag(energy_kwh) over (partition by device_id order by server_received_at) as previous_energy
          from public.telemetry_readings
          where server_received_at >= now() - $1::interval
        ), grouped as (
          select device_id, date_trunc($2, server_received_at) as bucket_start,
            count(*)::integer as sample_count,
            sum(case when previous_energy is not null and energy_kwh >= previous_energy
              then energy_kwh - previous_energy else 0 end) as consumed_kwh,
            avg(power_w) as average_power_w, max(power_w) as peak_power_w,
            min(voltage_v) as minimum_voltage_v, max(voltage_v) as maximum_voltage_v
          from ordered group by device_id, date_trunc($2, server_received_at)
        )
        insert into public.energy_aggregates
          (device_id,bucket_size,bucket_start,sample_count,energy_kwh,average_power_w,peak_power_w,minimum_voltage_v,maximum_voltage_v)
        select device_id,$3::public.energy_bucket_size,bucket_start,sample_count,
          consumed_kwh,average_power_w,peak_power_w,minimum_voltage_v,maximum_voltage_v
        from grouped
        on conflict (device_id,bucket_size,bucket_start) do update set
          sample_count=excluded.sample_count, energy_kwh=excluded.energy_kwh,
          average_power_w=excluded.average_power_w, peak_power_w=excluded.peak_power_w,
          minimum_voltage_v=excluded.minimum_voltage_v,
          maximum_voltage_v=excluded.maximum_voltage_v, calculated_at=now()
      `, [lookback, truncation, bucketSize]);
    }
  }

  private async executeDueSchedule() {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const result = await client.query<DueSchedule>(`
        select sch.id, sch.device_id, sch.created_by, sch.kind, sch.desired_relay_state,
          sch.timezone, sch.local_time::text, sch.weekdays, sch.next_run_at,
          (sch.next_run_at > now() - interval '10 seconds'
            and d.lifecycle_status='ACTIVE' and st.connection_status='ONLINE'
            and st.last_seen_at > now() - interval '45 seconds'
            and (not sch.desired_relay_state or st.current_limit_status is distinct from 'OVERCURRENT')
            and exists (select 1 from public.home_members hm where hm.home_id=d.home_id and hm.user_id=sch.created_by and hm.role='OWNER')
            and (d.type <> 'TELEMETRY_SMART_PLUG' or (d.id=$1::uuid and d.firmware_version in ('esp32-relay-pilot-1', 'esp32-current-limit-1')))
            and (not sch.desired_relay_state or d.current_limit_ma is null
              or st.current_limit_status='DISARMED'
              or (d.firmware_version='esp32-current-limit-1' and d.current_limit_revision=st.applied_limit_revision))) as eligible
        from public.device_schedules sch
        join public.devices d on d.id=sch.device_id
        left join public.device_states st on st.device_id=d.id
        where sch.enabled=true and sch.next_run_at <= now()
          and ($1::uuid is null or sch.device_id=$1)
        order by sch.next_run_at
        for update of sch skip locked limit 1
      `, [this.config.TELEMETRY_ONLY ? this.config.MQTT_DEVICE_ID : null]);
      const schedule = result.rows[0];
      if (!schedule) { await client.query("commit"); return; }

      const execution = await client.query<{ id: string }>(`
        insert into public.schedule_executions (schedule_id, scheduled_for)
        values ($1,$2) on conflict (schedule_id, scheduled_for) do nothing
        returning id
      `, [schedule.id, schedule.next_run_at]);

      if (execution.rows[0] && (!schedule.eligible || !this.mqttReady)) {
        await client.query("update public.schedule_executions set status='SKIPPED', failure_message='Schedule missed, device offline, protection pending, or broker unavailable', completed_at=now() where id=$1", [execution.rows[0].id]);
      } else if (execution.rows[0]) {
        const idempotencyKey = `schedule:${schedule.id}:${schedule.next_run_at.toISOString()}`;
        const command = await client.query<{ id: string }>(`
          insert into public.device_commands
            (device_id, requested_by, desired_relay_state, idempotency_key, expires_at)
          values ($1,$2,$3,$4,$5::timestamptz+interval '10 seconds') returning id
        `, [schedule.device_id, schedule.created_by, schedule.desired_relay_state, idempotencyKey, schedule.next_run_at]);
        const commandId = command.rows[0]?.id;
        if (!commandId) throw new Error("Schedule command was not created");
        await client.query("insert into public.device_command_outbox(command_id) values ($1)", [commandId]);
        await client.query("update public.schedule_executions set status='COMMAND_CREATED', command_id=$2, completed_at=now() where id=$1", [execution.rows[0].id, commandId]);
      }

      if (schedule.kind === "ONCE") {
        await client.query("update public.device_schedules set enabled=false, last_run_at=$2, next_run_at=null where id=$1", [schedule.id, schedule.next_run_at]);
      } else {
        if (!schedule.local_time) throw new Error("Repeating schedule is missing local_time");
        const nextRun = nextRepeatingRun({ localTime: schedule.local_time.slice(0, 5), weekdays: schedule.weekdays, timezone: schedule.timezone }, new Date(Math.max(Date.now(), schedule.next_run_at.getTime())));
        await client.query("update public.device_schedules set last_run_at=$2, next_run_at=$3 where id=$1", [schedule.id, schedule.next_run_at, nextRun]);
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  private log(level: "info" | "warn" | "error", event: string, details: Record<string, unknown> = {}) {
    process.stdout.write(`${JSON.stringify({ level, event, service: "iot-worker", timestamp: new Date().toISOString(), ...details })}\n`);
  }
}

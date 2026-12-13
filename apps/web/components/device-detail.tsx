"use client";

import {
  Activity,
  ArrowLeft,
  CalendarClock,
  CircleGauge,
  Clock3,
  Gauge,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { createClient } from "../lib/supabase/client";
import { demoMode } from "../lib/supabase/config";
import { EnergyChart } from "./energy-chart";
import { PowerToggle } from "./power-toggle";
import { ApplianceIcon } from "./appliance-icon";
import { roomName } from "../lib/rooms";
import { CurrentLimitForm } from "./current-limit-form";

type Device = {
  id: string;
  homeId: string;
  name: string;
  type: string;
  firmwareVersion: string | null;
  relayPilotEnabled?: boolean;
  ratedCurrentA: number;
  currentLimitMa?: number | null;
  currentLimitRevision?: number;
  frequencyHz?: number | null;
  powerFactor?: number | null;
  phaseRelation?: string | null;
  reactiveMagnitudeVar?: number | null;
  measurementReceivedAt?: string | null;
  lifecycleStatus: string;
  home: { name: string; timezone: string; currency: string };
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    appliedLimitRevision?: number | null;
    currentLimitStatus?: string | null;
    voltageV: number | null;
    currentA: number | null;
    powerW: number | null;
    lastSeenAt: string | null;
    updatedAt: string;
  } | null;
};
type EnergyResponse = {
  energyKwh: number;
  estimatedCost: number | null;
  currency: string | null;
  points: Array<{ bucketStart: string; energyKwh: number }>;
};
type Schedule = {
  id: string;
  name: string;
  enabled: boolean;
  nextRunAt: string | null;
  desiredRelayState: boolean;
};

export function DeviceDetail({ deviceId }: { deviceId: string }) {
  const t = useTranslations("DeviceDetail");
  const d = useTranslations("Device");
  const locale = useLocale();
  const [device, setDevice] = useState<Device>();
  const [energy, setEnergy] = useState<EnergyResponse>();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const number = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }),
    [locale],
  );
  const frequencyNumber = useMemo(
    () => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    [locale],
  );
  const dateTime = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Bangkok",
      }),
    [locale],
  );

  const load = useCallback(
    async (background = false) => {
      if (!background) setLoading(true);
      setError(false);
      try {
        const item = await apiRequest<Device>(`/v1/devices/${deviceId}`);
        setDevice(item);
        const to = new Date();
        to.setUTCDate(to.getUTCDate() + 1);
        to.setUTCHours(0, 0, 0, 0);
        const from = new Date(to);
        from.setUTCDate(from.getUTCDate() - 7);
        const energyQuery = new URLSearchParams({
          homeId: item.homeId,
          deviceId: item.id,
          bucket: "DAY",
          from: from.toISOString(),
          to: to.toISOString(),
        });
        const [energyData, scheduleItems] = await Promise.all([
          apiRequest<EnergyResponse>(`/v1/energy?${energyQuery}`),
          apiRequest<Schedule[]>(`/v1/schedules?deviceId=${item.id}`),
        ]);
        setEnergy(energyData);
        setSchedules(scheduleItems);
      } catch {
        setError(true);
      } finally {
        if (!background) setLoading(false);
      }
    },
    [deviceId],
  );
  const refreshDevice = useCallback(() => void load(true), [load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!device?.homeId) return;
    if (demoMode()) {
      const timer = setInterval(() => void load(true), 5_000);
      return () => clearInterval(timer);
    }
    const client = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void load(true);
      }, 1_500);
    };
    const channel = client
      .channel(`home:${device.homeId}`, { config: { private: true } })
      .on("broadcast", { event: "telemetry.updated" }, refresh)
      .on("broadcast", { event: "device.state" }, refresh)
      .on("broadcast", { event: "device.availability" }, refresh)
      .on("broadcast", { event: "command.updated" }, refresh)
      .subscribe();
    const fallback = setInterval(() => {
      if (!document.hidden) refresh();
    }, 15_000);
    return () => {
      clearInterval(fallback);
      if (timer) clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [device?.homeId, load]);

  if (loading)
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-6xl items-center justify-center px-5">
        <LoaderCircle className="animate-spin text-[#239443]" size={28} />
        <span className="ml-3 font-bold text-[#637067]">{t("loading")}</span>
      </main>
    );
  if (error || !device)
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center px-5 text-center">
        <WifiOff className="text-red-500" size={38} />
        <h1 className="mt-4 text-xl font-black">{t("loadFailed")}</h1>
        <div className="mt-5 flex gap-3">
          <Link
            href="/devices"
            className="rounded-2xl border border-[#d8e3da] bg-white px-5 py-3 font-bold"
          >
            {t("back")}
          </Link>
          <button
            onClick={() => void load()}
            className="rounded-2xl bg-[#285b70] px-5 py-3 font-bold text-white"
          >
            {t("retry")}
          </button>
        </div>
      </main>
    );

  const online = device.state?.connectionStatus === "ONLINE";
  const simulated = device.type === "SIMULATED_SMART_PLUG";
  const telemetryOnly = device.type === "TELEMETRY_SMART_PLUG";
  const relayDisabled = telemetryOnly && !device.relayPilotEnabled;
  const measurementAt = device.measurementReceivedAt;
  const fresh = !telemetryOnly || (measurementAt != null && Date.now() - Date.parse(measurementAt) < 20_000);
  const readings = telemetryOnly && !fresh ? null : device.state;
  const powerW = online ? readings?.powerW : null;
  const powerFactor = online && fresh ? device.powerFactor : null;
  const phaseLabel = powerFactor == null ? undefined :
    device.phaseRelation === "leading_assumed" ? t("leadingAssumed") :
    device.phaseRelation === "lagging_assumed" ? t("laggingAssumed") :
    powerFactor >= 0.995 ? t("nearUnity") : t("phaseUnknown");
  const chartData = (energy?.points ?? []).map((point) => ({
    label: new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Bangkok",
    }).format(new Date(point.bucketStart)),
    value: point.energyKwh,
  }));
  const nextSchedule = schedules
    .filter((schedule) => schedule.enabled && schedule.nextRunAt)
    .sort((left, right) =>
      String(left.nextRunAt).localeCompare(String(right.nextRunAt)),
    )[0];
  const metrics = [
    {
      label: t("voltage"),
      value: readings?.voltageV,
      unit: "V",
      icon: Zap,
      tone: "bg-[#e2f0f5] text-[#218d40]",
    },
    {
      label: t("current"),
      value: readings?.currentA,
      unit: "A",
      icon: Activity,
      tone: "bg-[#eaf4fb] text-[#2678b9]",
    },
    {
      label: t("power"),
      value: readings?.powerW,
      unit: "W",
      icon: Gauge,
      tone: "bg-[#fff5df] text-[#a96b0a]",
    },
    ...(telemetryOnly ? [
      { label: t("frequency"), value: online && fresh ? device.frequencyHz : null, unit: "Hz", icon: Activity, tone: "bg-[#eaf4fb] text-[#2678b9]" },
      { label: t("powerFactor"), value: powerFactor, note: phaseLabel, unit: "", icon: Activity, tone: "bg-[#eaf4fb] text-[#2678b9]" },
      { label: t("reactiveMagnitude"), value: online && fresh ? device.reactiveMagnitudeVar : null, unit: "var", icon: CircleGauge, tone: "bg-[#f0ebfb] text-[#69449e]" },
      { label: t("equivalentAngle"), value: powerFactor == null ? null : Math.round(Math.acos(powerFactor) * 1800 / Math.PI) / 10, unit: "°", icon: Gauge, tone: "bg-[#fff5df] text-[#a96b0a]" },
    ] : []),
  ];

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <Link
        href="/devices"
        className="inline-flex items-center gap-2 text-sm font-bold text-[#55705d] hover:text-[#177a36]"
      >
        <ArrowLeft size={17} />
        {t("back")}
      </Link>
      {telemetryOnly && <Link href={`/devices/${deviceId}/energy-test`} className="ml-4 inline-flex items-center gap-2 text-sm font-bold text-[#285b70] underline underline-offset-4">
        <Clock3 size={17} /> {locale === "th" ? "ทดสอบพลังงาน" : "Energy monitoring test"}
      </Link>}
      <section className="reference-hero mt-5 p-6 text-white md:p-9">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_minmax(17rem,.8fr)] lg:gap-12">
          <div className="flex items-start gap-4">
            <span className="grid size-18 shrink-0 place-items-center rounded-2xl bg-white/85">
              <ApplianceIcon size={62} name={device.name} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-3xl font-black tracking-[-.04em] md:text-5xl">
                  {device.name}
                </h1>
                {simulated ? (
                  <span className="rounded-full bg-violet-200/15 px-3 py-1 text-xs font-bold text-violet-100">
                    {t("simulated")}
                  </span>
                ) : telemetryOnly ? (
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{t("telemetryOnly")}</span>
                ) : null}
              </div>
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/65">
                <MapPin size={15} />
                {device.home.name} · {device.room ? roomName(device.room, locale) : t("noRoom")}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${online ? "bg-green-300/15 text-green-100" : "bg-white/10 text-white/60"}`}
                >
                  {online ? <Wifi size={14} /> : <WifiOff size={14} />}{" "}
                  {online ? d("online") : d("offline")}
                </span>
                <span className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold text-white/70">
                  {t("lastSeen")}:{" "}
                  {device.state?.lastSeenAt
                    ? dateTime.format(new Date(device.state.lastSeenAt))
                    : t("never")}
                </span>
              </div>
              {telemetryOnly && <p className="mt-3 text-xs font-bold text-white/75">
                {!measurementAt ? t("awaitingReading") : t("lastMeasurement", { time: dateTime.format(new Date(measurementAt)) })}
                {measurementAt && !fresh ? ` · ${t("readingStale")}` : ""}
              </p>}
            </div>
          </div>
          <div className="flex flex-col items-center">
            <div className={`power-gauge ${device.state?.relayState ? "" : "is-off"}`}>
              <svg viewBox="0 0 260 160" aria-hidden="true">
                <defs>
                  <linearGradient id="powerGaugeGradient" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0" stopColor="#a0d4e5" />
                    <stop offset="1" stopColor="#ffe080" />
                  </linearGradient>
                </defs>
                <path className="power-gauge-track" d="M 25 140 A 105 105 0 0 1 235 140" />
                <path className="power-gauge-fill" d="M 25 140 A 105 105 0 0 1 235 140" pathLength={100}
                  style={{ strokeDasharray: 100, strokeDashoffset: 100 - Math.min(100, (powerW ?? 0) / (Math.max(1, device.ratedCurrentA) * (device.state?.voltageV || 230)) * 100) }} />
              </svg>
              <div className="text-center">
                <p className="power-gauge-caption">{t("power")}</p>
                <p className="power-gauge-value">{powerW == null ? "—" : number.format(powerW)}<small>W</small></p>
              </div>
            </div>
            <div className="mt-7 w-full max-w-sm">
              <PowerToggle
                appearance="buttons"
                deviceId={device.id}
                initialState={relayDisabled || !online ? null : device.state?.relayState ?? null}
                demo={demoMode()}
                unavailable={relayDisabled || !online}
                currentLimitPending={device.currentLimitMa != null && device.state?.currentLimitStatus !== "DISARMED" && (
                  device.firmwareVersion !== "esp32-current-limit-1" ||
                  device.currentLimitRevision !== device.state?.appliedLimitRevision
                )}
                tripActive={online && device.state?.currentLimitStatus === "OVERCURRENT"}
                unavailableReason={relayDisabled ? t("relayPendingBenchTest") : !online ? d("relayOffline") : undefined}
                onConfirmed={refreshDevice}
              />
              {device.relayPilotEnabled ? <p className="mt-2 text-center text-xs text-white/80">{t("relayGpioPilot")}</p> : null}
            </div>
          </div>
        </div>
      </section>

      {telemetryOnly && <div className="mt-6">
        <CurrentLimitForm
          key={device.id}
          maxCurrentA={Math.min(device.ratedCurrentA, 10)}
          limitMa={device.currentLimitMa ?? null}
          supported={device.firmwareVersion === "esp32-current-limit-1"}
          canEdit={!!device.relayPilotEnabled}
          confirmed={online && device.state?.currentLimitStatus !== "DISARMED" && device.currentLimitRevision === device.state?.appliedLimitRevision}
          status={online ? device.state?.currentLimitStatus : null}
          save={async (currentLimitMa) => setDevice(await apiRequest<Device>(`/v1/devices/${device.id}/current-limit`, {
            method: "PATCH", body: JSON.stringify({ currentLimitMa }),
          }))}
        />
      </div>}

      <section className="stagger-in mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(({ label, value, unit, icon: Icon, tone, note }) => (
          <article
            key={label}
            className="panel p-4 md:flex md:items-center md:gap-4 md:p-5"
          >
            <span
              className={`grid size-10 place-items-center rounded-2xl ${tone}`}
            >
              <Icon size={19} />
            </span>
            <div className="mt-3 md:mt-0">
              <p className="text-xs font-bold text-[#748078]">{label}</p>
              <p className="metric-number mt-1 text-xl font-black">
                {value == null ? "—" : (unit === "Hz" || unit === "var" ? frequencyNumber : number).format(value)}{" "}
                <span className="text-xs font-semibold text-[#6e796f]">
                  {unit}
                </span>
              </p>
              {note && <p className="mt-1 text-xs font-semibold text-[#748078]">{note}</p>}
            </div>
          </article>
        ))}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <section className="panel p-5 md:p-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-black">{t("energyHistory")}</h2>
              <p className="mt-1 text-xs text-[#748078]">
                {t("sevenDayTotal")}: {number.format(energy?.energyKwh ?? 0)}{" "}
                kWh
              </p>
              {energy?.estimatedCost != null && (
                <p className="mt-2 text-sm font-bold text-[#315f72]">
                  {locale === "th" ? "ค่าไฟ 7 วันโดยประมาณ" : "7-day estimated cost"}{" · "}
                  {new Intl.NumberFormat(locale, { style: "currency", currency: energy.currency ?? "THB" }).format(energy.estimatedCost)}
                </p>
              )}
            </div>
            <Link
              href="/energy"
              className="rounded-xl bg-[#e6f2f6] px-3 py-2 text-xs font-bold text-[#315f72]"
            >
              {t("allEnergy")}
            </Link>
          </div>
          <div className="mt-4">
            {chartData.length ? (
              <EnergyChart data={chartData} />
            ) : (
              <div className="flex h-64 items-center justify-center text-center text-sm font-semibold text-[#778179]">
                {t("noEnergy")}
              </div>
            )}
          </div>
        </section>
        <div className="space-y-5">
          {telemetryOnly ? (
            <section className="panel p-5 md:p-6">
              <h2 className="font-black">Device ID</h2>
              <p className="mt-1 text-xs text-[#556573]">{t("deviceIdHelp")}</p>
              <code className="mt-3 block break-all rounded-xl bg-[#f2f5f2] p-3 text-sm">{device.id}</code>
            </section>
          ) : <section className="panel p-5 md:p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-[#e2f0f5] text-[#218d40]">
                <CalendarClock size={19} />
              </span>
              <div>
                <h2 className="font-black">{t("nextSchedule")}</h2>
                <p className="mt-1 text-xs text-[#748078]">
                  {t("scheduleCount", { count: schedules.length })}
                </p>
              </div>
            </div>
            {nextSchedule?.nextRunAt ? (
              <div className="mt-4 rounded-2xl bg-[#f5f8f5] p-4">
                <p className="font-bold">{nextSchedule.name}</p>
                <p className="mt-2 flex items-center gap-2 text-xs text-[#667169]">
                  <Clock3 size={14} />
                  {dateTime.format(new Date(nextSchedule.nextRunAt))}
                </p>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#748078]">{t("noSchedule")}</p>
            )}
            <Link
              href="/schedules"
              className="mt-4 inline-flex text-sm font-bold text-[#315f72]"
            >
              {t("manageSchedules")}
            </Link>
          </section>}
          <section className="panel flex gap-3 p-5 text-sm leading-6 text-[#4f6c56]">
            <ShieldCheck className="mt-0.5 shrink-0 text-[#219442]" size={20} />
            <div>
              <p className="font-black">{t("safeStateTitle")}</p>
              <p className="mt-1 text-xs leading-5">
                {telemetryOnly ? t("phaseUnavailable") : simulated ? t("simulatedStateBody") : t("physicalStateBody")}
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

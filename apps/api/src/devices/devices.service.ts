import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { DeviceConnectionStatus } from "../generated/prisma/enums.js";
import { PrismaService } from "../database/prisma.service.js";

export interface DeviceListFilters {
  homeId?: string | undefined;
  roomId?: string | undefined;
  connectionStatus?: DeviceConnectionStatus | undefined;
}

interface DeviceRegistration {
  homeId: string;
  roomId: string;
  name: string;
  icon?: string | undefined;
}

function canUseRelayPilot(device: {
  id: string;
  firmwareVersion: string | null;
  lifecycleStatus: string;
  home: { members: { role: string }[] };
}) {
  return device.id === process.env.RELAY_PILOT_DEVICE_ID &&
    device.lifecycleStatus === "ACTIVE" &&
    (device.firmwareVersion === "esp32-relay-pilot-1" || device.firmwareVersion === "esp32-current-limit-1") &&
    device.home.members.some(({ role }) => role === "OWNER");
}

function currentConnectionStatus(type: string, state: { connectionStatus: DeviceConnectionStatus; lastSeenAt: Date | null }) {
  if (type === "TELEMETRY_SMART_PLUG" && state.connectionStatus === "ONLINE" &&
      (!state.lastSeenAt || Date.now() - state.lastSeenAt.getTime() >= 45_000)) {
    return "OFFLINE" as const;
  }
  return state.connectionStatus;
}

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  async getForUser(userId: string, deviceId: string) {
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, home: { members: { some: { userId } } } },
      select: {
        id: true,
        homeId: true,
        roomId: true,
        name: true,
        type: true,
        icon: true,
        firmwareVersion: true,
        ratedCurrentA: true,
        currentLimitMa: true,
        currentLimitRevision: true,
        lifecycleStatus: true,
        createdAt: true,
        home: { select: {
          name: true,
          timezone: true,
          currency: true,
          members: { where: { userId }, select: { role: true } }
        } },
        room: { select: { name: true } },
        telemetry: {
          orderBy: [{ deviceTimestamp: "desc" }, { serverReceivedAt: "desc" }],
          take: 1,
          select: {
            voltageV: true, currentA: true, frequencyHz: true, powerFactor: true, phaseRelation: true,
            bootId: true, sessionEnergyKwh: true, serverReceivedAt: true,
          },
        },
        state: {
          select: {
            connectionStatus: true,
            relayState: true,
            appliedLimitRevision: true,
            currentLimitStatus: true,
            voltageV: true,
            currentA: true,
            powerW: true,
            energyKwh: true,
            lastSeenAt: true,
            updatedAt: true,
          },
        },
      },
    });
    if (!device) {
      throw new NotFoundException({
        code: "DEVICE_NOT_FOUND",
        messageKey: "errors.deviceNotFound",
      });
    }
    const { telemetry, home, ...details } = device;
    const measurement = telemetry?.[0];
    const powerFactor = measurement?.powerFactor?.toNumber() ?? null;
    return {
      ...details,
      home: { name: home.name, timezone: home.timezone, currency: home.currency },
      relayPilotEnabled: device.type === "TELEMETRY_SMART_PLUG" && canUseRelayPilot(device),
      frequencyHz: measurement?.frequencyHz?.toNumber() ?? null,
      powerFactor,
      phaseRelation: measurement?.phaseRelation ?? null,
      reactiveMagnitudeVar: measurement && powerFactor != null && powerFactor >= 0 && powerFactor <= 1
        ? measurement.voltageV.toNumber() * measurement.currentA.toNumber() * Math.sin(Math.acos(powerFactor))
        : null,
      sessionEnergyKwh: measurement?.sessionEnergyKwh?.toNumber() ?? null,
      measurementBootId: measurement?.bootId ?? null,
      measurementReceivedAt: measurement?.serverReceivedAt ?? null,
      ratedCurrentA: device.ratedCurrentA.toNumber(),
      state: device.state
        ? {
            ...device.state,
            connectionStatus: currentConnectionStatus(device.type, device.state),
            voltageV: this.decimalToNumber(device.state.voltageV),
            currentA: this.decimalToNumber(device.state.currentA),
            powerW: this.decimalToNumber(device.state.powerW),
            energyKwh: this.decimalToNumber(device.state.energyKwh),
          }
        : null,
    };
  }

  async listForUser(userId: string, filters: DeviceListFilters) {
    const devices = await this.prisma.device.findMany({
      where: {
        home: { members: { some: { userId } } },
        ...(filters.homeId ? { homeId: filters.homeId } : {}),
        ...(filters.roomId ? { roomId: filters.roomId } : {}),
      },
      select: {
        id: true,
        homeId: true,
        roomId: true,
        name: true,
        type: true,
        icon: true,
        firmwareVersion: true,
        lifecycleStatus: true,
        home: { select: { members: { where: { userId }, select: { role: true } } } },
        room: { select: { name: true } },
        state: {
          select: {
            connectionStatus: true,
            relayState: true,
            voltageV: true,
            currentA: true,
            powerW: true,
            energyKwh: true,
            lastSeenAt: true,
          },
        },
      },
      orderBy: [{ room: { sortOrder: "asc" } }, { name: "asc" }],
    });

    return devices.map((device) => ({
      ...device,
      relayPilotEnabled: device.type === "TELEMETRY_SMART_PLUG" && canUseRelayPilot(device),
      state: device.state
        ? {
            ...device.state,
            connectionStatus: currentConnectionStatus(device.type, device.state),
            voltageV: this.decimalToNumber(device.state.voltageV),
            currentA: this.decimalToNumber(device.state.currentA),
            powerW: this.decimalToNumber(device.state.powerW),
            energyKwh: this.decimalToNumber(device.state.energyKwh),
          }
        : null,
    })).filter((device) => !filters.connectionStatus || device.state?.connectionStatus === filters.connectionStatus);
  }

  async setCurrentLimit(userId: string, deviceId: string, currentLimitMa: number) {
    if (deviceId !== process.env.RELAY_PILOT_DEVICE_ID) {
      throw new ConflictException({ code: "CURRENT_LIMIT_UNAVAILABLE" });
    }
    const result = await this.prisma.device.updateMany({
      where: {
        id: deviceId, type: "TELEMETRY_SMART_PLUG", lifecycleStatus: "ACTIVE",
        firmwareVersion: "esp32-current-limit-1",
        ratedCurrentA: { gte: currentLimitMa / 1000 },
        home: { members: { some: { userId, role: "OWNER" } } },
      },
      data: { currentLimitMa, currentLimitRevision: { increment: 1 } },
    });
    if (!result.count) throw new ConflictException({ code: "CURRENT_LIMIT_UNAVAILABLE" });
    return this.getForUser(userId, deviceId);
  }

  private async requireOwnedRoom(userId: string, input: DeviceRegistration) {
    const authorizedHome = await this.prisma.home.findFirst({
      where: {
        id: input.homeId,
        members: { some: { userId, role: "OWNER" } },
        rooms: { some: { id: input.roomId } },
      },
      select: { id: true },
    });
    if (!authorizedHome) {
      throw new NotFoundException({
        code: "HOME_OR_ROOM_NOT_FOUND",
        messageKey: "errors.homeOrRoomNotFound",
      });
    }

  }

  async registerPhysicalDevice(userId: string, input: DeviceRegistration) {
    await this.requireOwnedRoom(userId, input);
    return this.prisma.device.create({
      data: {
        hardwareId: `physical:${randomUUID()}`,
        homeId: input.homeId,
        roomId: input.roomId,
        name: input.name,
        icon: input.icon ?? "plug",
        type: "TELEMETRY_SMART_PLUG",
        lifecycleStatus: "ACTIVE",
        state: { create: { connectionStatus: "OFFLINE" } },
      },
      select: { id: true, name: true },
    });
  }

  async createSimulatedDevice(userId: string, input: DeviceRegistration) {
    await this.requireOwnedRoom(userId, input);
    const now = new Date();
    const device = await this.prisma.$transaction(async (transaction) => {
      const created = await transaction.device.create({
        data: {
          hardwareId: `sim:${randomUUID()}`,
          homeId: input.homeId,
          roomId: input.roomId,
          name: input.name,
          type: "SIMULATED_SMART_PLUG",
          icon: input.icon ?? "plug",
          firmwareVersion: "simulator-1.0.0",
          lifecycleStatus: "ACTIVE",
          state: {
            create: {
              connectionStatus: "ONLINE",
              relayState: false,
              voltageV: 230,
              currentA: 0,
              powerW: 0,
              energyKwh: 0,
              sequence: 0,
              lastSeenAt: now,
            },
          },
        },
        select: {
          id: true,
          homeId: true,
          roomId: true,
          name: true,
          type: true,
          icon: true,
          firmwareVersion: true,
          lifecycleStatus: true,
          state: true,
        },
      });
      await transaction.energyAggregate.createMany({
        data: this.simulatedDailyAggregates(created.id, now),
      });
      return created;
    });

    return {
      ...device,
      state: device.state
        ? {
            ...device.state,
            voltageV: this.decimalToNumber(device.state.voltageV),
            currentA: this.decimalToNumber(device.state.currentA),
            powerW: this.decimalToNumber(device.state.powerW),
            energyKwh: this.decimalToNumber(device.state.energyKwh),
            sequence: device.state.sequence?.toString() ?? null,
          }
        : null,
    };
  }

  async requestRelayState(
    userId: string,
    deviceId: string,
    desiredRelayState: boolean,
    idempotencyKey: string,
  ) {
    const device = await this.prisma.device.findFirst({
      where: {
        id: deviceId,
        home: { members: { some: { userId } } },
      },
      select: {
        id: true, type: true, lifecycleStatus: true, firmwareVersion: true,
        home: { select: { members: { where: { userId }, select: { role: true } } } },
        currentLimitMa: true,
        currentLimitRevision: true,
        state: { select: { connectionStatus: true, lastSeenAt: true, appliedLimitRevision: true, currentLimitStatus: true } },
      },
    });
    if (!device) {
      throw new NotFoundException({
        code: "DEVICE_NOT_FOUND",
        messageKey: "errors.deviceNotFound",
      });
    }

    const pilot = device.type === "TELEMETRY_SMART_PLUG";
    if (pilot && !canUseRelayPilot(device)) {
      throw new ConflictException({
        code: "RELAY_CONTROL_DISABLED",
        messageKey: "errors.relayControlDisabled",
      });
    }

    const existing = await this.prisma.deviceCommand.findUnique({
      where: { deviceId_idempotencyKey: { deviceId, idempotencyKey } },
    });
    if (existing) {
      if (existing.desiredRelayState !== desiredRelayState) {
        throw new ConflictException({
          code: "IDEMPOTENCY_KEY_REUSED",
          messageKey: "errors.idempotencyKeyReused",
        });
      }
      return this.commandResponse(existing);
    }

    const requestedAt = new Date();
    if (pilot && desiredRelayState && device.currentLimitMa != null && device.state?.currentLimitStatus !== "DISARMED" && (
      device.firmwareVersion !== "esp32-current-limit-1" ||
      device.currentLimitRevision !== device.state?.appliedLimitRevision
    )) {
      throw new ConflictException({ code: "CURRENT_LIMIT_PENDING" });
    }
    if (pilot && (
      device.state?.connectionStatus !== "ONLINE" ||
      !device.state.lastSeenAt ||
      requestedAt.getTime() - device.state.lastSeenAt.getTime() >= 45_000
    )) {
      throw new ConflictException({
        code: "RELAY_DEVICE_OFFLINE",
        messageKey: "errors.relayDeviceOffline",
      });
    }
    const expiresAt = new Date(requestedAt.getTime() + (pilot ? 10_000 : 30_000));
    if (device.type === "SIMULATED_SMART_PLUG") {
      const command = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.deviceCommand.create({
          data: {
            deviceId,
            requestedBy: userId,
            desiredRelayState,
            idempotencyKey,
            status: "ACKNOWLEDGED",
            requestedAt,
            sentAt: requestedAt,
            acknowledgedAt: requestedAt,
            expiresAt,
            attemptCount: 1,
            acknowledgementPayload: { simulator: true },
          },
        });
        await transaction.deviceState.update({
          where: { deviceId },
          data: {
            relayState: desiredRelayState,
            currentA: desiredRelayState ? 0.28 : 0,
            powerW: desiredRelayState ? 65 : 0,
            lastSeenAt: requestedAt,
            sequence: { increment: 1 },
          },
        });
        return created;
      });
      return this.commandResponse(command);
    }

    const command = await this.prisma.$transaction(async (transaction) => {
      const created = await transaction.deviceCommand.create({
        data: {
          deviceId,
          requestedBy: userId,
          desiredRelayState,
          idempotencyKey,
          requestedAt,
          expiresAt,
        },
      });
      await transaction.deviceCommandOutbox.create({
        data: { commandId: created.id },
      });
      return created;
    });

    return this.commandResponse(command);
  }

  async getRelayCommand(userId: string, deviceId: string, commandId: string) {
    const command = await this.prisma.deviceCommand.findFirst({
      where: { id: commandId, deviceId, device: { home: { members: { some: { userId } } } } },
    });
    if (!command) {
      throw new NotFoundException({
        code: "RELAY_COMMAND_NOT_FOUND",
        messageKey: "errors.relayCommandNotFound",
      });
    }
    return this.commandResponse(command);
  }

  private commandResponse(command: {
    id: string;
    deviceId: string;
    desiredRelayState: boolean;
    status: string;
    failureCode?: string | null;
    requestedAt: Date;
    expiresAt: Date;
  }) {
    return {
      commandId: command.id,
      deviceId: command.deviceId,
      desiredRelayState: command.desiredRelayState,
      status: command.status,
      failureCode: command.failureCode ?? null,
      requestedAt: command.requestedAt,
      expiresAt: command.expiresAt,
      confirmed: command.status === "ACKNOWLEDGED",
    };
  }

  private decimalToNumber(value: { toNumber(): number } | null): number | null {
    return value?.toNumber() ?? null;
  }

  private simulatedDailyAggregates(deviceId: string, now: Date) {
    const pattern = [0.82, 1.04, 0.76, 1.18, 1.31, 0.94, 1.12];
    const today = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    return pattern.map((energyKwh, index) => ({
      deviceId,
      bucketSize: "DAY" as const,
      bucketStart: new Date(today - (pattern.length - index) * 86_400_000),
      sampleCount: 288,
      energyKwh,
      averagePowerW: Math.round((energyKwh * 1000) / 24),
      peakPowerW: 65,
      minimumVoltageV: 226.4,
      maximumVoltageV: 233.2,
    }));
  }
}

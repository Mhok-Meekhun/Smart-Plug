"use client";

import {
  ArrowLeft,
  LoaderCircle,
  MapPin,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { createClient } from "../lib/supabase/client";
import { demoMode } from "../lib/supabase/config";
import { PowerToggle } from "./power-toggle";
import { ApplianceIcon } from "./appliance-icon";
import { roomName } from "../lib/rooms";
import { deviceDisplayName } from "../lib/device-display";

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
  sessionEnergyKwh?: number | null;
  powerFactor?: number | null;
  measurementReceivedAt?: string | null;
  lifecycleStatus: string;
  home: { name: string; timezone: string; currency: string };
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    appliedLimitRevision?: number | null;
    currentLimitStatus?: string | null;
    energyKwh?: number | null;
    voltageV: number | null;
    currentA: number | null;
    powerW: number | null;
    lastSeenAt: string | null;
    updatedAt: string;
  } | null;
};
export function DeviceDetail({ deviceId }: { deviceId: string }) {
  const t = useTranslations("DeviceDetail");
  const d = useTranslations("Device");
  const locale = useLocale();
  const [device, setDevice] = useState<Device>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const number = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }),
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
        setDevice(await apiRequest<Device>(`/v1/devices/${deviceId}`));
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
  const readings = online && fresh ? device.state : null;
  const powerW = online ? readings?.powerW : null;
  const measuredPf = device.powerFactor;
  const powerFactor = online && fresh && measuredPf != null && Number.isFinite(measuredPf) &&
    measuredPf >= 0 && measuredPf <= 1 ? measuredPf : null;
  const metrics = [
    {
      label: t("voltage"),
      value: readings?.voltageV,
      unit: "V",
    },
    {
      label: t("current"),
      value: readings?.currentA,
      unit: "A",
    },
    {
      label: t("power"),
      value: readings?.powerW,
      unit: "W",
    },
    { label: t(telemetryOnly ? "sessionEnergy" : "meterEnergy"), value: telemetryOnly ? (readings ? device.sessionEnergyKwh : null) : readings?.energyKwh, unit: "kWh" },
    { label: t("powerFactor"), value: powerFactor, unit: "" },
    { label: t("equivalentAngle"), value: powerFactor == null ? null : Math.round(Math.acos(powerFactor) * 1800 / Math.PI) / 10, unit: "°" },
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
      <section className="panel device-overview mt-5 p-5 md:p-7">
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_minmax(17rem,.8fr)]">
          <div className="flex items-start gap-4">
            <span className="grid size-18 shrink-0 place-items-center rounded-xl bg-[#f0f2f3]">
              <ApplianceIcon size={62} name={deviceDisplayName(device)} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 break-words text-3xl font-black tracking-[-.04em] md:text-5xl">
                  {deviceDisplayName(device)}
                </h1>
                {simulated && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{t("simulated")}</span>}
              </div>
              <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#46545d]">
                <MapPin size={15} />
                {device.home.name} · {device.room ? roomName(device.room, locale) : t("noRoom")}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${online ? "bg-green-50 text-green-800" : "bg-[#f0f2f3] text-[#46545d]"}`}
                >
                  {online ? <Wifi size={14} /> : <WifiOff size={14} />}{" "}
                  {online ? d("online") : d("offline")}
                </span>
                <span className="rounded-full bg-[#f0f2f3] px-3 py-2 text-xs font-bold text-[#46545d]">
                  {t("lastSeen")}:{" "}
                  {device.state?.lastSeenAt
                    ? dateTime.format(new Date(device.state.lastSeenAt))
                    : t("never")}
                </span>
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="device-power-summary">
              <p>{t("power")}</p>
              <strong>{powerW == null ? "—" : number.format(powerW)} <small>W</small></strong>
            </div>
            <div className="mt-4">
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
            </div>
          </div>
        </div>
      </section>

      <dl className="device-meter mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-(--ui-line) bg-(--ui-line) gap-px lg:grid-cols-3">
        {metrics.map(({ label, value, unit }) => (
          <div key={label} className="min-w-0 bg-(--ui-surface) px-4 py-3 sm:px-5 sm:py-4">
            <dt className="text-sm font-medium text-(--ui-muted)">{label}</dt>
            <dd className="mt-1 break-words text-xl font-semibold text-(--ui-navy) tabular-nums">
              {value == null || !Number.isFinite(value) ? "—" : number.format(value)}
              {unit && <span className="ml-1 text-xs font-medium text-(--ui-muted)">{unit}</span>}
            </dd>
          </div>
        ))}
      </dl>

    </main>
  );
}

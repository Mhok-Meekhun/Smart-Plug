"use client";

import {
  LoaderCircle,
  PlugZap,
  WifiOff,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { demoMode } from "../lib/supabase/config";
import { PowerToggle } from "./power-toggle";
import { deviceDisplayName, isConnectedDevice } from "../lib/device-display";
import { sampleDeviceAnchors, unconnectedAppliances } from "./sample-home-plan";
import { ApplianceLineIcon } from "./appliance-icon";
import { roomName, type RoomSummary } from "../lib/rooms";

type Device = {
  id: string;
  roomId: string | null;
  name: string;
  type: string;
  relayPilotEnabled?: boolean;
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    powerW: number | null;
  } | null;
};

export function DeviceList({ initialRoomId = "" }: { initialRoomId?: string }) {
  const t = useTranslations("Devices");
  const deviceText = useTranslations("Device");
  const locale = useLocale();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [room, setRoom] = useState(initialRoomId);
  const [catalog, setCatalog] = useState<RoomSummary[]>([]);
  const [hasHome, setHasHome] = useState(false);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

  const load = useCallback((background = false) => {
    if (!background) setLoading(true);
    setError(false);
    apiRequest<Device[]>("/v1/devices")
      .then((items) => setDevices(items.filter((device) => demoMode() || isConnectedDevice(device))))
      .catch(() => setError(true))
      .finally(() => { if (!background) setLoading(false); });
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(true); }, demoMode() ? 5_000 : 15_000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    let active = true;
    apiRequest<{ id: string }[]>("/v1/homes")
      .then((homes) => {
        if (active) setHasHome(homes.length > 0);
        return Promise.all(homes.map(({ id }) => apiRequest<RoomSummary[]>(`/v1/homes/${id}/rooms`)));
      })
      .then((groups) => { if (active) setCatalog(groups.flat()); })
      .catch(() => { /* Device room labels remain available. */ });
    return () => { active = false; };
  }, []);
  const rooms = new Map(catalog.map((item) => [item.id, item]));
  for (const device of devices) {
    if (device.roomId && device.room && !rooms.has(device.roomId)) {
      rooms.set(device.roomId, { id: device.roomId, ...device.room });
    }
  }
  const demo = demoMode();
  const displayDevices: Device[] = [...devices, ...(!demo && hasHome ? unconnectedAppliances(catalog, devices) : [])];
  for (const device of displayDevices) {
    if (device.room && device.roomId && !rooms.has(device.roomId)) {
      rooms.set(device.roomId, { id: device.roomId, ...device.room });
    }
  }
  const visibleDevices = displayDevices.filter((device) => !room || device.roomId === room);
  const refresh = useCallback(() => load(true), [load]);

  return (
    <main className="device-directory-page mx-auto max-w-6xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-3xl font-black tracking-[-.04em] md:text-5xl">
          {t("title")}
        </h1>
      </div>

      {loading ? (
        <div className="panel mt-7 flex min-h-72 items-center justify-center gap-3 p-8 text-sm font-semibold text-[#58705f]">
          <LoaderCircle className="animate-spin" size={20} />
          {t("loading")}
        </div>
      ) : null}
      {error ? (
        <div className="panel mt-7 flex min-h-72 flex-col items-center justify-center gap-4 p-8 text-center">
          <WifiOff className="text-red-500" size={34} />
          <p className="font-bold">{t("loadFailed")}</p>
          <button
            onClick={() => load()}
            className="rounded-2xl bg-[#e6f2f6] px-5 py-2.5 font-bold text-[#315f72]"
          >
            {t("retry")}
          </button>
        </div>
      ) : null}
      {!loading && !error && displayDevices.length === 0 ? (
        <div className="panel mt-7 flex min-h-72 flex-col items-center justify-center p-8 text-center">
          <span className="grid size-16 place-items-center rounded-3xl bg-[#e2f0f5] text-[#219442]">
            <PlugZap size={30} />
          </span>
          <h2 className="mt-5 text-xl font-black">{t("emptyTitle")}</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-[#6b766d]">
            {t("emptyBody")}
          </p>
          <Link
            href="/devices/add"
            className="mt-5 rounded-2xl bg-[#0e3545] px-5 py-3 font-bold text-white"
          >
            {t("emptyAction")}
          </Link>
        </div>
      ) : null}

      {!loading && !error && displayDevices.length > 0 ? (
        <label className="device-directory-filter">
          <span>{locale === "th" ? "ห้อง" : "Room"}</span>
          <select value={room} onChange={(event) => setRoom(event.target.value)}>
            <option value="">{locale === "th" ? "ทุกห้อง" : "All rooms"}</option>
            {[...rooms.values()].map((item) => (
              <option key={item.id} value={item.id}>{roomName(item, locale)}</option>
            ))}
          </select>
        </label>
      ) : null}

      {!loading && !error && displayDevices.length > 0 ? (
        <section className="mt-5" aria-label={t("title")}>
          {visibleDevices.length === 0 && (
            <p className="p-5 text-sm text-[#46545d]">
              {locale === "th" ? "ยังไม่มีอุปกรณ์ในห้องนี้" : "No appliances in this room yet"}
            </p>
          )}
          <ul className="dashboard-device-list">
            {visibleDevices.map((device) => {
              const online = device.state?.connectionStatus === "ONLINE";
              const placeholder = device.type === "UNCONNECTED_APPLIANCE";
              const canControl = !placeholder && (device.type !== "TELEMETRY_SMART_PLUG" || device.relayPilotEnabled);
              const name = deviceDisplayName(device);
              return (
                <li key={device.id} className="dashboard-device-row">
                  <span className="dashboard-device-icon">
                    <ApplianceLineIcon name={name} icon={sampleDeviceAnchors[device.id]?.icon} />
                  </span>
                  <div className="dashboard-device-info">
                    {placeholder ? <span className="dashboard-device-link">{name}</span> : (
                      <Link href={`/devices/${device.id}`} className="dashboard-device-link">{name}</Link>
                    )}
                    <p className="dashboard-device-meta">
                      <span>{device.room ? roomName(device.room, locale) : t("noRoom")}</span>
                      {!online && <span className="dashboard-device-offline">{deviceText(placeholder ? "notConnected" : "offline")}</span>}
                      {online && device.state?.powerW != null && <span>{number.format(device.state.powerW)} W</span>}
                    </p>
                  </div>
                  {canControl && <PowerToggle
                    deviceId={device.id}
                    label={name}
                    initialState={device.state?.relayState ?? null}
                    demo={demo}
                    unavailable={!online}
                    onConfirmed={refresh}
                  />}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

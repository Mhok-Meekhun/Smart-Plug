"use client";

import {
  Activity,
  LoaderCircle,
  MapPin,
  PlugZap,
  Plus,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { demoMode } from "../lib/supabase/config";
import { PowerToggle } from "./power-toggle";
import { ApplianceIcon } from "./appliance-icon";
import { roomKind, roomName, type RoomSummary } from "../lib/rooms";

type Device = {
  id: string;
  roomId: string | null;
  name: string;
  type: string;
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    voltageV: number | null;
    currentA: number | null;
    powerW: number | null;
  } | null;
};

export function DeviceList({ initialRoomId = "" }: { initialRoomId?: string }) {
  const t = useTranslations("Devices");
  const deviceText = useTranslations("Device");
  const detailText = useTranslations("DeviceDetail");
  const locale = useLocale();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [room, setRoom] = useState(initialRoomId);
  const [catalog, setCatalog] = useState<RoomSummary[]>([]);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

  const load = useCallback((background = false) => {
    if (!background) setLoading(true);
    setError(false);
    apiRequest<Device[]>("/v1/devices")
      .then(setDevices)
      .catch(() => setError(true))
      .finally(() => { if (!background) setLoading(false); });
  }, []);

  useEffect(() => {
    load();
    if (!demoMode()) return;
    const timer = setInterval(() => load(true), 5_000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    let active = true;
    apiRequest<{ id: string }[]>("/v1/homes")
      .then((homes) => Promise.all(homes.map(({ id }) => apiRequest<RoomSummary[]>(`/v1/homes/${id}/rooms`))))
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
  const visibleDevices = devices.filter((device) => !room || device.roomId === room);

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 md:px-8 lg:px-10 lg:py-12">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold tracking-[.16em] text-[#376d81]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-3 text-3xl font-black tracking-[-.04em] md:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-[#5d6b71]">
            {t("subtitle")}
          </p>
        </div>
        <Link
          href="/devices/add"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#285b70] px-5 font-bold text-white shadow-lg shadow-green-900/15"
        >
          <Plus size={18} />
          {t("add")}
        </Link>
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
      {!loading && !error && devices.length === 0 ? (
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
            className="mt-5 rounded-2xl bg-[#285b70] px-5 py-3 font-bold text-white"
          >
            {t("emptyAction")}
          </Link>
        </div>
      ) : null}

      {!loading && !error && devices.length > 0 ? (
        <div className="ruan-filters mt-6" aria-label={locale === "th" ? "กรองตามห้อง" : "Filter by room"}>
          <button type="button" aria-pressed={!room} onClick={() => setRoom("")}>{locale === "th" ? "ทุกห้อง" : "All rooms"}</button>
          {[...rooms.values()].map((item) => (
            <button key={item.id} type="button" aria-pressed={room === item.id} onClick={() => setRoom(item.id)}>
              {roomName(item, locale)}
            </button>
          ))}
        </div>
      ) : null}

      {!loading && !error && devices.length > 0 ? (
        <section className="stagger-in mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleDevices.length === 0 && <p className="panel p-5 md:col-span-2 xl:col-span-3">
            {locale === "th" ? "ยังไม่มีอุปกรณ์ในห้องนี้" : "No appliances in this room yet"}
          </p>}
          {visibleDevices.map((device) => {
            const online = device.state?.connectionStatus === "ONLINE";
            const simulated = device.type === "SIMULATED_SMART_PLUG";
            return (
              <article key={device.id} className="device-card p-5 md:p-6">
                <div className="flex items-start gap-4">
                  <span className={`device-icon ${online ? "" : "is-off"}`} data-room={device.room ? roomKind(device.room) : "other"}>
                    <ApplianceIcon name={device.name} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/devices/${device.id}`}
                        className="truncate font-black hover:text-[#315f72]"
                      >
                        {device.name}
                      </Link>
                      {simulated ? (
                        <span className="rounded-full bg-[#f0ebfb] px-2 py-1 text-[.62rem] font-bold text-[#69449e]">
                          {t("simulated")}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#78827a]">
                      <MapPin size={13} />
                      {device.room ? roomName(device.room, locale) : t("noRoom")}
                    </p>
                  </div>
                  {device.type === "TELEMETRY_SMART_PLUG" ? (
                    <span className="text-xs font-bold text-[#315f72]">{detailText("telemetryOnly")}</span>
                  ) : <PowerToggle
                    deviceId={device.id}
                    initialState={Boolean(device.state?.relayState)}
                    demo={demoMode()}
                    unavailable={demoMode() && !online}
                    onConfirmed={() => load(true)}
                  />}
                </div>
                <div className="mt-5 flex items-center justify-between rounded-2xl bg-[#f6f9f6] p-3.5">
                  <span
                    className={`flex items-center gap-2 text-xs font-bold ${online ? "text-[#218d40]" : "text-[#7d867f]"}`}
                  >
                    <span className={`status-dot ${online ? "is-online" : ""}`} />
                    {online ? <Wifi size={15} /> : <WifiOff size={15} />}{" "}
                    {online ? deviceText("online") : deviceText("offline")}
                  </span>
                  <span className="metric-number flex items-center gap-1 font-black">
                    <Zap size={15} className="text-[#e9a31b]" />
                    {number.format(device.state?.powerW ?? 0)} W
                  </span>
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-[#e5ebe6] p-2">
                    <dt className="text-[.65rem] text-[#7b857d]">
                      {t("voltage")}
                    </dt>
                    <dd className="metric-number mt-1 text-sm font-bold">
                      {number.format(device.state?.voltageV ?? 0)} V
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#e5ebe6] p-2">
                    <dt className="text-[.65rem] text-[#7b857d]">
                      {t("current")}
                    </dt>
                    <dd className="metric-number mt-1 text-sm font-bold">
                      {number.format(device.state?.currentA ?? 0)} A
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#e5ebe6] p-2">
                    <dt className="text-[.65rem] text-[#7b857d]">
                      {detailText("power")}
                    </dt>
                    <dd className="metric-number mt-1 text-sm font-bold">
                      {device.state?.powerW == null ? "—" : number.format(device.state.powerW)} W
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 flex items-center gap-2 text-[.68rem] text-[#7c867e]">
                  <Activity size={13} />
                  {simulated ? t("simulatorReady") : t("waitingForDevice")}
                </div>
              </article>
            );
          })}
        </section>
      ) : null}
    </main>
  );
}

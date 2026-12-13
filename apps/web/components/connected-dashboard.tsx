"use client";

import {
  Activity,
  ArrowUpRight,
  House,
  CalendarClock,
  LoaderCircle,
  ShieldAlert,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { createClient } from "../lib/supabase/client";
import { EnergyChart } from "./energy-chart";
import { PowerToggle } from "./power-toggle";
import { ApplianceLineIcon } from "./appliance-icon";
import { HomeFloorPlan } from "./home-floor-plan";
import { sampleDeviceAnchors } from "./sample-home-plan";
import { roomName, type RoomSummary } from "../lib/rooms";

type Home = { id: string; name: string; currency: string };
type Device = {
  id: string;
  homeId: string;
  roomId: string | null;
  name: string;
  type: string;
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    powerW: number | null;
    lastSeenAt: string | null;
  } | null;
};
type Schedule = {
  id: string;
  deviceId: string;
  name: string;
  enabled: boolean;
  nextRunAt: string | null;
  desiredRelayState: boolean;
  device: { name: string };
};
type EnergyPoint = { deviceId: string; bucketStart: string; energyKwh: number };
type EnergyResponse = {
  energyKwh: number;
  estimatedCost: number | null;
  currency: string | null;
  points: EnergyPoint[];
};

export function ConnectedDashboard({ demo }: { demo: boolean }) {
  const t = useTranslations("Dashboard");
  const assistant = useTranslations("Assistant");
  const d = useTranslations("Device");
  const detailText = useTranslations("DeviceDetail");
  const locale = useLocale();
  const [homes, setHomes] = useState<Home[]>([]);
  const [selectedHomeId, setSelectedHomeId] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [energy, setEnergy] = useState<EnergyResponse>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>();
  const [useDeviceSheet, setUseDeviceSheet] = useState(false);
  const deviceDialog = useRef<HTMLDialogElement>(null);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const deviceTrigger = useRef<HTMLButtonElement>(null);
  const selectedDevice = devices.find((device) => device.id === selectedDeviceId);
  const currentDeviceId = selectedDevice?.id;
  const otherDevices = devices.filter((device) => device.id !== currentDeviceId);

  useEffect(() => {
    const stackedWorkspace = window.matchMedia("(max-width: 1023px)");
    const update = () => setUseDeviceSheet(stackedWorkspace.matches);
    update();
    stackedWorkspace.addEventListener("change", update);
    return () => stackedWorkspace.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!currentDeviceId) return;
    const dialog = deviceDialog.current;
    const heading = selectedHeading.current;
    if (dialog && !dialog.open) {
      const plan = deviceTrigger.current?.closest(".sample-plan");
      const planContext = window.innerHeight >= 680 ? plan?.closest(".dashboard-floor") : plan;
      planContext?.scrollIntoView({ behavior: "instant", block: "start" });
      dialog.showModal();
    }
    heading?.focus({ preventScroll: true });
    if (!dialog) {
      heading?.closest("section")?.scrollIntoView({ behavior: "instant", block: "nearest" });
    }
  }, [currentDeviceId, useDeviceSheet]);

  const number = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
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
        const [homeItems, deviceItems, scheduleItems] = await Promise.all([
          apiRequest<Home[]>("/v1/homes"),
          apiRequest<Device[]>("/v1/devices"),
          apiRequest<Schedule[]>("/v1/schedules"),
        ]);
        setHomes(homeItems);
        const homeId = homeItems.find((home) => home.id === selectedHomeId)?.id ?? homeItems[0]?.id;
        const homeDevices = deviceItems.filter((device) => device.homeId === homeId);
        setDevices(homeDevices);
        setSchedules(scheduleItems.filter((schedule) => homeDevices.some((device) => device.id === schedule.deviceId)));
        if (homeId) {
          const to = new Date();
          to.setUTCDate(to.getUTCDate() + 1);
          to.setUTCHours(0, 0, 0, 0);
          const from = new Date(to);
          from.setUTCDate(from.getUTCDate() - 7);
          const query = new URLSearchParams({
            homeId,
            bucket: "DAY",
            from: from.toISOString(),
            to: to.toISOString(),
          });
          const [usage, homeRooms] = await Promise.all([
            apiRequest<EnergyResponse>(`/v1/energy?${query}`),
            apiRequest<RoomSummary[]>(`/v1/homes/${homeId}/rooms`),
          ]);
          setEnergy(usage);
          setRooms(homeRooms);
        } else {
          setEnergy(undefined);
          setRooms([]);
        }
        setUpdatedAt(new Date());
      } catch {
        setError(true);
      } finally {
        if (!background) setLoading(false);
      }
    },
    [selectedHomeId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const activeHome = homes.find((home) => home.id === selectedHomeId) ?? homes[0];
  const homeId = activeHome?.id;
  useEffect(() => {
    if (!homeId) return;
    if (demo) {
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
      .channel(`home:${homeId}`, { config: { private: true } })
      .on("broadcast", { event: "telemetry.updated" }, refresh)
      .on("broadcast", { event: "device.state" }, refresh)
      .on("broadcast", { event: "device.availability" }, refresh)
      .on("broadcast", { event: "command.updated" }, refresh)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [demo, homeId, load]);

  const totalPower = devices.reduce(
    (sum, device) => sum + (device.state?.powerW ?? 0),
    0,
  );
  const onlineCount = devices.filter(
    (device) => device.state?.connectionStatus === "ONLINE",
  ).length;
  const daily = new Map<string, number>();
  const byDevice = new Map<string, number>();
  for (const point of energy?.points ?? []) {
    const key = point.bucketStart.slice(0, 10);
    daily.set(key, (daily.get(key) ?? 0) + point.energyKwh);
    byDevice.set(
      point.deviceId,
      (byDevice.get(point.deviceId) ?? 0) + point.energyKwh,
    );
  }
  const todayKey = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(new Date());
  const todayEnergy = daily.get(todayKey) ?? 0;
  const tariffRate =
    energy?.estimatedCost != null && energy.energyKwh > 0
      ? energy.estimatedCost / energy.energyKwh
      : null;
  const todayCost = tariffRate == null ? null : todayEnergy * tariffRate;
  const chartData = [...daily.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, value]) => ({
      label: new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Bangkok",
      }).format(new Date(`${day}T00:00:00Z`)),
      value,
    }));
  const weeklyAverage = chartData.length
    ? (energy?.energyKwh ?? 0) / chartData.length
    : 0;
  const topDeviceId = [...byDevice.entries()].sort(
    (left, right) => right[1] - left[1],
  )[0]?.[0];
  const topDevice = devices.find((device) => device.id === topDeviceId);
  const nextSchedule = schedules
    .filter((schedule) => schedule.enabled && schedule.nextRunAt)
    .sort((left, right) =>
      String(left.nextRunAt).localeCompare(String(right.nextRunAt)),
    )[0];

  function selectDevice(id: string, trigger: HTMLButtonElement) {
    deviceTrigger.current = trigger;
    if (id === currentDeviceId) {
      selectedHeading.current?.focus();
    } else {
      setSelectedDeviceId(id);
    }
  }

  function closeSelectedDevice() {
    deviceDialog.current?.close();
    setSelectedDeviceId(undefined);
    deviceTrigger.current?.focus({ preventScroll: true });
    deviceTrigger.current?.scrollIntoView({ behavior: "instant", block: "nearest" });
  }

  function renderDevicePower(device: Device) {
    if (device.type === "TELEMETRY_SMART_PLUG") {
      return <span className="dashboard-monitor">{detailText("telemetryOnly")}</span>;
    }
    return (
      <PowerToggle
        key={device.id}
        deviceId={device.id}
        label={t("devicePower", { name: device.name })}
        initialState={device.state?.relayState ?? false}
        demo={demo}
        unavailable={demo && device.state?.connectionStatus !== "ONLINE"}
        onConfirmed={() => void load(true)}
      />
    );
  }

  const metrics = [
    { label: t("livePower"), value: number.format(totalPower), unit: "W" },
    { label: t("online"), value: `${onlineCount} / ${devices.length}`, unit: "" },
    { label: t("todayEnergy"), value: number.format(todayEnergy), unit: "kWh" },
    {
      label: t("estimatedCost"),
      value: todayCost == null ? "—" : number.format(todayCost),
      unit: energy?.currency ?? activeHome?.currency ?? "THB",
    },
  ];

  if (loading)
    return (
      <main className="dashboard-main dashboard-state">
        <p role="status">
          <LoaderCircle className="animate-spin" size={24} aria-hidden="true" />
          {t("loading")}
        </p>
      </main>
    );
  if (error && !updatedAt)
    return (
      <main className="dashboard-main dashboard-state">
        <ShieldAlert size={32} aria-hidden="true" />
        <h1>{t("loadFailed")}</h1>
        <button onClick={() => void load()} className="dashboard-action">
          {t("retry")}
        </button>
      </main>
    );

  const sampleLayout = demo && homeId === "demo-home";
  const selectionPanel = (
    <section
      id="dashboard-selected-device"
      className="dashboard-selected-device"
      aria-label={t("selectedDevice")}
      onKeyDown={(event) => {
        if (useDeviceSheet || !selectedDevice || event.key !== "Escape") return;
        event.preventDefault();
        closeSelectedDevice();
      }}
    >
      {selectedDevice ? (
        <>
          <div className="dashboard-selected-heading">
            <span className="dashboard-selected-icon">
              <ApplianceLineIcon
                name={selectedDevice.name}
                icon={sampleLayout ? sampleDeviceAnchors[selectedDevice.id]?.icon : undefined}
                size={24}
              />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="dashboard-selected-name" tabIndex={-1} ref={selectedHeading}>
                {selectedDevice.name}
              </h2>
              <p>{selectedDevice.room ? roomName(selectedDevice.room, locale) : detailText("noRoom")}</p>
            </div>
            <button
              type="button"
              className="dashboard-dismiss-device"
              aria-label={t("closeDeviceDetails")}
              onClick={closeSelectedDevice}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          <dl className="dashboard-selected-readings">
            <div className="dashboard-selected-power">
              <dt>{detailText("power")}</dt>
              <dd>{selectedDevice.state?.powerW == null ? "—" : `${number.format(selectedDevice.state.powerW)} W`}</dd>
            </div>
            <div>
              <dt>{t("connectionStatus")}</dt>
              <dd>{d(selectedDevice.state?.connectionStatus === "ONLINE" ? "online" : "offline")}</dd>
            </div>
          </dl>
          <div className="dashboard-selected-actions">
            <Link href={`/devices/${selectedDevice.id}`} className="dashboard-link">
              {t("openDeviceDetails")} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
            {renderDevicePower(selectedDevice)}
          </div>
        </>
      ) : <p className="dashboard-selection-hint">{t("pickDevice")}</p>}
    </section>
  );

  return (
    <main className="dashboard-main">
      <div className="dashboard-overview">
        <header className="dashboard-intro">
          <div>
            <h1>{t("overview")}</h1>
            {homes.length === 1 && <p><House size={16} aria-hidden="true" />{activeHome?.name}</p>}
          </div>
          <Link href="/assistant" className="dashboard-link">
            {assistant("entry")} <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          {homes.length > 1 && (
            <div className="dashboard-home-filter">
              <label htmlFor="dashboard-home">{t("selectHome")}</label>
              <select id="dashboard-home" value={homeId} onChange={(event) => {
                setSelectedDeviceId(undefined);
                setSelectedHomeId(event.target.value);
              }}>
                {homes.map((home) => <option value={home.id} key={home.id}>{home.name}</option>)}
              </select>
            </div>
          )}
        </header>
        <section className="dashboard-summary" aria-labelledby="dashboard-summary-title">
          <h2 id="dashboard-summary-title" className="sr-only">{t("summary")}</h2>
          <dl>
            {metrics.map(({ label, value, unit }) => (
              <div key={label} className="dashboard-metric">
                <dt>{label}</dt>
                <dd>{value}{unit && <span>{unit}</span>}</dd>
              </div>
            ))}
          </dl>
          {updatedAt && <time className="dashboard-updated" dateTime={updatedAt.toISOString()}>
            {t("updatedAt", { value: dateTime.format(updatedAt) })}
          </time>}
        </section>
      </div>
      {error && (
        <div role="alert" className="dashboard-alert">
          <span>{t("refreshFailed")}</span>
          <button onClick={() => void load(true)} className="underline">{t("retry")}</button>
        </div>
      )}

      <div className="dashboard-workspace">
        <HomeFloorPlan
          rooms={rooms}
          devices={devices}
          locale={locale}
          sampleLayout={sampleLayout}
          selectedDeviceId={currentDeviceId}
          onSelectDevice={selectDevice}
        />

        <div className="dashboard-device-column">
          {devices.length > 0 && (useDeviceSheet ? (
            selectedDevice ? (
              <dialog
                ref={deviceDialog}
                className="dashboard-device-sheet"
                aria-labelledby="dashboard-selected-name"
                onCancel={(event) => {
                  event.preventDefault();
                  closeSelectedDevice();
                }}
              >
                {selectionPanel}
              </dialog>
            ) : <div id="dashboard-selected-device" hidden />
          ) : selectionPanel)}

          {(!selectedDevice || otherDevices.length > 0) && (
            <section className="dashboard-device-panel" aria-labelledby="dashboard-devices-title">
              <div className="dashboard-card-heading">
                <h2 id="dashboard-devices-title">{t(selectedDevice ? "otherDevices" : "devices")}</h2>
                <Link href="/devices" className="dashboard-link">
                  {t("viewAll")} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
              {devices.length === 0 ? (
                <div className="dashboard-empty">
                  <p>{t("empty")}</p>
                  <Link href="/devices/add" className="dashboard-action">{t("addDevice")}</Link>
                </div>
              ) : (
                <ul className="dashboard-device-list">
                  {otherDevices.map((device) => {
                    const online = device.state?.connectionStatus === "ONLINE";
                    const powerW = device.state?.powerW;
                    return (
                      <li key={device.id} className="dashboard-device-row">
                        <span className="dashboard-device-icon">
                          <ApplianceLineIcon
                            name={device.name}
                            icon={sampleLayout ? sampleDeviceAnchors[device.id]?.icon : undefined}
                          />
                        </span>
                        <div className="dashboard-device-info">
                          <Link href={`/devices/${device.id}`} className="dashboard-device-link">{device.name}</Link>
                          {(device.room || !online || powerW != null) && (
                            <p className="dashboard-device-meta">
                              {device.room && <span>{roomName(device.room, locale)}</span>}
                              {!online && <span className="dashboard-device-offline">{d("offline")}</span>}
                              {powerW != null && <span>{number.format(powerW)} W</span>}
                            </p>
                          )}
                        </div>
                        {renderDevicePower(device)}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

        <section className="dashboard-card dashboard-energy" aria-labelledby="dashboard-energy-title">
          <div className="dashboard-card-heading">
            <div>
              <h2 id="dashboard-energy-title">{t("lastSevenDays")}</h2>
              <p>{t("weeklyAverage")}: {number.format(weeklyAverage)} kWh</p>
            </div>
            <Link href="/energy" className="dashboard-link">
              {t("energyDetails")} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <div className="dashboard-chart">
            {chartData.length ? (
              <EnergyChart data={chartData} />
            ) : (
              <p className="dashboard-empty">{t("noEnergy")}</p>
            )}
          </div>
          <dl className="dashboard-notes">
            {topDevice && (
              <div>
                <dt><Activity size={17} aria-hidden="true" />{t("topConsumer")}</dt>
                <dd><Link href={`/devices/${topDevice.id}`} className="dashboard-device-link">{topDevice.name}</Link></dd>
              </div>
            )}
            <div>
              <dt><CalendarClock size={17} aria-hidden="true" />{t("nextSchedule")}</dt>
              <dd>
                {nextSchedule?.nextRunAt
                  ? `${nextSchedule.name} · ${dateTime.format(new Date(nextSchedule.nextRunAt))}`
                  : t("noSchedule")}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </main>
  );
}

"use client";

import {
  ArrowUpRight,
  House,
  LoaderCircle,
  ShieldAlert,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "../i18n/navigation";
import { apiRequest } from "../lib/api-client";
import { createClient } from "../lib/supabase/client";
import { PowerToggle } from "./power-toggle";
import { ApplianceLineIcon } from "./appliance-icon";
import { HomeFloorPlan } from "./home-floor-plan";
import { deviceDisplayName, isConnectedDevice } from "../lib/device-display";
import { sampleDeviceAnchors, unconnectedAppliances } from "./sample-home-plan";
import { roomName, type RoomSummary } from "../lib/rooms";

type Home = { id: string; name: string; currency: string };
type Device = {
  id: string;
  homeId: string;
  roomId: string | null;
  name: string;
  type: string;
  relayPilotEnabled?: boolean;
  room: { name: string } | null;
  state: {
    connectionStatus: "ONLINE" | "OFFLINE" | "CONNECTING" | "ERROR";
    relayState: boolean;
    powerW: number | null;
    lastSeenAt: string | null;
  } | null;
};
type EnergyResponse = {
  energyKwh: number;
  estimatedCost: number | null;
  currency: string | null;
  points: { energyKwh: number }[];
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
  const [energy, setEnergy] = useState<EnergyResponse>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>();
  const [useDeviceSheet, setUseDeviceSheet] = useState(false);
  const deviceDialog = useRef<HTMLDialogElement>(null);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const deviceTrigger = useRef<HTMLButtonElement>(null);
  const activeHome = homes.find((home) => home.id === selectedHomeId) ?? homes[0];
  const homeId = activeHome?.id;
  const appliances = !demo && homeId ? unconnectedAppliances(rooms, devices) : [];
  const displayDevices: Device[] = [...devices, ...appliances.map((item) => ({ ...item, homeId: homeId ?? "" }))];
  const selectedDevice = displayDevices.find((device) => device.id === selectedDeviceId);
  const currentDeviceId = selectedDevice?.id;
  const otherDevices = displayDevices.filter((device) => device.id !== currentDeviceId);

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
        const [homeItems, deviceItems] = await Promise.all([
          apiRequest<Home[]>("/v1/homes"),
          apiRequest<Device[]>("/v1/devices"),
        ]);
        setHomes(homeItems);
        const homeId = homeItems.find((home) => home.id === selectedHomeId)?.id ?? homeItems[0]?.id;
        const homeDevices = deviceItems
          .filter((device) => device.homeId === homeId && (demo || isConnectedDevice(device)))
          .map((device) => ({ ...device, name: deviceDisplayName(device) }));
        setDevices(homeDevices);
        if (homeId) {
          const bangkokDate = new Intl.DateTimeFormat("en-CA", {
            year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Bangkok",
          }).format(new Date());
          const from = new Date(`${bangkokDate}T00:00:00+07:00`);
          const to = new Date(from.getTime() + 86_400_000);
          const query = new URLSearchParams({
            homeId,
            bucket: demo ? "DAY" : "HOUR",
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
    [demo, selectedHomeId],
  );

  const refreshDevices = useCallback(() => void load(true), [load]);

  useEffect(() => {
    void load();
  }, [load]);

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
    const fallback = setInterval(() => { if (!document.hidden) refresh(); }, 15_000);
    return () => {
      clearInterval(fallback);
      if (timer) clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [demo, homeId, load]);

  const onlineDevices = devices.filter((device) => device.state?.connectionStatus === "ONLINE");
  const liveReadings = onlineDevices.flatMap((device) => device.state?.powerW ?? []);
  const totalPower = liveReadings.reduce((sum, power) => sum + power, 0);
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
    if (device.type === "UNCONNECTED_APPLIANCE" ||
        (device.type === "TELEMETRY_SMART_PLUG" && !device.relayPilotEnabled)) return null;
    return (
      <PowerToggle
        key={device.id}
        deviceId={device.id}
        label={t("devicePower", { name: device.name })}
        initialState={device.state?.relayState ?? null}
        demo={demo}
        unavailable={device.state?.connectionStatus !== "ONLINE"}
        onConfirmed={refreshDevices}
      />
    );
  }

  const metrics = [
    { label: t("livePower"), value: liveReadings.length ? number.format(totalPower) : "—", unit: "W" },
    { label: t("online"), value: `${onlineDevices.length} / ${devices.length}`, unit: "" },
    { label: t("todayEnergy"), value: energy?.points.length ? number.format(energy.energyKwh) : "—", unit: "kWh" },
    {
      label: t("estimatedCost"),
      value: energy?.points.length && energy.estimatedCost != null ? number.format(energy.estimatedCost) : "—",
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

  const sampleLayout = Boolean(homeId);
  const selectedIsPlaceholder = selectedDevice?.type === "UNCONNECTED_APPLIANCE";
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
          {selectedIsPlaceholder ? <p className="dashboard-device-meta">{d("notConnected")}</p> : <>
          <dl className="dashboard-selected-readings">
            <div className="dashboard-selected-power">
              <dt>{detailText("power")}</dt>
              <dd>{selectedDevice.state?.connectionStatus !== "ONLINE" || selectedDevice.state.powerW == null ? "—" : `${number.format(selectedDevice.state.powerW)} W`}</dd>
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
          </>}
        </>
      ) : null}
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
          devices={displayDevices}
          locale={locale}
          sampleLayout={sampleLayout}
          selectedDeviceId={currentDeviceId}
          onSelectDevice={selectDevice}
        />

        <div className="dashboard-device-column">
          {displayDevices.length > 0 && (useDeviceSheet ? (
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
          ) : selectedDevice ? selectionPanel : <div id="dashboard-selected-device" hidden />)}

          {(!selectedDevice || otherDevices.length > 0) && (
            <section className="dashboard-device-panel" aria-labelledby="dashboard-devices-title">
              <div className="dashboard-card-heading">
                <h2 id="dashboard-devices-title">{t(selectedDevice ? "otherDevices" : "devices")}</h2>
                <Link href="/devices" className="dashboard-link">
                  {t("viewAll")} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
              {displayDevices.length === 0 ? (
                <div className="dashboard-empty">
                  <p>{t("empty")}</p>
                  <Link href="/devices/add" className="dashboard-action">{t("addDevice")}</Link>
                </div>
              ) : (
                <ul className="dashboard-device-list">
                  {otherDevices.map((device) => {
                    const online = device.state?.connectionStatus === "ONLINE";
                    const powerW = online ? device.state?.powerW : null;
                    const placeholder = device.type === "UNCONNECTED_APPLIANCE";
                    return (
                      <li key={device.id} className="dashboard-device-row">
                        <span className="dashboard-device-icon">
                          <ApplianceLineIcon
                            name={device.name}
                            icon={sampleLayout ? sampleDeviceAnchors[device.id]?.icon : undefined}
                          />
                        </span>
                        <div className="dashboard-device-info">
                          {placeholder ? <span className="dashboard-device-link">{device.name}</span> : <Link href={`/devices/${device.id}`} className="dashboard-device-link">{device.name}</Link>}
                          {(device.room || !online || powerW != null) && (
                            <p className="dashboard-device-meta">
                              {device.room && <span>{roomName(device.room, locale)}</span>}
                              {!online && <span className="dashboard-device-offline">{d(placeholder ? "notConnected" : "offline")}</span>}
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

      </div>
    </main>
  );
}

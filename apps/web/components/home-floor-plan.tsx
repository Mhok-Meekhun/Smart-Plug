import { ArrowUpRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "../i18n/navigation";
import { roomKind, roomName, type RoomSummary } from "../lib/rooms";
import { ApplianceLineIcon } from "./appliance-icon";
import {
  SampleHomePlan, roomsForPlan, sampleDeviceAnchors, samplePlanPosition,
} from "./sample-home-plan";

type FloorDevice = {
  id: string;
  name: string;
  type?: string;
  roomId: string | null;
  state: { connectionStatus: string; relayState: boolean } | null;
};

type SelectDevice = (id: string, trigger: HTMLButtonElement) => void;

export function HomeFloorPlan({ rooms, devices, locale, sampleLayout, selectedDeviceId, onSelectDevice }: {
  rooms: RoomSummary[];
  devices: FloorDevice[];
  locale: string;
  sampleLayout: boolean;
  selectedDeviceId: string | undefined;
  onSelectDevice: SelectDevice;
}) {
  const thai = locale === "th";
  const planRooms = roomsForPlan(rooms);
  const allRooms = [...rooms, ...planRooms.map(({ room }) => room).filter(({ id }) => !rooms.some((room) => room.id === id))];
  const roomIds = new Set(allRooms.map(({ id }) => id));
  const unassigned = devices.filter(({ roomId }) => !roomId || !roomIds.has(roomId));
  const sections = allRooms.map((room) => ({
    id: room.id,
    name: roomName(room, locale),
    kind: roomKind(room),
    devices: devices.filter(({ roomId }) => roomId === room.id),
  }));

  const planDevicePositions = [
    { x: 157, y: 265 }, { x: 425, y: 60 }, { x: 165, y: 125 },
    { x: 640, y: 285 }, { x: 484, y: 414 }, { x: 566, y: 416 },
  ];
  const placedRooms = new Set<string>();
  const markers = sampleLayout ? devices.flatMap<{ device: FloorDevice; anchor: { x: number; y: number; icon?: LucideIcon | undefined } }>((device) => {
    const roomIndex = planRooms.findIndex(({ room }) => room.id === device.roomId);
    if (roomIndex === -1) return [];
    const position = sampleDeviceAnchors[device.id];
    if (position && position.roomId === planRooms[roomIndex]?.id) {
      return [{ device, anchor: position }];
    }
    const roomId = planRooms[roomIndex]!.room.id;
    if (placedRooms.has(roomId)) return [];
    placedRooms.add(roomId);
    return [{ device, anchor: { ...planDevicePositions[roomIndex]!, icon: undefined } }];
  }) : [];
  const markerIds = new Set(markers.map(({ device }) => device.id));
  const remainingRooms = sampleLayout ? sections.flatMap((room) => {
    const remainingDevices = room.devices.filter(({ id }) => !markerIds.has(id));
    const roomOnPlan = planRooms.some((entry) => entry.room.id === room.id);
    return !roomOnPlan || remainingDevices.length > 0 ? [{ ...room, devices: remainingDevices }] : [];
  }) : sections;

  return (
    <section className="dashboard-card dashboard-floor" aria-labelledby="floor-plan-title">
      <div className="dashboard-card-heading">
        <h2 id="floor-plan-title">{thai ? "ผังบ้าน" : "Home floor plan"}</h2>
        <Link href="/home/rooms" className={sections.length ? "dashboard-link" : "dashboard-action"}>
          {thai ? "จัดการห้อง" : "Manage rooms"} <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {devices.length > 0 && (
        <div className="floor-plan-key">
          <span><i data-state="active" />{thai ? "เปิด" : "On"}</span>
          <span><i data-state="off" />{thai ? "ปิด" : "Off"}</span>
          <span><i data-state="offline" />{thai ? "ออฟไลน์" : "Offline"}</span>
        </div>
      )}
      {sampleLayout && (
        <SampleHomePlan>
          {planRooms.map(({ room: planRoom, x, y }) => {
            const room = sections.find((item) => item.id === planRoom.id);
            if (!room) return null;
            const label = room.kind === "laundry" && room.name === "Laundry room" ? "Laundry" : room.name;
            return (
              <Link
                key={room.id}
                className="sample-room-label"
                data-room={room.kind}
                style={samplePlanPosition(x, y)}
                aria-label={label === room.name ? undefined : room.name}
                href={{ pathname: "/devices", query: { room: room.id } }}
              >
                <span>{label}</span>
              </Link>
            );
          })}
          {markers.map(({ device, anchor }) => {
            const selected = device.id === selectedDeviceId;
            return (
              <div
                key={device.id}
                className="sample-marker-position"
                data-label-side={anchor.x > 500 ? "left" : "right"}
                style={samplePlanPosition(anchor.x, anchor.y)}
              >
                <FloorDeviceButton
                  device={device}
                  thai={thai}
                  selected={selected}
                  onSelect={onSelectDevice}
                  marker={<ApplianceLineIcon name={device.name} icon={anchor.icon} size={19} />}
                />
                {selected && <span className="sample-marker-label" aria-hidden="true">{device.name}</span>}
              </div>
            );
          })}
        </SampleHomePlan>
      )}
      {remainingRooms.length > 0 && (
        <div className={sampleLayout ? "floor-plan-grid mt-3" : "floor-plan-grid"}>
          {remainingRooms.map((room) => (
            <section
              key={room.id}
              className="floor-room"
              data-room={room.kind}
              data-selected={room.devices.some((device) => device.id === selectedDeviceId) || undefined}
            >
              <h3 className="floor-room-heading">
                <Link href={{ pathname: "/devices", query: { room: room.id } }}>
                  <span>{room.name}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </Link>
              </h3>
              {room.devices.length ? <ul className="floor-device-list">
                {room.devices.map((device) => (
                  <FloorDeviceItem
                    key={device.id}
                    device={device}
                    thai={thai}
                    selected={device.id === selectedDeviceId}
                    onSelect={onSelectDevice}
                  />
                ))}
              </ul> : <p className="floor-room-empty">{thai ? "ยังไม่มีอุปกรณ์" : "No appliances yet"}</p>}
            </section>
          ))}
        </div>
      )}
      {sections.length === 0 && (
        <p className="dashboard-empty">
          {thai ? "เพิ่มห้องเพื่อเริ่มจัดผังบ้าน" : "Add rooms to lay out your home"}
        </p>
      )}
      {unassigned.length > 0 && <section className="floor-unassigned">
        <h3 className="mb-2 font-bold">{thai ? "ยังไม่ระบุห้อง" : "Unassigned appliances"}</h3>
        <ul className="floor-device-list">
          {unassigned.map((device) => (
            <FloorDeviceItem
              key={device.id}
              device={device}
              thai={thai}
              selected={device.id === selectedDeviceId}
              onSelect={onSelectDevice}
            />
          ))}
        </ul>
      </section>}
    </section>
  );
}

type DeviceButtonProps = {
  device: FloorDevice;
  thai: boolean;
  selected: boolean;
  onSelect: SelectDevice;
};

function FloorDeviceItem(props: DeviceButtonProps) {
  return <li><FloorDeviceButton {...props} /></li>;
}

function FloorDeviceButton({
  device, thai, selected, onSelect, marker,
}: DeviceButtonProps & { marker?: ReactNode }) {
  const online = device.state?.connectionStatus === "ONLINE";
  const active = online && device.state?.relayState;
  const telemetryOnly = device.type === "TELEMETRY_SMART_PLUG";
  const status = device.type === "UNCONNECTED_APPLIANCE" ? (thai ? "ยังไม่เชื่อมต่อ" : "Not connected") : online
    ? telemetryOnly ? (thai ? "ออนไลน์" : "Online") : active ? (thai ? "เปิด" : "On") : (thai ? "ปิด" : "Off")
    : (thai ? "ออฟไลน์" : "Offline");
  const state = online ? active ? "active" : "off" : "offline";
  return (
    <button
      type="button"
      className={marker ? "sample-marker" : "floor-device"}
      aria-pressed={selected}
      aria-controls="dashboard-selected-device"
      title={marker ? `${device.name} · ${status}` : undefined}
      onClick={(event) => onSelect(device.id, event.currentTarget)}
    >
      {marker ? (
        <>
          {marker}
          <span className="sr-only">{device.name} · {status}</span>
          <i className="sample-marker-dot" data-state={state} aria-hidden="true" />
        </>
      ) : (
        <>
          <ApplianceLineIcon name={device.name} icon={sampleDeviceAnchors[device.id]?.icon} />
          <span className="min-w-0">
            <strong>{device.name}</strong>
            <small><i data-state={state} aria-hidden="true" />{status}</small>
          </span>
        </>
      )}
    </button>
  );
}

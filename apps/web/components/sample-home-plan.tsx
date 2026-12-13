import {
  AirVent, CookingPot, Fan, LampFloor, Lightbulb, Microwave,
  Monitor, Refrigerator, WashingMachine, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { roomCategories, roomKind, type RoomSummary } from "../lib/rooms";

export const sampleRoomAnchors = [
  { id: "demo-room-0", x: 171, y: 425 },
  { id: "demo-room-1", x: 518, y: 189 },
  { id: "demo-room-2", x: 234, y: 200 },
  { id: "demo-room-3", x: 607, y: 301 },
  { id: "demo-room-4", x: 423, y: 272 },
  { id: "demo-room-5", x: 608, y: 441 },
] as const;

type Placement = { roomId: string; x: number; y: number; icon: LucideIcon };

export const sampleDeviceAnchors: Readonly<Partial<Record<string, Placement>>> = {
  "demo-tv": { roomId: "demo-room-0", x: 78, y: 337, icon: Monitor },
  "demo-fan": { roomId: "demo-room-1", x: 472, y: 113, icon: Fan },
  "demo-lamp": { roomId: "demo-room-0", x: 254, y: 346, icon: LampFloor },
  "demo-fridge": { roomId: "demo-room-2", x: 77, y: 74, icon: Refrigerator },
  "demo-kettle": { roomId: "demo-room-2", x: 111, y: 195, icon: CookingPot },
  "demo-ac": { roomId: "demo-room-1", x: 636, y: 79, icon: AirVent },
  "demo-microwave": { roomId: "demo-room-2", x: 232, y: 76, icon: Microwave },
  "demo-dining-light": { roomId: "demo-room-4", x: 396, y: 360, icon: Lightbulb },
  "demo-washer": { roomId: "demo-room-5", x: 609, y: 372, icon: WashingMachine },
};

const applianceNames = {
  "demo-tv": "Smart TV",
  "demo-fan": "Ceiling fan",
  "demo-lamp": "Floor lamp",
  "demo-fridge": "Refrigerator",
  "demo-kettle": "Electric kettle",
  "demo-ac": "Air conditioner",
  "demo-microwave": "Microwave",
  "demo-dining-light": "Dining lamp",
  "demo-washer": "Washing machine",
};

export function roomsForPlan(rooms: RoomSummary[]) {
  return roomCategories.map((category, index) => ({
    ...sampleRoomAnchors[index]!,
    room: rooms.find((room) => roomKind(room) === category.key) ?? {
      id: sampleRoomAnchors[index]!.id, name: category.en, icon: category.key,
    },
  }));
}

export function unconnectedAppliances(rooms: RoomSummary[], devices: { name: string; roomId: string | null }[]) {
  const plan = roomsForPlan(rooms);
  return Object.entries(applianceNames).flatMap(([id, name]) => {
    const anchor = sampleDeviceAnchors[id]!;
    const { room } = plan.find((entry) => entry.id === anchor.roomId)!;
    if (devices.some((device) => device.roomId === room.id && device.name.toLowerCase() === name.toLowerCase())) {
      return [];
    }
    return [{ id, name, roomId: room.id, room, type: "UNCONNECTED_APPLIANCE", state: null }];
  });
}

export function samplePlanPosition(x: number, y: number) {
  return { left: `${x / 7.2}%`, top: `${y / 5}%` };
}

export function SampleHomePlan({ children }: { children: ReactNode }) {
  return (
    <div className="sample-plan">
      <svg className="sample-plan-drawing" viewBox="0 0 720 500" preserveAspectRatio="none" aria-hidden="true">
        <path className="sample-base" d="M38 32H678V462H38Z" />
        <path className="sample-kitchen" d="M38 32H305V225H38Z" />
        <path className="sample-living" d="M38 225H311V462H38Z" />
        <path className="sample-dining" d="M311 225H535V462H311Z" />
        <path className="sample-bedroom" d="M375 32H678V225H375Z" />
        <path className="sample-bath" d="M535 225H678V331H535Z" />
        <path className="sample-laundry" d="M535 331H678V462H535Z" />

        <g className="sample-furniture">
          <path d="M49 43H286V101H108V190H49Z" />
          <rect x="114" y="55" width="65" height="34" rx="6" />
          <rect x="59" y="122" width="40" height="56" rx="5" />
          <circle cx="70" cy="135" r="5" /><circle cx="87" cy="135" r="5" />
          <circle cx="70" cy="157" r="5" /><circle cx="87" cy="157" r="5" />
          <rect x="515" y="64" width="118" height="100" rx="8" />
          <rect x="524" y="72" width="45" height="25" rx="4" />
          <rect x="578" y="72" width="45" height="25" rx="4" />
          <path d="M515 104H633" />
          <rect x="644" y="75" width="23" height="35" rx="4" />
          <rect x="51" y="291" width="24" height="100" rx="5" />
          <path d="M223 300H270V404H206V369H223Z" />
          <path d="M248 303V389H210 M223 344H248" />
          <rect x="147" y="326" width="43" height="65" rx="12" />
          <rect x="124" y="282" width="157" height="126" rx="10" className="sample-rug" />
          <rect x="366" y="306" width="81" height="89" rx="16" />
          <rect x="384" y="293" width="44" height="15" rx="4" />
          <rect x="384" y="395" width="44" height="15" rx="4" />
          <rect x="352" y="327" width="15" height="45" rx="4" />
          <rect x="446" y="327" width="15" height="45" rx="4" />
          <rect x="548" y="234" width="52" height="52" rx="8" />
          <path d="M625 237H653V256Q654 277 639 277T625 256Z" />
          <rect x="549" y="346" width="113" height="49" rx="5" />
          <path d="M581 347V395 M633 347V395" />
        </g>

        <g className="sample-walls">
          <path d="M38 32H311 M365 32H678V462H471 M416 462H38V32" />
          <path d="M305 34V161 M305 203V225H234 M190 225H39 M311 266V462" />
          <path d="M375 34V155 M375 199V225H421 M465 225H678" />
          <path d="M535 225V259 M535 301V361 M535 405V460 M535 331H678" />
        </g>
        <g className="sample-doors">
          <path d="M311 32V85 A54 54 0 0 0 365 32 M305 161H263 A42 42 0 0 0 305 203 M190 225V181 A44 44 0 0 1 234 225 M375 155H419 A44 44 0 0 1 375 199 M421 225V269 A44 44 0 0 0 465 225 M535 259H577 A42 42 0 0 1 535 301 M535 361H579 A44 44 0 0 1 535 405 M416 462V407 A55 55 0 0 1 471 462" />
        </g>
        <g className="sample-windows">
          <path d="M141 32H249 M473 32H582 M678 139V192 M38 278V326 M118 462H211 M566 462H628" />
        </g>
      </svg>
      {children}
    </div>
  );
}

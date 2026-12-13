import { thaiLabel } from "./thai-speech";
import { roomKind, roomName } from "./rooms";

export type AssistantDevice = {
  id: string;
  homeId: string;
  name: string;
  type: string;
  relayPilotEnabled?: boolean;
  room: { name: string } | null;
  state: { connectionStatus: string; powerW: number | null } | null;
};

export type RoutineStep = { deviceId: string; time: string; relayState: boolean };
export type RoutineDraft = {
  kind: "routine";
  wakeTime: string;
  date?: string;
  scheduledRelay?: true;
  weekdays: number[];
  steps: RoutineStep[];
};
export type RelayDraft = { kind: "relay"; deviceId: string; relayState: boolean };
type Clarification = { kind: "clarify"; deviceIds: string[]; relayState: boolean };
export type CommandDraft = RelayDraft | RoutineDraft;
export type AssistantIntent = CommandDraft | Clarification |
  { kind: "device-count"; onlineOnly: boolean } |
  { kind: "load" | "no-device" | "bad-time" | "unsupported" };

export const routineDays = {
  all: [0, 1, 2, 3, 4, 5, 6],
  weekdays: [1, 2, 3, 4, 5],
  weekend: [0, 6],
};

export const isClockTime = (value: unknown): value is string =>
  typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

const compact = (value: string) => value.toLowerCase().replace(/\s+/g, "");
const lamp = /\b(lamp|light)\b|โคม|^ไฟ$/i;
const fan = /\bfan\b|พัดลม/i;

function roomsFor(device: AssistantDevice) {
  if (!device.room) return [];
  const names = [device.room.name, roomName(device.room, "th"), roomName(device.room, "en"), thaiLabel(roomName(device.room, "th"))];
  if (names.includes("ห้องรับประทานอาหาร")) names.push("ห้องอาหาร");
  return names.map(compact);
}

export function assistantFallback(
  phrase: string,
  intent: AssistantIntent,
  devices: AssistantDevice[],
  demo: boolean,
) {
  if (intent.kind === "load" || intent.kind === "device-count") return null;
  const text = compact(phrase);
  return devices.filter(device => canControlDevice(device, demo) && device.name.length <= 64)
    .map(device => {
      const room = device.room ? roomName(device.room, "th") : undefined;
      const score = Number(text.includes(compact(device.name))) * 2 +
        Number(roomsFor(device).some(name => name && text.includes(name)));
      return { score, name: device.name, room: room && room.length <= 64 ? room : undefined };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ name, room }) => ({ name, room }));
}

export function resolveAssistantChoice(
  local: Clarification,
  suggestion: AssistantIntent,
  recentDeviceId?: string,
): AssistantIntent {
  if (suggestion.kind === "relay" && suggestion.relayState === local.relayState &&
      suggestion.deviceId === recentDeviceId && local.deviceIds.includes(suggestion.deviceId)) {
    return suggestion;
  }
  return local;
}

function selectDevice(matches: AssistantDevice[], relayState: boolean): AssistantIntent {
  if (matches.length === 1) return { kind: "relay", deviceId: matches[0]!.id, relayState };
  if (matches.length > 1) return { kind: "clarify", deviceIds: matches.map(({ id }) => id), relayState };
  return { kind: "no-device" };
}

function findDevices(devices: AssistantDevice[], value: string, allowRoomOnly: boolean) {
  const selection = compact(value.replace(/^the\s+/i, "").replace(/\s+in\s+the\s+/i, " in "));
  return devices.filter(device => {
    const names = [compact(device.name), compact(thaiLabel(device.name))];
    if (lamp.test(device.name)) names.push("ไฟ", "โคมไฟ", "light", "lamp");
    if (fan.test(device.name)) names.push("พัดลม", "fan");
    return names.includes(selection) || roomsFor(device).some(room =>
      (allowRoomOnly && room === selection) || names.some(name =>
        selection === name + room || selection === name + "in" + room || selection === name + "ใน" + room
      ));
  });
}

function minutesOf(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

function clock(minutes: number) {
  const sameDay = Math.max(0, Math.min(1439, minutes));
  return [Math.floor(sameDay / 60), sameDay % 60].map(part => String(part).padStart(2, "0")).join(":");
}

function parseTime(value: string) {
  const text = value.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0xe50));
  const digital = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (digital) return Number(digital[1]) * 60 + Number(digital[2]);
  const spoken = /^(หก|เจ็ด|แปด|เก้า|สิบเอ็ด|สิบ|[6-9]|1[01])\s*โมง(?:เช้า)?(?:\s*(ครึ่ง))?$/.exec(text);
  if (!spoken) return null;
  const words: Record<string, number> = { หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9, สิบ: 10, สิบเอ็ด: 11 };
  return (words[spoken[1]!] ?? Number(spoken[1])) * 60 + (spoken[2] ? 30 : 0);
}

const schedulingDays = /\s*(วันทำงาน|จันทร์\s*[-–ถึง]+\s*ศุกร์|เสาร์\s*[-–ถึง]+\s*อาทิตย์|ทุกวัน|weekdays|weekends|every day)$/;

function weekdaysFor(choice: string) {
  return [...(/วันทำงาน|จันทร์|^weekdays$/.test(choice) ? routineDays.weekdays :
    /เสาร์|^weekends$/.test(choice) ? routineDays.weekend : routineDays.all)];
}

function nextBangkokDate(now: Date) {
  // Move to Bangkok time, then advance one calendar day.
  return new Date(now.getTime() + (7 + 24) * 3_600_000).toISOString().slice(0, 10);
}

export function routineConflict(steps: RoutineStep[]) {
  return new Set(steps.map(({ deviceId, time }) => JSON.stringify([deviceId, time]))).size !== steps.length;
}

export function canControlDevice(device: AssistantDevice, demo: boolean) {
  return device.type === "SIMULATED_SMART_PLUG" || (!demo &&
    (device.type === "SMART_PLUG" || device.relayPilotEnabled === true));
}

export function interpretCommand(
  input: string,
  devices: AssistantDevice[],
  previous?: Clarification | RoutineDraft,
  now = new Date(),
  demo = true,
): AssistantIntent {
  const text = input.trim().toLowerCase()
    .replace(/\s*(?:ให้\s*)?(?:หน่อย|ที)(?:\s*(?:นะ|ครับ|ค่ะ|คะ))*[.!?？]*$/, "")
    .trim();
  const controllable = devices.filter(device => canControlDevice(device, demo));
  if (/^(?:(?:ตอนนี้|บ้าน)\s*)?(?:ใช้ไฟ(?:เท่า(?:ไร|ไหร่)|กี่วัตต์)|ดูโหลด(?:ตอนนี้)?)(?:[?？])?$|^(?:how much power(?: are we using)?|current load)(?:\?)?$/.test(text)) {
    return { kind: "load" };
  }

  const question = text.replace(/[?？]+$/, "").trim();
  const thaiCount = /^(?:ตอนนี้)?(?:ในบ้าน(?:นี้)?)?(?:มี)?อุปกรณ์(ออนไลน์)?(?:ทั้งหมด|อยู่)?(?:กี่(?:อัน|เครื่อง|ตัว|ชิ้น)|เท่า(?:ไร|ไหร่))(?:น่ะ|นะ|ครับ|คะ|ค่ะ)?$/.exec(compact(question));
  const englishCount = /^how many devices(?: (are online|do (?:i|we) have|are there))?$/.exec(question);
  if (thaiCount || englishCount) return { kind: "device-count", onlineOnly: Boolean(thaiCount?.[1] || englishCount?.[1] === "are online") };

  const tomorrow = text.startsWith("พรุ่งนี้") || text.endsWith("พรุ่งนี้");
  const wakeText = text.replace(/^พรุ่งนี้\s*|\s*พรุ่งนี้$/g, "").trim();
  const scheduled = /^(?:ตั้งเวลา\s*)?(เปิด|ปิด)\s*(.+?)\s*(?:ตอน|เวลา)\s*(.+)$/.exec(wakeText);
  if (scheduled) {
    const [, action, deviceName, request] = scheduled;
    const days = schedulingDays.exec(request!);
    if (tomorrow === Boolean(days)) return { kind: "bad-time" };
    const minutes = parseTime(days ? request!.slice(0, days.index).trim() : request!.trim());
    if (minutes === null) return { kind: "bad-time" };
    const matches = findDevices(controllable, deviceName!, false);
    if (matches.length !== 1) return { kind: "no-device" };
    const time = clock(minutes);
    return {
      kind: "routine", wakeTime: time, scheduledRelay: true,
      ...(tomorrow ? { date: nextBangkokDate(now), weekdays: [] } : { weekdays: weekdaysFor(days![1]!) }),
      steps: [{ deviceId: matches[0]!.id, time, relayState: action === "เปิด" }]
    };
  }

  const relay = /^(เปิด|ปิด|turn on\b|turn off\b)\s*(.+)$/.exec(text);
  if (relay) return selectDevice(findDevices(controllable, relay[2]!, false), relay[1] === "เปิด" || relay[1] === "turn on");

  const wake = /^(?:(?:ต้อง|อยาก)\s*)?ตื่น(?:นอน)?\s*(?:ตอน\s*)?(.+)$|^wake(?: up)?(?: at)?\s+(.+)$/.exec(wakeText);
  const move = /^(?:เลื่อน(?:เวลา)?(?:เป็น)?|move to|change to)\s*(.+)$/.exec(text);
  if (wake || move) {
    const request = (wake?.[1] ?? wake?.[2] ?? move?.[1] ?? "").trim();
    const days = schedulingDays.exec(request);
    const minutes = parseTime(days ? request.slice(0, days.index).trim() : request);
    if (minutes === null) return { kind: "bad-time" };
    if (move) {
      if (previous?.kind !== "routine") return { kind: "unsupported" };
      const offset = minutes - minutesOf(previous.wakeTime);
      return { ...previous, wakeTime: clock(minutes), steps: previous.steps.map(step => ({
        ...step, time: isClockTime(step.time) ? clock(minutesOf(step.time) + offset) : step.time,
      })) };
    }

    const light = controllable.find(device => lamp.test(device.name) && device.room && roomKind(device.room) === "bedroom") ??
      controllable.find(device => lamp.test(device.name));
    if (tomorrow) {
      if (!light) return { kind: "no-device" };
      if (days) return { kind: "bad-time" };
      const date = nextBangkokDate(now);
      const time = clock(minutes);
      return { kind: "routine", wakeTime: time, date, weekdays: [], steps: [{ deviceId: light.id, time, relayState: true }] };
    }
    const air = controllable.find(device => fan.test(device.name));
    const steps: RoutineStep[] = [];
    if (light) steps.push({ deviceId: light.id, time: clock(minutes - 10), relayState: true });
    if (air) steps.push({ deviceId: air.id, time: clock(minutes + 5), relayState: false });
    if (!steps.length) return { kind: "no-device" };

    return { kind: "routine", wakeTime: clock(minutes), weekdays: weekdaysFor(days?.[1] ?? ""), steps };
  }

  if (previous?.kind === "clarify") {
    return selectDevice(findDevices(controllable.filter(({ id }) => previous.deviceIds.includes(id)), text, true), previous.relayState);
  }
  return { kind: "unsupported" };
}

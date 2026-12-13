import { describe, expect, it } from "vitest";
import { resolveAssistantChoice, assistantFallback, interpretCommand, routineConflict, type AssistantDevice } from "./assistant-command";

const devices: AssistantDevice[] = [
  { id: "lamp", homeId: "home", name: "Floor lamp", room: { name: "Living room" }, type: "SIMULATED_SMART_PLUG", state: { connectionStatus: "ONLINE", powerW: 12 } },
  { id: "dining", homeId: "home", name: "Dining lamp", room: { name: "Dining room" }, type: "SIMULATED_SMART_PLUG", state: { connectionStatus: "ONLINE", powerW: 0 } },
  { id: "fan", homeId: "home", name: "Ceiling fan", room: { name: "Bedroom" }, type: "SIMULATED_SMART_PLUG", state: { connectionStatus: "ONLINE", powerW: 28 } },
  { id: "meter", homeId: "home", name: "Meter", room: null, type: "TELEMETRY_SMART_PLUG", state: { connectionStatus: "ONLINE", powerW: 30 } },
];

describe("assistant commands", () => {
  it("recognizes a load question without generating a command", () => {
    expect(interpretCommand("ตอนนี้ใช้ไฟเท่าไร", devices)).toEqual({ kind: "load" });
  });

  it("asks which lamp and resolves the response against the same devices", () => {
    const first = interpretCommand("ปิดไฟ", devices);
    expect(first).toEqual({ kind: "clarify", relayState: false, deviceIds: ["lamp", "dining"] });
    if (first.kind !== "clarify") throw new Error("Expected a clarification");
    expect(interpretCommand("ห้องนั่งเล่น", devices, first)).toEqual({ kind: "relay", deviceId: "lamp", relayState: false });
  });

  it("accepts an exact appliance name in English", () => {
    expect(interpretCommand("Turn on Floor lamp", devices)).toEqual({ kind: "relay", deviceId: "lamp", relayState: true });
  });

  it("accepts the English light and room example", () => {
    expect(interpretCommand("Turn on the light in the living room", devices)).toEqual({ kind: "relay", deviceId: "lamp", relayState: true });
  });

  it("keeps read-only and composite commands from becoming relay actions", () => {
    expect(interpretCommand("turn off Meter", devices)).toEqual({ kind: "no-device" });
    expect(interpretCommand("ปิดไฟห้องนั่งเล่นแล้วเปิดพัดลม", devices)).toEqual({ kind: "no-device" });
    expect(interpretCommand("อย่าปิดไฟห้องนั่งเล่น", devices)).toEqual({ kind: "unsupported" });
  });

  it("drafts weekday actions from a spoken Thai time", () => {
    expect(interpretCommand("ต้องตื่นแปดโมงครึ่งวันทำงาน", devices)).toEqual({
      kind: "routine", wakeTime: "08:30", weekdays: [1, 2, 3, 4, 5],
      steps: [{ deviceId: "lamp", time: "08:20", relayState: true }, { deviceId: "fan", time: "08:35", relayState: false }],
    });
  });

  it("moves a draft while preserving the selected days and edited devices", () => {
    const previous = interpretCommand("ตื่น ๘ โมง เสาร์–อาทิตย์", devices);
    if (previous.kind !== "routine") throw new Error("Expected a routine");
    const changed = { ...previous, steps: [{ deviceId: "dining", time: "07:45", relayState: true }] };
    expect(interpretCommand("เลื่อนเป็น 09:00", devices, changed)).toMatchObject({
      kind: "routine", wakeTime: "09:00", weekdays: [0, 6],
      steps: [{ deviceId: "dining", time: "08:45", relayState: true }],
    });
  });

  it("asks for a valid time and handles a home without controllable devices", () => {
    expect(interpretCommand("ต้องตื่น 99:00", devices)).toEqual({ kind: "bad-time" });
    expect(interpretCommand("ตื่น 08:00", [])).toEqual({ kind: "no-device" });
    expect(interpretCommand("ตื่น 08:00 ทุกวัน พรุ่งนี้", devices)).toEqual({ kind: "bad-time" });
  });

  it("detects duplicate device and time only", () => {
    const step = { deviceId: "fan", time: "08:05", relayState: false };
    expect(routineConflict([step, { ...step, relayState: true }])).toBe(true);
    expect(routineConflict([step, { ...step, time: "08:06" }])).toBe(false);
  });
});

it("offers matching room context to the fallback without sending meters or device IDs", () => {
  expect(assistantFallback("เปิดพัดลมในห้องนอน", { kind: "no-device" }, devices, true)?.[0])
    .toEqual({ name: "Ceiling fan", room: "ห้องนอน" });
  expect(assistantFallback("เปิดปลั๊ก", { kind: "no-device" }, devices, true))
    .not.toContainEqual({ name: "Meter" });
  expect(assistantFallback("ตอนนี้ใช้ไฟเท่าไร", { kind: "load" }, devices, true)).toBeNull();
});

it("accepts the Thai display name for a device entered in English", () => {
  expect(interpretCommand("เปิดพัดลมเพดานห้องนอน", devices))
    .toEqual({ kind: "relay", deviceId: "fan", relayState: true });
});

it("handles the same Thai lamp and room phrasing for opening and closing", () => {
  const bedroom = { ...devices[0]!, room: { name: "Bedroom" } };
  const lamps = [bedroom, devices[1]!];
  expect(interpretCommand("เปิดไฟให้หน่อย", lamps))
    .toEqual({ kind: "clarify", deviceIds: ["lamp", "dining"], relayState: true });
  expect(interpretCommand("เปิดไฟในห้องนอนให้หน่อย", lamps))
    .toEqual({ kind: "relay", deviceId: "lamp", relayState: true });
  expect(interpretCommand("ปิดไฟห้องนอนให้หน่อย", lamps))
    .toEqual({ kind: "relay", deviceId: "lamp", relayState: false });
  expect(interpretCommand("ปิดไฟห้องนอนและเปิดไฟห้องอาหารให้หน่อย", lamps))
    .toEqual({ kind: "no-device" });
});

it("offers unresolved lamp names to the AI fallback after local matching", () => {
  const request = "ปิดไฟหัวเตียงในห้องนอนให้หน่อย";
  const intent = interpretCommand(request, devices);
  expect(intent).toEqual({ kind: "no-device" });
  expect(assistantFallback(request, intent, devices, true)).not.toBeNull();
});

it("distinguishes questions about total and online devices without using AI", () => {
  for (const phrase of ["ตอนนี้มีอุปกรณ์กี่อันน่ะ", "ตอนนี้มีอุปกรณ์กี่อัน", "ในบ้านนี้มีอุปกรณ์ทั้งหมดกี่เครื่อง", "How many devices do I have?"]) {
    const intent = interpretCommand(phrase, devices);
    expect(intent).toEqual({ kind: "device-count", onlineOnly: false });
    expect(assistantFallback(phrase, intent, devices, true)).toBeNull();
  }
  for (const phrase of ["อุปกรณ์ออนไลน์กี่เครื่อง", "ตอนนี้มีอุปกรณ์ออนไลน์กี่เครื่องครับ", "How many devices are online?"]) {
    expect(interpretCommand(phrase, devices)).toEqual({ kind: "device-count", onlineOnly: true });
  }
});

it("asks AI to interpret relay and routine language while keeping direct home readings local", () => {
  expect(assistantFallback("ปิดไฟห้องนั่งเล่นให้หน่อย", { kind: "relay", deviceId: "lamp", relayState: false }, devices, true))
    .not.toBeNull();
  const routine = interpretCommand("พรุ่งนี้ตื่นแปดโมง", devices);
  expect(routine.kind).toBe("routine");
  expect(assistantFallback("พรุ่งนี้ตื่นแปดโมง", routine, devices, true)).not.toBeNull();
  expect(assistantFallback("เปิดไฟ", interpretCommand("เปิดไฟ", devices), devices, true)).not.toBeNull();
});

it("uses a recent device to resolve an AI interpretation without guessing among multiple lights", () => {
  const local = interpretCommand("ปิดไฟให้หน่อย", devices);
  if (local.kind !== "clarify") throw new Error("Expected multiple lights");
  const suggestion = { kind: "relay", deviceId: "lamp", relayState: false } as const;
  expect(resolveAssistantChoice(local, suggestion)).toBe(local);
  expect(resolveAssistantChoice(local, suggestion, "lamp")).toEqual(suggestion);
  expect(resolveAssistantChoice(local, { ...suggestion, relayState: true }, "lamp")).toBe(local);
  expect(resolveAssistantChoice(local, { ...suggestion, deviceId: "fan" }, "fan")).toBe(local);
});

it("drafts a schedule for a connected Smart Plug only when its relay is enabled", () => {
  const smartPlug = { ...devices[3]!, name: "Smart Plug ESP32" };
  const request = "ตั้งเวลาปิด Smart Plug ESP32 เวลา 22:30 ทุกวัน";
  expect(interpretCommand(request, [smartPlug], undefined, new Date(), false)).toEqual({ kind: "no-device" });
  expect(interpretCommand(request, [{ ...smartPlug, relayPilotEnabled: true }], undefined, new Date(), false))
    .toMatchObject({ kind: "routine", steps: [{ deviceId: "meter", time: "22:30", relayState: false }] });
});

import { describe, expect, it } from "vitest";
import { voiceDecision, voiceConfirmationWindow } from "./assistant-conversation";
import { demoRequest } from "./demo-api";
import { interpretCommand, type AssistantDevice } from "./assistant-command";

describe("hands-free confirmation", () => {
  const draft = { kind: "relay", deviceId: "lamp", relayState: true } as const;
  const armed = { draft, expiresAt: 1000 + voiceConfirmationWindow };
  it("only confirms the exact recently read-back draft with a standalone yes", () => {
    expect(voiceDecision("ใช่ครับ", draft, armed, 1001)).toBe("confirm");
    expect(voiceDecision("ไม่ใช่", draft, armed, 1001)).toBe("cancel");
    expect(voiceDecision("ใช่ แต่ปิดไฟ", draft, armed, 1001)).toBe("command");
    expect(voiceDecision("ใช่", { ...draft }, armed, 1001)).toBe("stale");
    expect(voiceDecision("ใช่", draft, armed, armed.expiresAt)).toBe("stale");
    expect(voiceDecision("ใช่", draft, undefined, 1001)).toBe("stale");
  });
});

describe("scheduled demo actions", () => {
  it("drafts a single named plug for a repeating schedule", () => {
    const devices = demoRequest("/v1/devices", {}) as AssistantDevice[];
    expect(interpretCommand("ตั้งเวลาปิดไฟห้องนั่งเล่นตอน 21:00 ทุกวัน", devices)).toMatchObject({
      kind: "routine", wakeTime: "21:00", weekdays: [0, 1, 2, 3, 4, 5, 6],
      steps: [{ deviceId: "demo-lamp", time: "21:00", relayState: false }]
    });
  });
  it("drafts only the lamp at wake time and saves a once-only schedule", () => {
    const devices = demoRequest("/v1/devices", {}) as AssistantDevice[];
    const now = new Date("2099-03-01T18:00:00Z");
    const draft = interpretCommand("พรุ่งนี้ต้องตื่นตอนแปดโมง", devices, undefined, now);
    expect(draft).toEqual({
      kind: "routine", wakeTime: "08:00", date: "2099-03-03", weekdays: [],
      steps: [{ deviceId: "demo-lamp", time: "08:00", relayState: true }]
    });
    const schedules = demoRequest("/v1/schedules/routine", {
      method: "POST",
      body: JSON.stringify({ ...draft, id: "tomorrow-voice-test", homeId: "demo-home", name: "Tomorrow" })
    });
    expect(schedules).toMatchObject([{ kind: "ONCE", executeAt: "2099-03-03T01:00:00.000Z", localTime: null }]);
  });
});

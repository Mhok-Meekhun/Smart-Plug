import { describe, expect, it } from "vitest";
import { demoRequest } from "./demo-api";

const create = (body: unknown) => demoRequest("/v1/schedules/routine", { method: "POST", body: JSON.stringify(body) });
const count = () => (demoRequest("/v1/schedules", {}) as unknown[]).length;
const valid = {
  id: "routine-test", homeId: "demo-home", name: "Wake at 08:00", weekdays: [1, 2, 3, 4, 5],
  steps: [{ deviceId: "demo-lamp", time: "07:50", relayState: true }, { deviceId: "demo-fan", time: "08:05", relayState: false }],
};

describe("demo routine saving", () => {
  it("changes nothing when a step could not be saved", () => {
    const before = count();
    expect(() => create({ ...valid, id: "invalid", steps: [valid.steps[0], { deviceId: "absent", time: "08:05", relayState: false }] })).toThrow();
    expect(count()).toBe(before);
  });

  it("rejects an overlap with an enabled table entry", () => {
    const before = count();
    expect(() => create({ ...valid, id: "overlap", steps: [
      { deviceId: "demo-tv", time: "22:30", relayState: true },
    ] })).toThrow("Routine schedule conflict");
    expect(count()).toBe(before);
  });

  it("saves both steps once, including when the request is retried", () => {
    const before = count();
    expect(create(valid)).toHaveLength(2);
    expect(create(valid)).toHaveLength(2);
    expect(count()).toBe(before + 2);
  });
});

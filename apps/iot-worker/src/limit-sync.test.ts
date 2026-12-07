import { describe, expect, it } from "vitest";
import { canSyncCurrentLimit } from "./limit-sync.js";

describe("current limit after startup", () => {
  it("does not resend an old limit or sync before the boot baseline is known", () => {
    expect(canSyncCurrentLimit("DISARMED", 5, undefined, undefined)).toBe(false);
    expect(canSyncCurrentLimit("DISARMED", 5, 1000, 5)).toBe(false);
    expect(canSyncCurrentLimit("DISARMED", 4, 1000, 5)).toBe(false);
  });
  it("sends a new revision after the startup baseline, and supports existing devices", () => {
    expect(canSyncCurrentLimit("DISARMED", 6, 1000, 5)).toBe(true);
    expect(canSyncCurrentLimit("READY", 6, undefined, undefined)).toBe(true);
  });
});

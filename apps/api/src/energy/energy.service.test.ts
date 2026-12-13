import { expect, it, vi } from "vitest";
import { EnergyService } from "./energy.service.js";
import type { PrismaService } from "../database/prisma.service.js";

it("excludes simulated devices from energy totals", async () => {
  const findMany = vi.fn().mockResolvedValue([
    { deviceId: "physical", bucketStart: new Date("2026-12-14T00:00:00Z"),
      energyKwh: { toNumber: () => 2 }, averagePowerW: { toNumber: () => 100 },
      peakPowerW: { toNumber: () => 150 }, sampleCount: 1 },
  ]);
  const service = new EnergyService({
    energyAggregate: { findMany },
    electricityTariff: { findFirst: vi.fn().mockResolvedValue({ flatRatePerKwh: { toNumber: () => 4 }, currency: "THB" }) },
  } as unknown as PrismaService);
  const result = await service.history("user", {
    homeId: "home", bucket: "DAY", from: "2026-12-14T00:00:00Z", to: "2026-12-15T00:00:00Z",
  });
  expect(findMany.mock.calls[0]?.[0].where.device).toMatchObject({
    type: { not: "SIMULATED_SMART_PLUG" },
    home: { members: { some: { userId: "user" } } },
  });
  expect(result).toMatchObject({ energyKwh: 2, estimatedCost: 8, currency: "THB" });
});

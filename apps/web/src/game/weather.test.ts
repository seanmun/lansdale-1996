import { it, expect } from "vitest";
import { TICK_RATE } from "@lansdale/shared";
import { weatherAt } from "./weather";

it("brings a squall through the room and calms down at night", () => {
  const peak = weatherAt(90*TICK_RATE,720);
  expect(peak.flakes).toBeCloseTo(1);
  expect(peak.haze).toBeGreaterThan(0.75);
  expect(weatherAt(180*TICK_RATE,720).haze).toBeCloseTo(0);
  expect(weatherAt(90*TICK_RATE,1380).wind).toBeLessThan(peak.wind);
  expect(Number.isFinite(weatherAt(NaN,0).wind)).toBe(true);
});

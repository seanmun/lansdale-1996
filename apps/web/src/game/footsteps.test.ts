import { expect, it } from "vitest";
import { chasePosition } from "./footsteps";

it("rotates a pursuer from behind to the right and then in front as the listener turns", () => {
  expect(chasePosition(0, 0, 4, 0).z).toBe(4);
  expect(chasePosition(0, 0, 4, -Math.PI / 2).x).toBeCloseTo(4);
  expect(chasePosition(0, 0, 4, Math.PI).z).toBeCloseTo(-4);
});

it("brings nearby chase steps above the player's run level and fades distant ones out", () => {
  const gain = (d: number) => chasePosition(0, 0, d, 0).gain;
  expect(gain(3)).toBeGreaterThan(0.42);
  expect(gain(3)).toBeGreaterThan(gain(8));
  expect(gain(8)).toBeGreaterThan(gain(16));
  expect(gain(26)).toBe(0);
});

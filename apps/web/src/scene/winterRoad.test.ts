import { expect, test } from "vitest";
import { curbBanks, roadSurface } from "./winterRoad";

const road = { minX: -3, maxX: 3, minZ: 0, maxZ: 120 };

test("track UVs meet at the section boundary", () => {
  const a = roadSurface({ road, rect: { ...road, maxZ: 96 }, openings: [] });
  const b = roadSurface({ road, rect: { ...road, minZ: 96 }, openings: [] });
  expect(a.attributes.uv!.getY(2)).toBe(b.attributes.uv!.getY(0));
  expect(a.attributes.uv!.getY(2)).toBe(3);
});

test("banks slope down at a crossing on either road axis", () => {
  const crossing = { minX: -8, maxX: 8, minZ: 20, maxZ: 26 };
  const swap = (r: typeof road) => ({ minX: r.minZ, maxX: r.maxZ, minZ: r.minX, maxZ: r.maxX });
  for (const rotate of [false, true]) {
    const rect = rotate ? swap(road) : road;
    const banks = curbBanks({ road: rect, rect, openings: [rotate ? swap(crossing) : crossing] });
    expect(banks).toHaveLength(2);
    for (const bank of banks) {
      const p = bank.attributes.position!;
      let peak = 0;
      for (let i = 0; i < p.count; i++) {
        const t = rotate ? p.getX(i) : p.getZ(i);
        if (t >= 20 && t <= 26) expect(p.getY(i)).toBe(0);
        peak = Math.max(peak, p.getY(i));
      }
      expect(peak).toBeGreaterThan(0.2);
      expect(bank.attributes.normal!.getY(2)).toBeGreaterThan(0);
    }
  }
});

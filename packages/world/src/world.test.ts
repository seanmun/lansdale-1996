import { describe, expect, it } from "vitest";
import { CAR, GameSim, PLOW, inRect, toCarLocal, validateManifest } from "@lansdale/shared";
import { worlds } from "./index";

describe.each(Object.values(worlds))("world $id", (world) => {
  it("passes manifest validation", () => {
    expect(validateManifest(world)).toEqual([]);
  });

  it("keeps the car route on the road", () => {
    for (const w of world.carRoute) {
      expect(world.roads.some((r) => inRect(r, w.x, w.z))).toBe(true);
    }
  });

  it("keeps the plows on the streets, moving and apart", () => {
    // Streets that run a little off the grid put the lane up to a hand's width past the kerb.
    const onStreet = (x: number, z: number) => world.roads.some((r) => x > r.minX - 1 && x < r.maxX + 1 && z > r.minZ - 1 && z < r.maxZ + 1);
    for (const w of world.plowRoute ?? []) expect(onStreet(w.x, w.z)).toBe(true);
    const sim = new GameSim(world);
    expect(sim.plows.length).toBe(world.plowRoute ? PLOW.count : 0);
    const all = [...sim.plows.map((state) => ({ state, spec: PLOW })), { state: sim.car, spec: CAR }];
    for (let i = 0; i < 30 * 60 * 10; i++) {
      sim.step();
      if (i % 10) continue;
      for (const p of sim.plows) expect(onStreet(p.x, p.z)).toBe(true);
      for (const a of all) {
        for (const b of all) {
          if (a === b) continue;
          const { lx, lz } = toCarLocal(a.state, b.state.x, b.state.z);
          expect(Math.abs(lx) < a.spec.halfWidth && Math.abs(lz) < a.spec.halfLength).toBe(false);
        }
      }
    }
    // Ten minutes at about 5.5 m/s, less a little waiting at crossings.
    for (const p of sim.plows) expect(p.odo).toBeGreaterThan(2500);
    if (sim.plows.length) expect(sim.car.odo).toBeGreaterThan(2500);
  });

  it("keeps every box inside the bounds", () => {
    for (const b of world.boxes) {
      expect(inRect(world.bounds, b.x - b.hx, b.z - b.hz)).toBe(true);
      expect(inRect(world.bounds, b.x + b.hx, b.z + b.hz)).toBe(true);
    }
  });
});

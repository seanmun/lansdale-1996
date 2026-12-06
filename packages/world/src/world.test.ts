import { describe, expect, it } from "vitest";
import { CAR, GameSim, PLOW, inRect, toCarLocal, validateManifest } from "@lansdale/shared";
import { TOM_HOUSE, lansdale, worlds } from "./index";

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

describe("Tom's house", () => {
  const parts = lansdale.boxes.filter((b) => b.address === TOM_HOUSE.address);

  it("stands at 301 E 6th St in place of the generated outline", () => {
    expect(parts.map((b) => b.id).sort()).toEqual(["b0219", "b0219-bay", "b0219-fence1", "b0219-fence2", "b0219-fence3", "b0219-garage", "b0219-patio", "b0219-porch", "b0219-rear", "b0219-wing"]);
    expect(lansdale.decor?.filter((b) => b.variant?.startsWith("tom-")).length).toBe(1);
  });

  it("has a porch and a patio low enough to step onto, clear of the walls", () => {
    const solid = parts.filter((b) => b.kind === "house");
    for (const id of ["b0219-porch", "b0219-patio"]) {
      const floor = parts.find((b) => b.id === id)!;
      expect(floor.hy * 2).toBeLessThanOrEqual(0.32);
      for (const w of solid) {
        const apart = Math.abs(floor.x - w.x) >= floor.hx + w.hx - 1e-6 || Math.abs(floor.z - w.z) >= floor.hz + w.hz - 1e-6;
        expect(apart).toBe(true);
      }
    }
  });
});

import type { PavedRect, WorldBox } from "@lansdale/shared";
import { houseFrame } from "./tomsHouse";

/**
 * The pool house at 560 E 4th St, built by hand from photographs: one long low storey under a green
 * metal roof, blue block below and cream above, with a tall gable across the middle over the way in.
 * The doors stand open, so the way to the pool is straight through the building.
 *
 * Measurements are in metres in the building's own frame, as for Tom's house: `u` runs along the
 * 4th St wall from the left as seen from the street, `v` runs back from that wall toward the pool.
 * The pieces here are what players bump into; apps/web/src/scene/PoolHouse.ts draws the building
 * from the same numbers.
 */
export const POOL_HOUSE = {
  /** The outline the map data gives it, and what it is called in the game. */
  outline: "b0560",
  name: "Fourth Street Pool",
  /** Where the walls stop and the roof starts, and the long roof's rise over run. */
  eave: 3.2,
  pitch: 0.2,
  /** The gable across the middle: how wide it is, and its rise over run. */
  gable: 8,
  gablePitch: 0.7,
  /** The way through under the gable: how wide, and how high the opening is. */
  hall: 4,
  hallTop: 2.5,
  /** The post between the two pairs of doors, at each end of the hall. */
  post: 0.16,
  /** Where the blue block stops and the cream begins, and where the band under the eaves starts. */
  blueTop: 1.5,
  bandFrom: 2.75,
} as const;

/**
 * Replaces the generated outline with the real building. `boxes` are solid; `look` is the one piece
 * the renderer draws the whole building from, and nothing collides with it; `walk` is the concrete
 * from the sidewalk through the hall to the pool deck.
 */
export function poolHouse(base: WorldBox): { boxes: WorldBox[]; look: WorldBox; walk: PavedRect } {
  const f = houseFrame({ minX: base.x - base.hx, maxX: base.x + base.hx, minZ: base.z - base.hz, maxZ: base.z + base.hz }, "w");
  const P = POOL_HOUSE;
  const mid = f.wide / 2;
  const h0 = mid - P.hall / 2;
  const h1 = mid + P.hall / 2;
  const ridge = P.eave + (f.deep / 2) * P.pitch;
  const part = (suffix: string, kind: WorldBox["kind"], u0: number, u1: number, v0: number, v1: number, y0: number, y1: number): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    return { id: `${base.id}${suffix}`, kind, x, y: (y0 + y1) / 2, z, hx: sx / 2, hy: (y1 - y0) / 2, hz: sz / 2, variant: "poolhouse-part", address: P.name, color: "#d9d2bd" };
  };
  const boxes = [
    // The left half keeps the outline's id: the map and the HUD name the building by it.
    part("", base.kind, 0, h0, 0, f.deep, 0, ridge),
    part("-right", base.kind, h1, f.wide, 0, f.deep, 0, ridge),
    // Over the hall. It starts above head height, so players walk under it.
    part("-over", base.kind, h0, h1, 0, f.deep, P.hallTop, ridge),
    part("-post-street", "prop", mid - P.post / 2, mid + P.post / 2, 0, P.post, 0, P.hallTop),
    part("-post-pool", "prop", mid - P.post / 2, mid + P.post / 2, f.deep - P.post, f.deep, 0, P.hallTop),
  ];
  const look: WorldBox = { ...base, id: `${base.id}-look`, variant: "poolhouse-w", address: P.name };
  const [x0, z0] = f.at(h0, -11.3);
  const [x1, z1] = f.at(h1, f.deep + 4);
  const walk: PavedRect = { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), color: "#c4c8cc" };
  return { boxes, look, walk };
}

import type { WorldBox } from "@lansdale/shared";
import { houseFrame } from "./tomsHouse";

/**
 * The two small buildings that went with the pool on E 4th St. The map data drew both as houses.
 * The snack stand stood inside the fence, its counter toward the water. The garage, behind the
 * diving well, is where the pool kept its equipment, behind a door that rolled up.
 *
 * Measurements are in metres in each building's own frame, as for Tom's house: `u` runs along the
 * wall that faces the pool, from the left as you look at it, and `v` runs back from that wall.
 * apps/web/src/scene/PoolGrounds.ts draws both from the same numbers.
 */
export const SNACK_STAND = {
  outline: "b0557",
  name: "Snack Stand",
  eave: 2.7,
  pitch: 0.24,
  /** The serving hatch and the shelf under it. */
  hatch: [4.6, 12.3],
  hatchY: [1.05, 2.05],
  shelf: 0.4,
  /** How far the roof comes out over the people in line. */
  awning: 1.5,
} as const;

export const POOL_GARAGE = {
  outline: "b0556",
  name: "Pool Garage",
  eave: 3,
  pitch: 0.22,
  /** The roll-up door, and the ordinary one beside it. */
  door: [1.6, 6.4],
  doorTop: 2.5,
  sideDoor: [8.6, 9.5],
} as const;

type Built = { boxes: WorldBox[]; look: WorldBox };

const rectOf = (b: WorldBox) => ({ minX: b.x - b.hx, maxX: b.x + b.hx, minZ: b.z - b.hz, maxZ: b.z + b.hz });

/** Replaces the generated house with the snack stand. `boxes` are solid; `look` is what it is drawn from. */
export function snackStand(base: WorldBox): Built {
  const f = houseFrame(rectOf(base), "s");
  const S = SNACK_STAND;
  const top = S.eave + (f.deep / 2) * S.pitch;
  const part = (suffix: string, u0: number, u1: number, v0: number, v1: number, height: number): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    return { id: `${base.id}${suffix}`, kind: suffix ? "prop" : "building", x, y: height / 2, z, hx: sx / 2, hy: height / 2, hz: sz / 2, variant: "poolgrounds-part", address: S.name, color: "#d9d2bd" };
  };
  return {
    boxes: [part("", 0, f.wide, 0, f.deep, top), part("-shelf", S.hatch[0], S.hatch[1], -S.shelf, 0, S.hatchY[0])],
    look: { ...base, id: `${base.id}-look`, variant: "snackstand-s", address: S.name },
  };
}

/** Replaces the generated house with the pool's garage. */
export function poolGarage(base: WorldBox): Built {
  const f = houseFrame(rectOf(base), "s");
  const G = POOL_GARAGE;
  const top = G.eave + (f.deep / 2) * G.pitch;
  const [x, z] = f.at(f.wide / 2, f.deep / 2);
  const [sx, sz] = f.size(f.wide, f.deep);
  return {
    boxes: [{ id: base.id, kind: "building", x, y: top / 2, z, hx: sx / 2, hy: top / 2, hz: sz / 2, variant: "poolgrounds-part", address: G.name, color: "#d9d2bd" }],
    look: { ...base, id: `${base.id}-look`, variant: "poolgarage-s", address: G.name },
  };
}

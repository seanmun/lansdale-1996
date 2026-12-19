import type { WorldBox } from "@lansdale/shared";
import { houseFrame } from "./tomsHouse";

/**
 * Giuliano's Deli, on the corner of E 5th St and N Chestnut St, built by hand from photographs: a
 * stucco house with its big gable end and the red sign toward 5th St, a pent roof across that wall,
 * a bay window by the Chestnut corner, and a low shop wing with a white-railed porch on the other end.
 *
 * Measurements are in metres in the building's own frame, as for Tom's house: `u` runs along the
 * 5th St wall from the left as seen from the street, `v` runs back from that wall. The pieces here
 * are what players bump into; apps/web/src/scene/Deli.ts draws the building from the same numbers.
 */
export const DELI = {
  /** The outline the map data gives it, and what it is called in the game. */
  outline: "429 N Chestnut St",
  name: "Giuliano's Deli",
  /** Where the shop wing ends and the house begins. */
  shopEnd: 10.6,
  /** The porch along the front of the wing: its depth, its deck, and the bay left open for the door. */
  porchDeep: 1.7,
  deck: 0.18,
  doorBay: [5.3, 7.9],
  shopTop: 2.7,
  /** The house: where the roof starts, and its rise over run. */
  eave: 3,
  pitch: 0.85,
  /** Along the house wall: the Coke machine, the planter, the sign and the bay window. */
  coke: [11.1, 12.1],
  cokeOut: 0.75,
  cokeTop: 1.85,
  planter: [12.5, 21.6],
  planterOut: 0.5,
  planterTop: 0.42,
  sign: [12.9, 16.3],
  signY: [1.45, 2.75],
  bay: [18.9, 20.9],
  bayOut: 0.5,
  bayY: [1.0, 2.35],
  railTop: 0.9,
} as const;

/**
 * Replaces the generated outline with the real building. `boxes` are solid; `look` is the one piece
 * the renderer draws the whole building from, and nothing collides with it.
 */
export function deli(base: WorldBox): { boxes: WorldBox[]; look: WorldBox } {
  // Its long wall is on 5th St, to the east, whatever the map data took for its front.
  const f = houseFrame({ minX: base.x - base.hx, maxX: base.x + base.hx, minZ: base.z - base.hz, maxZ: base.z + base.hz }, "e");
  const D = DELI;
  const part = (suffix: string, kind: WorldBox["kind"], u0: number, u1: number, v0: number, v1: number, height: number, extra: Partial<WorldBox> = {}): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    return { id: `${base.id}${suffix}`, kind, x, y: height / 2, z, hx: sx / 2, hy: height / 2, hz: sz / 2, variant: "deli-part", address: D.name, color: "#b9b2a0", ...extra };
  };
  const rail = 0.05;
  const railTop = D.deck + D.railTop;
  const peak = D.eave + ((f.wide - D.shopEnd) / 2) * D.pitch;
  const boxes = [
    // The house keeps the outline's id: the map and the HUD name the building by it.
    part("", "house", D.shopEnd, f.wide, 0, f.deep, peak - 1),
    part("-shop", "house", 0, D.shopEnd, D.porchDeep, f.deep, D.shopTop),
    part("-porch", "prop", 0, D.shopEnd, 0, D.porchDeep, D.deck, { variant: "stair", color: "#9a958b" }),
    // The porch rail, open at the door.
    part("-rail1", "fence", 0, D.doorBay[0], -rail, rail, railTop),
    part("-rail2", "fence", D.doorBay[1], D.shopEnd, -rail, rail, railTop),
    part("-rail3", "fence", -rail, rail, 0, D.porchDeep, railTop),
    part("-coke", "prop", D.coke[0], D.coke[1], -D.cokeOut, 0, D.cokeTop),
    part("-planter", "prop", D.planter[0], D.planter[1], -D.planterOut, 0, D.planterTop),
  ];
  // The low wall that holds up the corner lawn, along both sidewalks.
  const [cx, cz] = f.at(f.wide, 0);
  const lawn = 13.8;
  const wall = (id: string, minX: number, maxX: number, minZ: number, maxZ: number): WorldBox => ({
    id: `${base.id}-${id}`,
    kind: "prop",
    x: (minX + maxX) / 2,
    y: 0.225,
    z: (minZ + maxZ) / 2,
    hx: (maxX - minX) / 2,
    hy: 0.225,
    hz: (maxZ - minZ) / 2,
    color: "#8f8a80",
  });
  boxes.push(wall("wall-5th", cx + 0.85, cx + 1.1, cz - lawn, cz - 0.1), wall("wall-chestnut", cx - f.deep, cx + 1.1, cz - lawn - 0.25, cz - lawn));
  const look: WorldBox = { ...base, id: `${base.id}-look`, variant: "deli-e", address: D.name };
  return { boxes, look };
}

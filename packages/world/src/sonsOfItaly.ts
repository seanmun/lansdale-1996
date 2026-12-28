import type { WorldBox } from "@lansdale/shared";
import { houseFrame } from "./tomsHouse";

/**
 * The Sons of Italy hall on W 5th St at Kenilworth Ave, built by hand from a photograph of its
 * Kenilworth side: a long white stucco hall on a dark fieldstone base, taller at the 5th St end, and
 * at the far end a lower buff-brick block that stands a little proud of the hall, with the green
 * doors, the canopy and the L.S.F. sign where the two meet.
 *
 * Measurements are in metres in the building's own frame, as for Tom's house: `u` runs along the
 * Kenilworth wall of the hall from the left as seen from that street (the brick end) toward 5th St,
 * `v` runs back from that wall. The pieces here are what players bump into;
 * apps/web/src/scene/SonsOfItaly.ts draws the building from the same numbers.
 */
export const SONS = {
  /** The outline the map data gives it, and what it is called in the game. */
  outline: "229 W 5th St",
  name: "Sons of Italy",
  /** The brick block: how far along it runs, how far it stands out in front and behind, and its roof. */
  brickEnd: 12,
  brickOut: 2,
  brickBack: 5,
  brickTop: 5.2,
  /** The hall: the stone base, the roof, and the taller end on 5th St. */
  stone: 1.1,
  hallTop: 7.4,
  towerFrom: 27,
  towerTop: 8.2,
  /** The doors in the brick block, the canopy over them and the sign above that. */
  door: [9.3, 11.1],
  doorTop: 2.2,
  canopy: [7.6, 12.6],
  canopyY: 2.5,
  canopyOut: 1.3,
  sign: [9.6, 12.2],
  signY: [2.95, 3.8],
} as const;

/**
 * Replaces the generated outline with the real building. `boxes` are solid; `look` is the one piece
 * the renderer draws the whole building from, and nothing collides with it.
 */
export function sonsOfItaly(base: WorldBox): { boxes: WorldBox[]; look: WorldBox } {
  // Its long wall is on Kenilworth Ave, to the north, whatever the map data took for its front.
  const f = houseFrame({ minX: base.x - base.hx, maxX: base.x + base.hx, minZ: base.z - base.hz, maxZ: base.z + base.hz }, "n");
  const S = SONS;
  const part = (suffix: string, kind: WorldBox["kind"], u0: number, u1: number, v0: number, v1: number, height: number, extra: Partial<WorldBox> = {}): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    return { id: `${base.id}${suffix}`, kind, x, y: height / 2, z, hx: sx / 2, hy: height / 2, hz: sz / 2, variant: "sons-part", address: S.name, color: "#e9e6de", ...extra };
  };
  const boxes = [
    // The hall keeps the outline's id: the map and the HUD name the building by it.
    part("", "building", S.brickEnd, f.wide, 0, f.deep, S.hallTop),
    part("-brick", "building", 0, S.brickEnd, -S.brickOut, f.deep + S.brickBack, S.brickTop, { color: "#c9a45e" }),
    part("-step", "prop", S.door[0] - 0.5, S.door[1] + 0.5, -S.brickOut - 0.7, -S.brickOut, 0.15, { variant: "stair", color: "#9a958b" }),
  ];
  const look: WorldBox = { ...base, id: `${base.id}-look`, variant: "sons-n", address: S.name };
  return { boxes, look };
}

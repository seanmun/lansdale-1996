import type { Rect, WorldBox } from "@lansdale/shared";
import { houseFrame, type HouseFrame } from "./tomsHouse";

/**
 * 122 and 124 E 4th St, where Anthony, Kevin and Tommy live, built by hand from photographs: a red
 * brick twin under one big gable toward the street, a gable out to each side further back, and a
 * white porch under a hipped roof that runs across the front and back along both sides. 122 is the
 * right half as seen from the street, with the white railing; each half has its steps at its own
 * front corner and its door round the side.
 *
 * Measurements are in metres in the house's own frame, as for Tom's house: `u` runs along the
 * front from the left as seen from the street (124 first, then 122), `v` runs back from the front
 * wall. The pieces here are what players bump into; apps/web/src/scene/Twin.ts draws the house
 * from the same numbers.
 */
export const TWIN = {
  /** Left and right as seen from the street. */
  addresses: ["124 E 4th St", "122 E 4th St"],
  /** Taken off the 124 side of the map's outline, so the porch clears the yard next door. */
  trim: 0.4,
  /** How far back the brick goes; behind it is a low white wing, set in this far from each side. */
  brickDeep: 13.6,
  rearInset: 1.6,
  rearTop: 3,
  /** The walls' height, and the big roof's rise over run. */
  eave: 6.3,
  pitch: 0.8,
  /** The side gables: where they start and end along the side walls, and how far their ridge is below the big one. */
  cross: [5.4, 13],
  crossDrop: 0.5,
  /** The porch: how far it stands out in front and at the sides, how far back the sides run, and its deck. */
  porchFront: 2.2,
  porchSide: 1.7,
  porchBack: 7.2,
  deck: 0.75,
  /** The porch roof: its edge beyond the deck, and its height there and at the wall. */
  roofOver: 0.3,
  roofLow: 3.15,
  roofHigh: 3.95,
  railTop: 0.9,
  /** The steps at each front corner: their width, and how far in from the corner they start. */
  stepWide: 1.3,
  stepIn: 0.15,
  stepDeep: 0.35,
} as const;

/** The outline of the two halves together, and its frame. */
export function twinFrame(rect: Rect): HouseFrame {
  return houseFrame(rect, "e");
}

/** Where the steps are along the front, for each half. */
export function twinSteps(wide: number): [number, number][] {
  const T = TWIN;
  return [
    [-T.porchSide + T.stepIn, -T.porchSide + T.stepIn + T.stepWide],
    [wide + T.porchSide - T.stepIn - T.stepWide, wide + T.porchSide - T.stepIn],
  ];
}

/**
 * Replaces the two generated outlines with the real house. `boxes` are solid; `look` is the one
 * piece the renderer draws the whole house from, and nothing collides with it.
 */
export function twin(left: WorldBox, right: WorldBox): { boxes: WorldBox[]; look: WorldBox } {
  const T = TWIN;
  const rect: Rect = {
    minX: Math.min(left.x - left.hx, right.x - right.hx),
    maxX: Math.max(left.x + left.hx, right.x + right.hx),
    minZ: Math.min(left.z - left.hz, right.z - right.hz),
    maxZ: Math.max(left.z + left.hz, right.z + right.hz) - T.trim,
  };
  const f = twinFrame(rect);
  const U = f.wide;
  const part = (id: string, kind: WorldBox["kind"], u0: number, u1: number, v0: number, v1: number, height: number, extra: Partial<WorldBox> = {}): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    // Drawn as part of the whole house, not box by box.
    return { id, kind, x, y: height / 2, z, hx: sx / 2, hy: height / 2, hz: sz / 2, variant: "twin-part", color: "#a2553f", ...extra };
  };
  const floor = { variant: "stair", color: "#d5d2c9" };
  const rail = 0.05;
  const railTop = T.deck + T.railTop;
  const pf = T.porchFront;
  const ps = T.porchSide;
  const steps = twinSteps(U);
  const boxes = [
    // Each half keeps its outline's id and address: the map and the HUD name it by them.
    part(left.id, "house", 0, U / 2, 0, T.brickDeep, T.eave + 2, { address: T.addresses[0] }),
    part(right.id, "house", U / 2, U, 0, T.brickDeep, T.eave + 2, { address: T.addresses[1] }),
    part(`${right.id}-rear`, "house", T.rearInset, U - T.rearInset, T.brickDeep, f.deep, T.rearTop, { color: "#e6e3da" }),
    // The porch deck: across the front and back along both sides.
    part(`${left.id}-porch`, "prop", -ps, U + ps, -pf, 0, T.deck, floor),
    part(`${left.id}-porch-side`, "prop", -ps, 0, 0, T.porchBack, T.deck, floor),
    part(`${right.id}-porch-side`, "prop", U, U + ps, 0, T.porchBack, T.deck, floor),
    // 122's white railing along the front, and both side railings.
    part(`${right.id}-rail-front`, "fence", U / 2, steps[1]![0], -pf - rail, -pf + rail, railTop),
    part(`${right.id}-rail-side`, "fence", U + ps - rail, U + ps + rail, -pf, T.porchBack, railTop),
    part(`${left.id}-rail-side`, "fence", -ps - rail, -ps + rail, -pf, T.porchBack, railTop),
  ];
  // Two steps down to the lawn at each front corner.
  for (const [i, [u0, u1]] of steps.entries()) {
    const id = (i === 0 ? left : right).id;
    boxes.push(
      part(`${id}-step1`, "prop", u0, u1, -pf - T.stepDeep, -pf, (T.deck * 2) / 3, floor),
      part(`${id}-step2`, "prop", u0, u1, -pf - 2 * T.stepDeep, -pf - T.stepDeep, T.deck / 3, floor),
    );
  }
  // The trash can by the back wall, to hide in.
  const [canX, canZ] = f.at(U / 2 - 0.6, f.deep + 0.7);
  boxes.push({ id: `${left.id}-trashcan`, kind: "prop", variant: "trashcan", x: canX, y: 0.53, z: canZ, hx: 0.34, hy: 0.53, hz: 0.34 });
  const look: WorldBox = {
    id: `${right.id}-look`,
    kind: "house",
    x: (rect.minX + rect.maxX) / 2,
    y: T.eave / 2,
    z: (rect.minZ + rect.maxZ) / 2,
    hx: (rect.maxX - rect.minX) / 2,
    hy: T.eave / 2,
    hz: (rect.maxZ - rect.minZ) / 2,
    variant: "twin-e",
    address: T.addresses[1],
  };
  return { boxes, look };
}

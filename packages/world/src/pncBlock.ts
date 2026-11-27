import type { PavedRect, Rect, WorldBox, WorldManifest } from "@lansdale/shared";

/**
 * The bank block: S Broad St between W 3rd and W 4th, with the former PNC Bank
 * and its parking lot. A graybox traced from assets/reference/pnc-block-map.png.
 *
 * The reference has no dimensions, so the scale is an estimate (about 16 px per
 * meter, judged from the parked cars). Positions are approximate and building
 * details are placeholders until real measurements and photos are checked.
 *
 * +X is east, +Z is south. The origin is the middle of Broad St, level with the
 * bank's parking-lot wall.
 */

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({ minX, maxX, minZ, maxZ });

/** Box from its footprint, height and (optionally) the height of its underside. */
function box(
  id: string,
  kind: WorldBox["kind"],
  [minX, maxX, minZ, maxZ]: [number, number, number, number],
  height: number,
  extra: Partial<WorldBox> & { base?: number } = {},
): WorldBox {
  const { base = 0, ...rest } = extra;
  return {
    id,
    kind,
    x: (minX + maxX) / 2,
    y: base + height / 2,
    z: (minZ + maxZ) / 2,
    hx: (maxX - minX) / 2,
    hy: height / 2,
    hz: (maxZ - minZ) / 2,
    ...rest,
  };
}

const W = -44;
const E = 44;
const N = -38;
const S = 34;

const BRICK = "#7b3f33";
const STONE = "#6b6259";
const GLASS = "#a9c0cf";
const PICKET = "#e9e6df";

// Bank footprint. Its long south wall faces the parking lot.
const BANK = { minX: 7.5, maxX: 38.5, minZ: -11, maxZ: 0.5, height: 7.5 };

function bankDecor(): WorldBox[] {
  const out: WorldBox[] = [];
  const south = BANK.maxZ;
  const north = BANK.minZ;
  const pane = (id: string, x0: number, x1: number, y0: number, y1: number, z: number, color = GLASS) =>
    out.push(box(id, "prop", [x0, x1, z - 0.05, z + 0.05], y1 - y0, { base: y0, color }));

  // Tan centre panel with a louvred band above and a glass storefront below.
  out.push(box("bank-panel", "prop", [18.8, 28.2, south, south + 0.12], 5.6, { color: "#d9bd8a" }));
  out.push(box("bank-louvres", "prop", [18.8, 28.2, south, south + 0.12], 1.6, { base: 5.6, color: "#d8d8d2" }));
  pane("bank-storefront", 21.5, 25.5, 0, 2.3, south + 0.14, "#3b5560");

  // Entrance on the parking-lot side, under a small canopy.
  pane("bank-door", 11, 12.2, 0, 2.2, south, "#2b2f36");
  out.push(box("bank-canopy", "prop", [9.8, 13.3, south, south + 1.9], 0.35, { base: 2.6, color: "#5d4a3e" }));

  // Windows on the brick wings, two storeys.
  const wings: [number, number][] = [[14.5, 16.5], [30.5, 33], [34.5, 37]];
  for (const [i, [x0, x1]] of wings.entries()) {
    pane(`bank-win-s-lo-${i}`, x0, x1, 1.1, 2.7, south);
    pane(`bank-win-s-hi-${i}`, x0, x1, 4.5, 6.1, south);
  }
  pane("bank-win-s-hi-w", 9, 11, 4.5, 6.1, south);
  for (const [i, x] of [10, 15, 20.5, 26, 31, 36].entries()) {
    pane(`bank-win-n-lo-${i}`, x - 1, x + 1, 1.1, 2.7, north);
    pane(`bank-win-n-hi-${i}`, x - 1, x + 1, 4.5, 6.1, north);
  }
  return out;
}

const boxes: WorldBox[] = [
  box("bank", "building", [BANK.minX, BANK.maxX, BANK.minZ, BANK.maxZ], BANK.height, { color: BRICK }),
  box("bank-pilaster-w", "prop", [17.6, 18.8, BANK.maxZ, BANK.maxZ + 0.4], 8, { color: STONE }),
  box("bank-pilaster-e", "prop", [28.2, 29.4, BANK.maxZ, BANK.maxZ + 0.4], 8, { color: STONE }),
  box("bank-canopy-post-w", "prop", [10, 10.2, 2.1, 2.3], 2.6, { color: "#5d4a3e" }),
  box("bank-canopy-post-e", "prop", [12.9, 13.1, 2.1, 2.3], 2.6, { color: "#5d4a3e" }),

  // Street sign on W 3rd. Plain lettering only: the 1996 signage has not been confirmed.
  box("bank-sign-post", "prop", [33.8, 34.2, -11.75, -11.45], 2.2, { color: "#d9cfc0" }),
  box("bank-sign", "prop", [32.4, 35.6, -11.8, -11.4], 1.6, { base: 2.2, color: "#1f3f7a", label: "PNC BANK" }),

  // Parking lot edges
  box("lot-hedge", "prop", [6.6, 7.3, 3, 20], 0.8, { color: "#3d5a3a" }),
  box("lot-snow-pile-e", "prop", [36, 38.3, 16.5, 20.3], 1.2, { color: "#f4f8fc" }),
  box("lot-snow-pile-w", "prop", [8, 10.5, 18.6, 20.3], 0.9, { color: "#f4f8fc" }),

  // Corner house west of Broad, with a front porch facing its lawn
  box("house-corner", "house", [-24, -9.5, -10.5, -1], 6, { color: "#a9825a" }),
  box("house-corner-porch", "prop", [-23, -10.5, -1, 1], 0.5, { color: "#8b6f5a" }),
  box("garage-corner", "house", [-28.5, -22.5, 11, 20], 3, { color: "#8d8a9c" }),

  // Across the alley
  box("house-alley-n", "house", [-43.5, -36, -9.5, 0], 5, { color: "#9a5b45" }),
  box("house-alley-s", "house", [-43.5, -37, 10, 20], 4.5, { color: "#77806f" }),

  // North side of W 3rd
  box("house-3rd-w", "house", [-16, -9, -33, -26], 5, { color: "#d8d3c4" }),
  box("house-3rd-e", "house", [18.5, 25.5, -33, -26], 5, { color: "#b9a48c" }),

  // Picket fences around the corner lot
  box("fence-yard-n", "fence", [-28.5, -14, -11.5, -11.3], 0.9, { color: PICKET }),
  box("fence-yard-w", "fence", [-29.1, -28.9, -11.4, 9], 0.9, { color: PICKET }),
  box("fence-yard-s-w", "fence", [-22, -18, 19.6, 19.8], 0.9, { color: PICKET }),
  box("fence-yard-s-e", "fence", [-15.5, -8.5, 19.6, 19.8], 0.9, { color: PICKET }),

  box("pole-alley-n", "prop", [-29.75, -29.5, -6.1, -5.85], 8, { color: "#5a4a3c" }),
  box("pole-alley-s", "prop", [-29.75, -29.5, 13.9, 14.15], 8, { color: "#5a4a3c" }),
  box("mailbox-corner", "prop", [-6.75, -6.45, 9.85, 10.15], 1.1, { color: "#3a4a5c" }),

  ...(
    [
      [-26.5, -4],
      [-8.3, 5],
      [-8.3, 16.5],
      [9, -27],
      [31, -28],
      [-38.5, 4.5],
      [-27, -27],
    ] as const
  ).map(([x, z], i) => box(`tree-${i + 1}`, "tree", [x - 0.3, x + 0.3, z - 0.3, z + 0.3], 4, { variant: "bare" })),
];

/** Sidewalk segments along an east-west street, broken where Broad crosses. */
const alongStreet = (minZ: number, maxZ: number): Rect[] => [rect(W, -3.75, minZ, maxZ), rect(3.75, E, minZ, maxZ)];
/** Sidewalk segments along both sides of Broad between two z values. */
const alongBroad = (minZ: number, maxZ: number): Rect[] => [rect(-5.75, -3.75, minZ, maxZ), rect(3.75, 5.75, minZ, maxZ)];

const paved: PavedRect[] = [
  // The parking lot itself is left out: on a snow day it has not been plowed,
  // so players spawn standing on snow they can pack.
  { ...rect(14, 30, 20.5, 23), color: "#4b4f55" }, // lot exit onto W 4th
  { ...rect(-34, -30, -14, 23), color: "#8b8378" }, // gravel alley
];

// Parking stalls along the bank side and the W 4th side of the lot.
const lines: [number, number, number, number][] = [];
// Buried under the snow for now; set to true to paint the stalls again.
const PLOWED_LOT = false;
for (let x = 10.2; PLOWED_LOT && x <= 37; x += 2.7) {
  lines.push([x, 3, x, 8]);
  if (x < 13.5 || x > 30.5) lines.push([x, 15.5, x, 20.2]);
}

export const pncBlock: WorldManifest = {
  id: "pnc-block",
  name: "The bank",
  version: 1,
  bounds: rect(W, E, N, S),
  roads: [
    rect(-3.75, 3.75, N, S), // S Broad St
    rect(W, E, -20.5, -14), // W 3rd St
    rect(W, E, 23, 29), // W 4th St
  ],
  sidewalks: [
    ...alongStreet(-22.5, -20.5),
    ...alongStreet(-14, -12),
    ...alongStreet(21, 23),
    ...alongStreet(29, 31),
    ...alongBroad(N, -22.5),
    ...alongBroad(-12, 21),
    ...alongBroad(31, S),
    rect(7.5, 38.5, 0.5, 2.5), // walk along the bank's lot-side wall
    rect(-17.5, -16, 1, 21), // path from the porch to W 4th
  ],
  paved,
  lines,
  boxes,
  decor: bankDecor(),
  // In the parking lot, facing the bank.
  spawns: [
    { x: 14, z: 7, yaw: 0 },
    { x: 16.5, z: 7, yaw: 0 },
    { x: 19, z: 7, yaw: 0 },
    { x: 21.5, z: 7, yaw: 0 },
  ],
  // East on 3rd, south on Broad, west on 4th, U-turn, then back the other way round.
  carRoute: [
    { x: -41, z: -15.65 },
    { x: -5, z: -15.65 },
    { x: -1.6, z: -12.5 },
    { x: -1.6, z: 21.5 },
    { x: -5, z: 24.4 },
    { x: -41, z: 24.4 },
    { x: -43, z: 25.2 },
    { x: -43.4, z: 26 },
    { x: -43, z: 26.8 },
    { x: -41, z: 27.6 },
    { x: -1.5, z: 27.6 },
    { x: 1.6, z: 24.5 },
    { x: 1.6, z: -15 },
    { x: -1.5, z: -18.85 },
    { x: -41, z: -18.85 },
    { x: -43, z: -18.05 },
    { x: -43.4, z: -17.25 },
    { x: -43, z: -16.45 },
  ],
};

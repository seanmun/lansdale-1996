import type { HockeyGround, PavedRect, Rect, WorldBox, WorldManifest } from "@lansdale/shared";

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

/** A mound of plowed snow. The terrain mesh supports players on the slopes. */
const pile = (id: string, footprint: [number, number, number, number], height: number): WorldBox =>
  box(id, "prop", footprint, height, { variant: "snowpile" });

const LAMP_HEIGHT = 6.5;
/** A street lamp. The variant says which way the arm points ("lamp-post" has none). */
const lamp = (id: string, x: number, z: number, variant: string): WorldBox =>
  box(id, "prop", [x - 0.11, x + 0.11, z - 0.11, z + 0.11], LAMP_HEIGHT, { variant });

/** A street hockey goal, 6 ft wide, at one end of the lot. The variant says which way its mouth faces: east or west. */
const net = (id: string, x: number, z: number, variant: "hockey-net-e" | "hockey-net-w"): WorldBox =>
  box(id, "prop", [x - 0.35, x + 0.35, z - 0.92, z + 0.92], 1.22, { variant });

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
  // Low shrubs along the lot-side wall, snow on top.
  for (const [i, [x0, x1]] of ([[13.8, 17.4], [29.6, 38.2]] as const).entries()) {
    out.push(box(`bank-shrub-${i}`, "prop", [x0, x1, south + 0.05, south + 0.75], 0.55, { color: "#3d5a3a" }));
    out.push(box(`bank-shrub-snow-${i}`, "prop", [x0, x1, south + 0.05, south + 0.75], 0.12, { base: 0.55, color: "#f7fafd" }));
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
  // The plow cleared the whole lot, as wide as the bank, and shoved the snow off both ends of it,
  // over the hedge on the street side.
  pile("lot-pile-w-1", [5.6, 7.4, 3.2, 6.2], 1.2),
  pile("lot-pile-w-2", [5.8, 7.4, 9.6, 12.4], 1.7),
  pile("lot-pile-w-3", [5.5, 7.4, 15.8, 19.4], 1.3),
  pile("lot-pile-e-1", [38.6, 40.5, 3.4, 7], 1.5),
  pile("lot-pile-e-2", [38.6, 40.2, 10, 12.6], 1),
  pile("lot-pile-e-3", [38.6, 40.8, 15, 19.6], 2.1),
  pile("lot-pile-ne", [40.6, 42.9, 0.5, 3.2], 2.3),
  pile("lot-pile-sw", [7.6, 10.5, 23.6, 25.4], 1),
  // More of it, so each side of the lot is one long bank of snow: the boards of the hockey rink.
  // The way in is past the bank's door, or over the top.
  pile("lot-pile-w-4", [5.7, 7.4, 6.3, 9.5], 1.4),
  pile("lot-pile-w-5", [5.6, 7.4, 12.5, 15.7], 1.1),
  pile("lot-pile-w-6", [5.8, 7.4, 19.5, 20.5], 0.9),
  pile("lot-pile-e-4", [38.6, 40.3, 7.1, 9.9], 1.3),
  pile("lot-pile-e-5", [38.6, 40.6, 12.7, 14.9], 1.6),
  pile("lot-pile-e-6", [38.6, 40.2, 0.9, 3.3], 1.2),
  pile("lot-pile-e-7", [38.6, 40.1, 19.7, 20.5], 0.9),
  pile("lot-pile-w-7", [5.7, 7.4, 20.6, 23.5], 1.2),
  pile("lot-pile-e-8", [38.6, 40.4, 20.6, 23.5], 1.3),
  // And along the side away from the bank, so the ball stays out of the road.
  pile("lot-pile-s-1", [13.7, 17.9, 23.6, 25.3], 1.2),
  pile("lot-pile-s-2", [18, 22.4, 23.6, 25.6], 1.6),
  pile("lot-pile-s-3", [22.5, 26.1, 23.6, 25.2], 1.1),
  pile("lot-pile-s-4", [26.2, 30.3, 23.6, 25.5], 1.5),
  pile("lot-pile-s-5", [30.4, 32.5, 23.6, 25.1], 1.0),
  pile("lot-pile-s-6", [10.6, 13.6, 23.6, 25.2], 1.3),
  pile("lot-pile-s-7", [32.6, 35.6, 23.6, 25.4], 1.4),
  pile("lot-pile-s-8", [35.7, 38.5, 23.6, 25.1], 1.1),

  // A row of small pines down the side of the lot nearest Fairview Ave, behind the snow: close
  // enough together to make a tall hedge.
  ...[3.4, 3.8, 3.2, 3.6, 3.9, 3.3, 3.7, 3.4, 3.6].map((height, i) =>
    box(`lot-tree-${i + 1}`, "tree", [42.7 - 0.25, 42.7 + 0.25, 4.6 + i * 2.4 - 0.25, 4.6 + i * 2.4 + 0.25], height, { variant: "pine" }),
  ),

  // Street hockey: a net at each end of the plowed lot, with the two lamps on the centre island to play round.
  net("hockey-net-w", 10.6, 11.5, "hockey-net-e"),
  net("hockey-net-e", 35.4, 11.5, "hockey-net-w"),

  // Street lamps: two on the centre island of the lot and one at each side,
  // the rest along the sidewalks with the arm over the road.
  lamp("lamp-lot-mid-n", 23.05, 7.2, "lamp-post"),
  lamp("lamp-lot-mid-s", 23.05, 15.1, "lamp-post"),
  lamp("lamp-lot-w", 8.2, 11.5, "lamp-post"),
  lamp("lamp-lot-e", 37.9, 11.5, "lamp-post"),
  lamp("lamp-broad-e-1", 4.4, -30, "lamp-w"),
  lamp("lamp-broad-e-2", 4.4, -5, "lamp-w"),
  lamp("lamp-broad-e-3", 4.4, 12, "lamp-w"),
  lamp("lamp-broad-e-4", 4.4, 32, "lamp-w"),
  lamp("lamp-broad-w-1", -4.4, -26, "lamp-e"),
  lamp("lamp-broad-w-2", -4.4, 3, "lamp-e"),
  lamp("lamp-broad-w-3", -4.4, 20, "lamp-e"),
  lamp("lamp-3rd-s-1", -30, -12.6, "lamp-n"),
  lamp("lamp-3rd-s-2", 22, -12.6, "lamp-n"),
  lamp("lamp-3rd-n-1", -18, -21.9, "lamp-s"),
  lamp("lamp-3rd-n-2", 36, -21.9, "lamp-s"),
  lamp("lamp-4th-n-1", -22, 21.6, "lamp-s"),
  lamp("lamp-4th-n-2", 34, 21.6, "lamp-s"),
  lamp("lamp-4th-s-1", -12, 30.4, "lamp-n"),
  lamp("lamp-4th-s-2", 22, 30.4, "lamp-n"),

  // Corner house west of Broad, with a front porch facing its lawn
  box("house-corner", "house", [-24, -9.5, -10.5, -1], 6, { color: "#a9825a" }),
  box("house-corner-porch", "prop", [-23, -10.5, -1, 1], 0.5, { color: "#8b6f5a", variant: "porch-s" }),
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

const ASPHALT = "#4b4f55";
// Layout from the reference map: three columns of stalls (west edge, centre
// island, east edge) with a driving aisle either side of the centre and the
// exit in the middle of the W 4th side. The lot is as wide as the bank.
const PLOWED = rect(BANK.minX, BANK.maxX, 2.5, 23.5);
const paved: PavedRect[] = [
  { ...PLOWED, color: ASPHALT }, // both aisles and the centre stalls
  { ...rect(14, 30, 20.5, 23), color: ASPHALT }, // lot exit onto W 4th
  { ...rect(-34, -30, -14, 23), color: "#8b8378" }, // gravel alley
];

// Stall lines of the centre column and of the column at each end.
const lines: [number, number, number, number][] = [];
for (let z = 3.2; z < 19; z += 2.65) lines.push([19.9, z, 26.2, z], [BANK.minX, z, 12.4, z], [33.6, z, BANK.maxX, z]);

const netRect = (id: string): Rect => {
  const b = boxes.find((o) => o.id === id)!;
  return rect(b.x - b.hx, b.x + b.hx, b.z - b.hz, b.z + b.hz);
};
// The centre man first, then a winger either side, and so on outwards; two rows deep.
const lineUp = (front: number, back: number, yaw: number) =>
  [front, back].flatMap((x) => [0, -2.2, 2.2, -4.4, 4.4].map((dz) => ({ x, z: 11.5 + dz, yaw })));

/**
 * Street hockey in the bank's lot. The snow heaps round three sides are the boards, and the bank's wall is
 * the backstop on the fourth. Red defends the west net.
 */
export const bankRink: HockeyGround = {
  name: "the bank parking lot",
  label: "Bank lot",
  rink: { ...PLOWED, minZ: BANK.maxZ },
  centre: { x: 23.1, z: 11.5 },
  goals: [
    { net: netRect("hockey-net-w"), open: "maxX" },
    { net: netRect("hockey-net-e"), open: "minX" },
  ],
  starts: [lineUp(19.6, 17.6, -Math.PI / 2), lineUp(26.6, 28.6, Math.PI / 2)],
};

export const pncBlock: WorldManifest = {
  id: "pnc-block",
  name: "The bank",
  version: 3,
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
  // The first four on the deep snow just past the heaps on the lot's far side, where there is snow to pack.
  hockey: [bankRink],
  spawns: [
    { x: 17.3, z: 27.8, yaw: -Math.PI / 2 },
    { x: 16, z: 28.9, yaw: -Math.PI / 2 },
    { x: 17.3, z: 30.4, yaw: -Math.PI / 2 },
    { x: 16, z: 31.5, yaw: -Math.PI / 2 },
    // The rest of a full room stands a little ahead of them, on the plowed aisle.
    { x: 17.6, z: 7, yaw: -Math.PI / 2 },
    { x: 17.6, z: 8.6, yaw: -Math.PI / 2 },
    { x: 17.6, z: 10.2, yaw: -Math.PI / 2 },
    { x: 17.6, z: 11.8, yaw: -Math.PI / 2 },
    { x: 17.6, z: 13.4, yaw: -Math.PI / 2 },
    { x: 17.6, z: 15, yaw: -Math.PI / 2 },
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

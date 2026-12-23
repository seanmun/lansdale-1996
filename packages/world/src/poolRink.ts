import { hill } from "@lansdale/shared";
import type { HockeyGround, Rect, WorldBox } from "@lansdale/shared";

/**
 * Street hockey on the basketball court beside the pool on E 4th St. The pool's chain-link fence is the
 * backstop behind the west net; the snow shovelled off the court is banked up round the other three sides.
 */
const COURT: Rect = { minX: -7.1, maxX: 20.4, minZ: 701.5, maxZ: 717.5 };
/** The court side of the pool fence. */
const FENCE = -8.6;
const MID = { x: (COURT.minX + COURT.maxX) / 2, z: (COURT.minZ + COURT.maxZ) / 2 };

const box = (id: string, r: Rect, height: number, variant: string): WorldBox => ({
  id,
  kind: "prop",
  variant,
  x: (r.minX + r.maxX) / 2,
  y: height / 2,
  z: (r.minZ + r.maxZ) / 2,
  hx: (r.maxX - r.minX) / 2,
  hy: height / 2,
  hz: (r.maxZ - r.minZ) / 2,
});

/** A row of snow heaps from `from` to `to`, each a different size so it does not look like a wall. */
function bank(id: string, from: number, to: number, place: (a: number, b: number, depth: number) => Rect): WorldBox[] {
  const out: WorldBox[] = [];
  const lengths = [4.3, 3.6, 5.1, 3.9, 4.6];
  const heights = [1.3, 1.7, 1.1, 1.5, 1.2];
  for (let a = from, i = 0; a < to - 0.05; i++) {
    const b = Math.min(to, a + lengths[i % lengths.length]!);
    out.push(box(`${id}-${i + 1}`, place(a, b, 1.7 + (i % 3) * 0.25), heights[i % heights.length]!, "snowpile"));
    a = b;
  }
  return out;
}

const net = (id: string, x: number, variant: string): WorldBox => box(id, { minX: x - 0.35, maxX: x + 0.35, minZ: MID.z - 0.92, maxZ: MID.z + 0.92 }, 1.22, variant);
const nets = [net("pool-net-w", MID.x - 10.2, "hockey-net-e"), net("pool-net-e", MID.x + 10.2, "hockey-net-w")] as const;
const rectOf = (b: WorldBox): Rect => ({ minX: b.x - b.hx, maxX: b.x + b.hx, minZ: b.z - b.hz, maxZ: b.z + b.hz });

// The plow stacks most of the lot at its far end. Leave the Fourth Street
// driveway, gaps between pushes and the walk beside the pool fence open.
export const poolLotBanks = [
  box(hill.id, hill, hill.height, "snowpile"),
  box("fort-front",{minX:-117.6,maxX:-114.4,minZ:680,maxZ:680.52},0.94,"snow-fort"),
  ...[-117.35,-114.65].map((x,i) => box("fort-wing-"+i,
    {minX:x-0.25,maxX:x+0.25,minZ:680.52,maxZ:682.14},0.62,"snow-fort")),
  ...bank("pool-lot-n", -110, -89, (a,b,d) => ({ minX:a, maxX:b, minZ:637.1, maxZ:637.1+d })),
  ...bank("pool-lot-n2", -80, -73, (a,b,d) => ({ minX:a, maxX:b, minZ:637.2, maxZ:637.2+d })),
  box("pool-lot-e-crest", {minX:-70.6,maxX:-55.4,minZ:641.3,maxZ:660.7}, 3.65, "snowpile"),
  box("pool-lot-e-north", {minX:-66.2,maxX:-55.6,minZ:638.4,maxZ:649.2}, 2.28, "snowpile"),
  box("pool-lot-e-south", {minX:-68.7,maxX:-56.5,minZ:655.3,maxZ:663.8}, 1.86, "snowpile"),
  box("pool-lot-e-toe", {minX:-72.2,maxX:-64.4,minZ:645.9,maxZ:652.6}, 1.35, "snowpile"),
  ...bank("pool-lot-s", -98, -88, (a,b,d) => ({ minX:a, maxX:b, minZ:665.6-d, maxZ:665.6 })),
  ...bank("pool-lot-w", 640, 653, (a,b,d) => ({ minX:-113.8, maxX:-113.8+d, minZ:a, maxZ:b })),
];

export const poolRinkBoxes: WorldBox[] = [
  ...nets,
  ...bank("court-pile-n", FENCE + 0.2, COURT.maxX + 0.1, (a, b, d) => ({ minX: a, maxX: b, minZ: COURT.minZ - 0.1 - d, maxZ: COURT.minZ - 0.1 })),
  ...bank("court-pile-s", FENCE + 0.2, COURT.maxX + 0.1, (a, b, d) => ({ minX: a, maxX: b, minZ: COURT.maxZ + 0.1, maxZ: COURT.maxZ + 0.1 + d })),
  ...bank("court-pile-e", COURT.minZ - 1.6, COURT.maxZ + 1.6, (a, b, d) => ({ minX: COURT.maxX + 0.1, maxX: COURT.maxX + 0.1 + d, minZ: a, maxZ: b })),
];

const lineUp = (front: number, back: number, yaw: number) => [front, back].flatMap((x) => [0, -2.2, 2.2, -4.4, 4.4].map((dz) => ({ x, z: MID.z + dz, yaw })));

/** Red defends the net at the pool end. */
export const poolRink: HockeyGround = {
  name: "the basketball court by the pool",
  label: "Pool court",
  rink: { ...COURT, minX: FENCE },
  centre: MID,
  goals: [
    { net: rectOf(nets[0]), open: "maxX" },
    { net: rectOf(nets[1]), open: "minX" },
  ],
  starts: [lineUp(MID.x - 3.5, MID.x - 5.5, -Math.PI / 2), lineUp(MID.x + 3.5, MID.x + 5.5, Math.PI / 2)],
};

import { boxesIn, inRect, type Rect, type WorldBox, type WorldManifest } from "@lansdale/shared";

/**
 * Places to hide in people's back yards: trash cans by the back wall, big bushes and evergreens
 * further out. The yards are real; what stands in them is made up, but always the same: each
 * house's comes from its id.
 */

/** Room to walk round a thing, so that it never blocks a gate or a gap between two fences. */
const CLEAR = { trashcan: 0.15, hidebush: 0.95, pine: 1.1 } as const;
type Kind = keyof typeof CLEAR;

/** Which way is out of the back door, for a house whose front faces a side. */
const BACK: Record<string, [number, number]> = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] };

/** Repeatable 0..1 values from a box id. Whole-number arithmetic, so every computer agrees. */
function seeded(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Rounded to the centimetre. */
const cm = (v: number) => Math.round(v * 100) / 100;

function make(id: string, kind: Kind, x: number, z: number, size: number): WorldBox {
  const [half, height] = kind === "trashcan" ? [0.34, 1.05] : kind === "hidebush" ? [0.95 + size * 0.25, 1.5 + size * 0.35] : [0.3, 5 + size * 2];
  return { id, kind: kind === "pine" ? "tree" : "prop", variant: kind, x: cm(x), y: cm(height / 2), z: cm(z), hx: cm(half), hy: cm(height / 2), hz: cm(half) };
}

/** Hiding places for every back yard with room for them. `keep` is ground to leave empty. */
export function hideouts(world: WorldManifest, keep: readonly Rect[]): WorldBox[] {
  const ground = [...world.roads, ...world.sidewalks, ...(world.paved ?? [])];
  const placed: WorldBox[] = [];
  const free = (b: WorldBox, room: number): boolean => {
    const r = { minX: b.x - b.hx - room, maxX: b.x + b.hx + room, minZ: b.z - b.hz - room, maxZ: b.z + b.hz + room };
    if (!inRect(world.bounds, r.minX, r.minZ) || !inRect(world.bounds, r.maxX, r.maxZ)) return false;
    const meets = (o: Rect) => r.minX < o.maxX && r.maxX > o.minX && r.minZ < o.maxZ && r.maxZ > o.minZ;
    const solid = (o: WorldBox) => meets({ minX: o.x - o.hx, maxX: o.x + o.hx, minZ: o.z - o.hz, maxZ: o.z + o.hz });
    return !keep.some(meets) && !boxesIn(world, r.minX, r.maxX, r.minZ, r.maxZ).some(solid) && !placed.some(solid) && !ground.some(meets);
  };
  for (const house of world.boxes) {
    const front = house.kind === "house" ? /^(?:porched|porchedup|rowup|front)-([nsew])$/.exec(house.variant ?? "")?.[1] : undefined;
    if (!front) continue;
    const [bx, bz] = BACK[front]!;
    const rnd = seeded(house.id);
    const deep = bx ? house.hx : house.hz;
    const half = bx ? house.hz : house.hx;
    /** A few tries at a spot between `near` and `far` meters from the back wall. */
    const put = (kind: Kind, chance: number, near: number, far: number, tries: number) => {
      if (rnd() >= chance) return;
      for (let i = 0; i < tries; i++) {
        const out = deep + near + rnd() * (far - near);
        const along = (rnd() * 2 - 1) * Math.max(0, half - 0.6);
        const box = make(`${house.id}-${kind}`, kind, house.x + bx * out + (bx ? 0 : along), house.z + bz * out + (bx ? along : 0), rnd());
        if (!free(box, CLEAR[kind])) continue;
        placed.push(box);
        return;
      }
    };
    put("trashcan", 0.5, 0.55, 0.75, 4);
    put("hidebush", 0.45, 3, 11, 6);
    put("pine", 0.25, 4, 12, 6);
  }
  return placed;
}

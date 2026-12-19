import { boxesIn, inRect, isOnSnow, type Rect, type WorldBox, type WorldManifest } from "@lansdale/shared";

/**
 * Christmas 1996: which homes put lights up, what kind, and what stands on the lawn. Nobody
 * recorded it, so it is made up, but always the same: each home's comes from its id. The
 * renderer strings the lights from `christmasTrim`; the lawn figures are solid, and are placed here.
 */

/** White was the usual thing. Some homes had strings of red, green and white. */
export type Strand = "white" | "multi";

export interface Trim {
  strand: Strand;
  /** Along the eaves, or the top of a row home's front wall. */
  roof: boolean;
  /** Up the hips of a pitched roof to its peak. */
  hips: boolean;
  /** Along the edge of the porch roof, and along its rail. */
  porch: boolean;
  rail: boolean;
  /** Round the front windows. */
  windows: boolean;
  figure: "deer" | "santa" | null;
}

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

/** About half the town decorated. */
const LIT = 0.48;

/** What the home with this house id put up, or null if it stayed dark. */
export function christmasTrim(houseId: string): Trim | null {
  const rnd = seeded(`${houseId}/xmas`);
  if (rnd() >= LIT) return null;
  const strand: Strand = rnd() < 0.68 ? "white" : "multi";
  const roof = rnd() < 0.6;
  const porch = rnd() < 0.75;
  const trim: Trim = {
    strand,
    roof,
    hips: roof && rnd() < 0.35,
    // Everyone who decorated strung something along the front.
    porch: porch || !roof,
    rail: rnd() < 0.3,
    windows: rnd() < 0.3,
    figure: null,
  };
  const lawn = rnd();
  trim.figure = lawn < 0.11 ? "deer" : lawn < 0.17 ? "santa" : null;
  return trim;
}

const OUT: Record<string, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** Footprint (along the street, and across) and height of each figure. */
const SIZE = { deer: [1.1, 0.4, 1.3], santa: [0.5, 0.5, 1.15] } as const;

const cm = (v: number) => Math.round(v * 100) / 100;

/**
 * Light-up reindeer and plastic Santas on the front lawns of the homes that had them. Each stands
 * on open snow (or on top of a banked yard) with room to walk round it. `keep` is ground to leave empty.
 */
export function lawnFigures(world: WorldManifest, keep: readonly Rect[]): WorldBox[] {
  const placed: WorldBox[] = [];
  const porches = new Map<string, WorldBox>();
  for (const b of world.boxes) if (b.variant?.startsWith("porch-")) porches.set(b.id, b);
  const clear = [...keep, ...(world.hockey ?? []).map((h) => h.rink)];
  const posts = [...world.spawns, ...(world.hunt?.starts ?? [])];

  for (const house of world.boxes) {
    const face = house.kind === "house" ? /^(?:porched|porchedup|rowup|front)-([nsew])$/.exec(house.variant ?? "")?.[1] : undefined;
    if (!face) continue;
    const kind = christmasTrim(house.id)?.figure;
    if (!kind) continue;
    const [ox, oz] = OUT[face]!;
    const porch = porches.get(`${house.id}-porch`);
    const half = ox ? house.hz : house.hx;
    // The front of the porch, or of the house itself.
    const front = (ox ? house.hx : house.hz) + (porch ? (ox ? porch.hx : porch.hz) * 2 : 0);
    const [long, wide, tall] = SIZE[kind];
    const hx = (ox ? wide : long) / 2;
    const hz = (ox ? long : wide) / 2;
    const rnd = seeded(`${house.id}/lawn`);
    const side = rnd() < 0.5 ? 1 : -1;

    const tryAt = (out: number, along: number): WorldBox | null => {
      const x = cm(house.x + ox * (front + out) + (ox ? 0 : along));
      const z = cm(house.z + oz * (front + out) + (ox ? along : 0));
      const room = 0.3;
      const r = { minX: x - hx - room, maxX: x + hx + room, minZ: z - hz - room, maxZ: z + hz + room };
      const meets = (o: Rect) => r.minX < o.maxX && r.maxX > o.minX && r.minZ < o.maxZ && r.maxZ > o.minZ;
      if (clear.some(meets) || posts.some((p) => Math.hypot(p.x - x, p.z - z) < 2.5)) return null;
      const near = [...boxesIn(world, r.minX, r.maxX, r.minZ, r.maxZ), ...placed].filter((o) => meets({ minX: o.x - o.hx, maxX: o.x + o.hx, minZ: o.z - o.hz, maxZ: o.z + o.hz }));
      // On a banked yard it stands on the bank, which has to lie under all of it; nothing else may be in the way.
      const banks = near.filter((o) => o.variant === "yard");
      let base = 0;
      if (banks.length) {
        const bank = banks.reduce((a, b) => (b.y + b.hy > a.y + a.hy ? b : a));
        if (r.minX < bank.x - bank.hx || r.maxX > bank.x + bank.hx || r.minZ < bank.z - bank.hz || r.maxZ > bank.z + bank.hz) return null;
        base = bank.y + bank.hy;
      } else {
        for (const [cx, cz] of [[x, z], [r.minX, r.minZ], [r.minX, r.maxZ], [r.maxX, r.minZ], [r.maxX, r.maxZ]] as const) if (!isOnSnow(world, cx, cz)) return null;
      }
      if (near.some((o) => o.variant !== "yard")) return null;
      return { id: `${house.id}-${kind}`, kind: "prop", variant: `xmas-${kind}-${face}`, x, y: cm(base + tall / 2), z, hx: cm(hx), hy: cm(tall / 2), hz: cm(hz) };
    };

    search: for (const out of [1.1, 0.7, 1.6, 2.2, 2.9]) {
      for (const frac of [0.55, 0.3, -0.55, -0.3, 0.75, -0.75]) {
        const made = tryAt(out, side * frac * Math.max(0, half - long / 2));
        if (!made || !inRect(world.bounds, made.x, made.z)) continue;
        placed.push(made);
        break search;
      }
    }
  }
  return placed;
}

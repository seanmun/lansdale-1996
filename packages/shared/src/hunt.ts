import { FightPhase, HUNT } from "./constants";
import { boxesAt } from "./spatial";
import type { Rect, WorldBox, WorldManifest } from "./world";

/** What a kid can hide in. In a bare tree you can still be seen; in the rest you cannot. */
export type HideKind = "trashcan" | "bush" | "pine" | "tree";

export interface HideSpot {
  kind: HideKind;
  box: WorldBox;
  /** How high a hider's feet are while they are in it. */
  perch: number;
}

/** A tree has to be this tall to be worth climbing. */
const MIN_TREE = 3.4;

function spotOf(box: WorldBox): HideSpot | null {
  const base = box.y - box.hy;
  const top = box.y + box.hy;
  if (box.variant === "trashcan") return { kind: "trashcan", box, perch: base };
  if (box.variant === "bush" || box.variant === "bigbush" || box.variant === "hidebush") return { kind: "bush", box, perch: base };
  if (box.kind !== "tree" || top - base < MIN_TREE) return null;
  if (box.variant === "pine") return { kind: "pine", box, perch: base + 2 };
  // Up where the branches start, but low enough for someone under it to reach a foot.
  return { kind: "tree", box, perch: base + Math.min(2.6, (top - base) * 0.55) };
}

interface Spots {
  list: HideSpot[];
  index: Map<WorldBox, number>;
}
const cache = new WeakMap<WorldManifest, Spots>();

function spotsOf(world: WorldManifest): Spots {
  let spots = cache.get(world);
  if (!spots) {
    spots = { list: [], index: new Map() };
    for (const box of world.boxes) {
      const spot = spotOf(box);
      if (!spot) continue;
      spots.index.set(box, spots.list.length);
      spots.list.push(spot);
    }
    cache.set(world, spots);
  }
  return spots;
}

/** Every hiding place in a world, in manifest order. A player's `hide` is an index into this plus one; 0 is not hiding. */
export function hideSpots(world: WorldManifest): readonly HideSpot[] {
  return spotsOf(world).list;
}

/** The hiding place within arm's reach of someone standing here, as a `hide` value, or 0. */
export function hideSpotNear(world: WorldManifest, x: number, y: number, z: number): number {
  const { index } = spotsOf(world);
  let best: number = HUNT.hideReach;
  let found = 0;
  for (const b of boxesAt(world, x, z)) {
    const i = index.get(b);
    if (i === undefined || Math.abs(y - (b.y - b.hy)) > 1.2) continue;
    const d = Math.hypot(Math.max(Math.abs(x - b.x) - b.hx, 0), Math.max(Math.abs(z - b.z) - b.hz, 0));
    if (d < best) [best, found] = [d, i + 1];
  }
  return found;
}

/** The parts of the room's state that say where a man hunt stands. */
export interface HuntView {
  hunt: boolean;
  phase: number;
  /** The team that is seeking: an index into TEAMS. */
  seekers: number;
}

/** Whether a man hunt is being played: counting, hunting, or about to swap sides. */
export function huntOn(s: HuntView): boolean {
  return s.hunt && (s.phase === FightPhase.Countdown || s.phase === FightPhase.Playing || s.phase === FightPhase.Flip);
}

/** Where a player is kept: the yard, if they are in jail or counting, or else inside the boundary. Null is anywhere. */
export function huntArea(world: WorldManifest, s: HuntView, p: { team: number; jailed: boolean }): Rect | null {
  if (!world.hunt || !huntOn(s)) return null;
  if (p.jailed) return world.hunt.yard;
  return s.phase === FightPhase.Countdown && p.team === s.seekers ? world.hunt.yard : world.hunt.area;
}

/** How fast a player moves, as a multiple of the usual speed: seekers are quicker while they hunt. */
export function huntPace(s: HuntView, p: { team: number }): number {
  return s.hunt && s.phase === FightPhase.Playing && p.team === s.seekers ? HUNT.seekerPace : 1;
}

/** Who won: the team with more points from hiding or, level on those, the one that caught everyone faster. -1 for a tie. */
export function huntWinner(points: readonly number[], ticks: readonly number[]): number {
  if (points[0] !== points[1]) return points[0]! > points[1]! ? 0 : 1;
  if (ticks[0] !== ticks[1]) return ticks[0]! < ticks[1]! ? 0 : 1;
  return -1;
}

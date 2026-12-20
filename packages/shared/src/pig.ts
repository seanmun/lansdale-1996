import { PIG, PLAYER } from "./constants";
import { inRect, type WorldManifest } from "./world";

/** Resting: on the ground. Held: off the ground, between the kids carrying it. Flying: thrown. Sunk: through the ice. */
export const PigMode = { Resting: 0, Held: 1, Flying: 2, Sunk: 3 } as const;

/**
 * The ceramic pig by the pool fence. It takes two to lift: whoever has hold of it is in `holders`,
 * and it only comes off the ground while there are at least PIG.lift of them.
 */
export interface Pig {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mode: number;
  holders: string[];
  /** Where it went through the ice, while it is at the bottom. */
  holeX: number;
  holeZ: number;
  /** When it is fished out and put back where it started. */
  backTick: number;
}

/** Something everyone near the pig should hear about. */
export interface PigNews {
  /** up: off the ground. down: put down, or dropped. splash: through the ice. thud: thrown, but not into the pool. back: fished out. */
  kind: "up" | "down" | "splash" | "thud" | "back";
  /** Who was carrying it. */
  by: string[];
}

export function createPig(world: WorldManifest): Pig {
  const home = world.pig?.home ?? { x: 0, z: 0 };
  return { x: home.x, y: 0, z: home.z, vx: 0, vy: 0, vz: 0, mode: PigMode.Resting, holders: [], holeX: 0, holeZ: 0, backTick: 0 };
}

interface PigView {
  x: number;
  y: number;
  z: number;
  mode: number;
}

/** Close enough to get a hand on it. */
export function pigInReach(pig: PigView, x: number, y: number, z: number): boolean {
  if (pig.mode !== PigMode.Resting && pig.mode !== PigMode.Held) return false;
  return Math.hypot(pig.x - x, pig.z - z) <= PIG.reach && Math.abs(y - (pig.mode === PigMode.Held ? pig.y - PIG.carryHeight : pig.y)) <= 1.2;
}

/** How fast someone with a hand on the pig moves: a crawl once it is off the ground. */
export function pigPace(pig: { mode: number; holders: readonly string[] }, id: string): number {
  return pig.mode === PigMode.Held && pig.holders.includes(id) ? PIG.pace : 1;
}

/** Whether a point is on the frozen pool. */
export function onPoolIce(world: WorldManifest, x: number, z: number): boolean {
  return (world.pig?.ice ?? []).some((r) => inRect(r, x, z));
}

/** One tick of a thrown pig. Returns where it came down, once it has. */
export function stepFlyingPig(pig: Pig, world: WorldManifest, dt: number): boolean {
  pig.vy -= PLAYER.gravity * dt;
  const b = world.bounds;
  pig.x = Math.min(b.maxX - 1, Math.max(b.minX + 1, pig.x + pig.vx * dt));
  pig.z = Math.min(b.maxZ - 1, Math.max(b.minZ + 1, pig.z + pig.vz * dt));
  pig.y += pig.vy * dt;
  if (pig.y > 0) return false;
  pig.y = 0;
  pig.vx = pig.vy = pig.vz = 0;
  return true;
}

import { MAX_PLAYERS, PLAYER } from "./constants";
import { groundAt } from "./spatial";

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** "house" gets a pitched roof, "building" a flat one. */
export type BoxKind = "house" | "building" | "fence" | "tree" | "prop";

/** Axis-aligned collision box: center plus half extents. */
export interface WorldBox {
  id: string;
  kind: BoxKind;
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  /** Optional hints for the renderer; never used by the simulation. */
  color?: string;
  /** Renderer style, e.g. "bare" for a leafless tree. */
  variant?: string;
  /** Street address, e.g. "27 Fairview Ave". Shown to the player; never used by the simulation. */
  address?: string;
  /** Text painted on the two faces that look along Z (signs). */
  label?: string;
}

/** A stretch of street. The name is shown to the player and never used by the simulation. */
export interface RoadRect extends Rect {
  name?: string;
}

export interface PavedRect extends Rect {
  color?: string;
}

export interface SpawnPoint {
  x: number;
  z: number;
  yaw: number;
}

export interface WorldManifest {
  id: string;
  /** Shown in the HUD. */
  name: string;
  version: number;
  bounds: Rect;
  /** Compass bearing, in degrees, that -Z points along. 0 (the default) means -Z is north. */
  gridBearing?: number;
  /** Draw maps with +X at the top (and +Z to the right) instead of -Z at the top. */
  mapUpX?: boolean;
  /** Cleared road surface: no snow to collect. */
  roads: RoadRect[];
  /** Shovelled sidewalks: no snow to collect. */
  sidewalks: Rect[];
  /** Other cleared ground: parking lots, alleys, driveways. No snow to collect. */
  paved?: PavedRect[];
  /** Painted ground lines as [x1, z1, x2, z2]. Visual only. */
  lines?: [number, number, number, number][];
  boxes: WorldBox[];
  /** Boxes that are drawn but never collided with: windows, awnings, trim. */
  decor?: WorldBox[];
  spawns: SpawnPoint[];
  /** Closed loop of waypoints the car follows. */
  carRoute: { x: number; z: number }[];
  /** Closed loop round the town's streets that the snow plows share. Without one there are no plows. */
  plowRoute?: { x: number; z: number }[];
}

export function inRect(r: Rect, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

export function isOnSnow(world: WorldManifest, x: number, z: number): boolean {
  for (const r of groundAt(world, x, z)) if (inRect(r, x, z)) return false;
  return inRect(world.bounds, x, z);
}

/** Returns a list of problems; empty means the manifest is usable. */
export function validateManifest(m: WorldManifest): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const b of m.boxes) {
    if (ids.has(b.id)) errors.push(`duplicate box id ${b.id}`);
    ids.add(b.id);
    if (!(b.hx > 0 && b.hy > 0 && b.hz > 0)) errors.push(`box ${b.id} has a non-positive extent`);
    for (const v of [b.x, b.y, b.z, b.hx, b.hy, b.hz]) {
      if (!Number.isFinite(v)) errors.push(`box ${b.id} has a non-finite value`);
    }
  }
  if (m.spawns.length < MAX_PLAYERS) errors.push(`need at least ${MAX_PLAYERS} spawn points`);
  for (const [i, s] of m.spawns.entries()) {
    if (!inRect(m.bounds, s.x, s.z)) errors.push(`spawn ${i} is out of bounds`);
    for (const b of m.boxes) {
      const r = PLAYER.radius;
      if (Math.abs(s.x - b.x) < b.hx + r && Math.abs(s.z - b.z) < b.hz + r) {
        errors.push(`spawn ${i} overlaps box ${b.id}`);
      }
    }
  }
  if (m.carRoute.length < 2) errors.push("car route needs at least 2 waypoints");
  return errors;
}

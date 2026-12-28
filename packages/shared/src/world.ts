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
  alley?: boolean;
  frontWalk?: "x" | "z";
  color?: string;
}

export interface SpawnPoint {
  x: number;
  z: number;
  yaw: number;
}

/** Where man hunt is played. */
export interface HuntGround {
  /** Whose back yard it starts in, e.g. "27 Fairview Ave". */
  home: string;
  /** The yard everyone starts in, where the seekers count, and which is the jail once the hunt is on. */
  yard: Rect;
  /** Where each player stands at the start, and when they are put in jail. */
  starts: SpawnPoint[];
  /** Nobody may leave this while a hunt is on. */
  area: Rect;
  /** The boundary in words. */
  areaName: string;
}

/** A hockey net. A ball that crosses the open side of the rectangle is a goal; the other three sides are the frame. */
export interface HockeyGoal {
  net: Rect;
  open: "minX" | "maxX" | "minZ" | "maxZ";
}

/** Where street hockey is played. */
export interface HockeyGround {
  /** Shown to the player, e.g. "the bank parking lot", and a short form for a button. */
  name: string;
  label: string;
  /** Neither the ball nor the players leave this during a game. */
  rink: Rect;
  /** Where the ball is dropped. */
  centre: { x: number; z: number };
  /** The net each team defends, in the order of TEAMS. */
  goals: [HockeyGoal, HockeyGoal];
  /** Where each team lines up for a face-off, in the order of TEAMS. */
  starts: [SpawnPoint[], SpawnPoint[]];
}

/** The ceramic pig: where it stands, and the frozen pool it can be thrown into. */
export interface PigGround {
  home: { x: number; z: number };
  ice: Rect[];
  /** Ice too shallow for the pig to go through. It is drawn like the rest and nothing more. */
  frozen?: Rect[];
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
  /** Lots and driveways are cleared. Alleys keep snow around frozen potholes. */
  paved?: PavedRect[];
  /** Painted ground lines as [x1, z1, x2, z2]. Visual only. */
  lines?: [number, number, number, number][];
  /** Railway tracks: the centre line of each straight piece as [x1, z1, x2, z2]. Visual only. */
  rails?: [number, number, number, number][];
  boxes: WorldBox[];
  /** Boxes that are drawn but never collided with: windows, awnings, trim. */
  decor?: WorldBox[];
  spawns: SpawnPoint[];
  /** Where each character starts instead, by character id: outside their own house. Places for several, nearest the door first. */
  homes?: Record<string, SpawnPoint[]>;
  /** Without one, man hunt cannot be played here. */
  hunt?: HuntGround;
  /** The rinks. Without any, street hockey cannot be played here. */
  hockey?: HockeyGround[];
  /** The ceramic pig by the pool. Without one there is no pig. */
  pig?: PigGround;
  /** Closed loop of waypoints the car follows. */
  carRoute: { x: number; z: number }[];
  /** Closed loop round the town's streets that the snow plows share. Without one there are no plows. */
  plowRoute?: { x: number; z: number }[];
  /** Closed loops the rest of the traffic drives. Without any there are only the car and the plows. */
  trafficRoutes?: { x: number; z: number }[][];
}

export function inRect(r: Rect, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

/** Deep snow: anywhere that is not a street, a sidewalk or paved. */
export function isOnSnow(world: WorldManifest, x: number, z: number): boolean {
  for (const r of groundAt(world, x, z)) if (inRect(r, x, z)) return false;
  return inRect(world.bounds, x, z);
}

const streetRects = new WeakMap<WorldManifest, Set<Rect>>();

/** On the roadway itself: in a road rectangle, and not on a sidewalk or lot that overlaps it. */
export function isOnStreet(world: WorldManifest, x: number, z: number): boolean {
  let roads = streetRects.get(world);
  if (!roads) streetRects.set(world, (roads = new Set<Rect>(world.roads)));
  let on = false;
  for (const r of groundAt(world, x, z)) {
    if (!inRect(r, x, z)) continue;
    if (!roads.has(r)) return false;
    on = true;
  }
  return on;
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
  if (m.hunt) {
    const { yard, area, starts } = m.hunt;
    if (starts.length < MAX_PLAYERS) errors.push(`man hunt needs at least ${MAX_PLAYERS} starts`);
    if (!inRect(area, yard.minX, yard.minZ) || !inRect(area, yard.maxX, yard.maxZ)) errors.push("the man hunt yard must be inside its area");
    const r = PLAYER.radius;
    for (const [i, s] of starts.entries()) {
      if (!inRect(yard, s.x - r, s.z - r) || !inRect(yard, s.x + r, s.z + r)) errors.push(`man hunt start ${i} is outside the yard`);
      for (const b of m.boxes) if (Math.abs(s.x - b.x) < b.hx + r && Math.abs(s.z - b.z) < b.hz + r) errors.push(`man hunt start ${i} overlaps box ${b.id}`);
    }
  }
  if (m.carRoute.length < 2) errors.push("car route needs at least 2 waypoints");
  return errors;
}

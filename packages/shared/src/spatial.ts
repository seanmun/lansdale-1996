import type { Rect, WorldBox, WorldManifest } from "./world";

/**
 * A grid over a world so collision checks look only at what is nearby. A town
 * has thousands of boxes; a player touches a handful.
 */
const CELL = 12;
/** Boxes are filed under every cell within this distance, so a point query needs one cell. */
const MARGIN = 1.6;

interface Index {
  boxes: Map<number, WorldBox[]>;
  ground: Map<number, Rect[]>;
}

const EMPTY: readonly never[] = [];
const cache = new WeakMap<WorldManifest, Index>();
const key = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);
const cellOf = (v: number) => Math.floor(v / CELL);

function file<T>(map: Map<number, T[]>, item: T, minX: number, maxX: number, minZ: number, maxZ: number): void {
  for (let ix = cellOf(minX); ix <= cellOf(maxX); ix++) {
    for (let iz = cellOf(minZ); iz <= cellOf(maxZ); iz++) {
      const k = key(ix, iz);
      const list = map.get(k);
      if (list) list.push(item);
      else map.set(k, [item]);
    }
  }
}

function indexOf(world: WorldManifest): Index {
  let index = cache.get(world);
  if (!index) {
    index = { boxes: new Map(), ground: new Map() };
    // Filed in manifest order, so a cell's list keeps the order collisions are resolved in.
    for (const b of world.boxes) {
      const scale = b.variant === "snowpile" ? 2 : 1;
      const x = b.hx * scale + MARGIN, z = b.hz * scale + MARGIN;
      file(index.boxes, b, b.x - x, b.x + x, b.z - z, b.z + z);
    }
    for (const r of [...world.roads, ...world.sidewalks, ...(world.paved ?? [])]) file(index.ground, r, r.minX, r.maxX, r.minZ, r.maxZ);
    cache.set(world, index);
  }
  return index;
}

/** Every box within about 1.6 m of the point (and some a little further), in manifest order. */
export function boxesAt(world: WorldManifest, x: number, z: number): readonly WorldBox[] {
  return indexOf(world).boxes.get(key(cellOf(x), cellOf(z))) ?? EMPTY;
}

/** Every box that could touch the rectangle. Order is not meaningful. */
export function boxesIn(world: WorldManifest, minX: number, maxX: number, minZ: number, maxZ: number): WorldBox[] {
  const { boxes } = indexOf(world);
  const seen = new Set<WorldBox>();
  for (let ix = cellOf(minX); ix <= cellOf(maxX); ix++) {
    for (let iz = cellOf(minZ); iz <= cellOf(maxZ); iz++) {
      for (const b of boxes.get(key(ix, iz)) ?? EMPTY) seen.add(b);
    }
  }
  return [...seen];
}

/** Cleared ground (road, sidewalk, paved) rectangles in the cell that holds the point. */
export function groundAt(world: WorldManifest, x: number, z: number): readonly Rect[] {
  return indexOf(world).ground.get(key(cellOf(x), cellOf(z))) ?? EMPTY;
}

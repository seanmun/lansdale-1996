import type * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { SONS, houseFrame, type Facing } from "@lansdale/world";
import { seeded } from "./TomsHouse";

/** What the section builder's mesh collectors offer; see Mesher and Lettering in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}
interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: Facing): void;
}

const STUCCO = "#e9e6de";
const STUCCO_SHADE = ["#dedbd2", "#f0ede6"];
const BRICK = "#d2ad68";
const BRICKS = ["#c6a15c", "#dbb774", "#cca862"];
const STONE = "#4b4a52";
const STONES = ["#5c5b63", "#3f3e46", "#6a6870", "#55545c"];
const GREEN = "#1f5c46";
const TRIM = "#d8d5cc";
const BLOCK = "#b4c6cc";
const JOINT = "#8fa3aa";
const SNOW = "#f7fafd";
const METAL = "#8d8f92";
const DOWNSPOUT = "#6b4a35";

type Wall = "front" | "back" | "left" | "right";

/**
 * The Sons of Italy hall, drawn whole from its outline. Positions are in the building's own frame
 * (see SONS): `u` along the Kenilworth wall from the brick end toward 5th St, `v` back from that wall, `y` up.
 */
export function sonsOfItaly(solid: Shapes, glow: Shapes, text: Writer, box: WorldBox): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "n");
  const S = SONS;
  const U = f.wide;
  const V = f.deep;
  const rnd = seeded(box.id);

  const bx = (m: Shapes, color: string, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number) => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    m.box(color, x, (y0 + y1) / 2, z, sx, y1 - y0, sz);
  };
  /** A box on a wall: `a` runs along it, `at` is where the wall stands, `out0..out1` how far it stands off. */
  const onWall = (m: Shapes, color: string, wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, out0: number, out1: number) => {
    const s = wall === "front" || wall === "left" ? -1 : 1;
    const lo = Math.min(at + s * out0, at + s * out1);
    const hi = Math.max(at + s * out0, at + s * out1);
    if (wall === "front" || wall === "back") bx(m, color, a0, a1, y0, y1, lo, hi);
    else bx(m, color, lo, hi, y0, y1, a0, a1);
  };
  /** Patches a shade off the wall: stones in the base, bricks, weathering on the stucco. */
  const patches = (wall: Wall, colors: string[], a0: number, a1: number, y0: number, y1: number, at: number, perM2: number, w: [number, number], h: [number, number]) => {
    const n = Math.round((a1 - a0) * (y1 - y0) * perM2);
    for (let i = 0; i < n; i++) {
      const pw = w[0] + rnd() * (w[1] - w[0]);
      const ph = h[0] + rnd() * (h[1] - h[0]);
      const a = a0 + rnd() * Math.max(0, a1 - a0 - pw);
      const y = y0 + rnd() * Math.max(0, y1 - y0 - ph);
      onWall(solid, colors[Math.floor(rnd() * colors.length)]!, wall, a, a + pw, y, y + ph, at, 0, 0.012);
    }
  };
  /** A glass-block window: a sill, the blocks with their joints, and sometimes a little vent set in. */
  const blocks = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, lit: number, vent = false) => {
    onWall(solid, TRIM, wall, a0 - 0.12, a1 + 0.12, y0 - 0.14, y0, at, 0, 0.09);
    onWall(rnd() < lit ? glow : solid, BLOCK, wall, a0, a1, y0, y1, at, 0, 0.03);
    for (let a = a0 + 0.3; a < a1 - 0.05; a += 0.3) onWall(solid, JOINT, wall, a - 0.012, a + 0.012, y0, y1, at, 0.03, 0.04);
    for (let y = y0 + 0.3; y < y1 - 0.05; y += 0.3) onWall(solid, JOINT, wall, a0, a1, y - 0.012, y + 0.012, at, 0.03, 0.04);
    if (vent) {
      const ac = (a0 + a1) / 2;
      const yc = (y0 + y1) / 2;
      onWall(solid, "#eef0f1", wall, ac - 0.33, ac + 0.33, yc - 0.3, yc + 0.3, at, 0.03, 0.06);
      onWall(solid, "#3d4a55", wall, ac - 0.26, ac + 0.26, yc - 0.23, yc + 0.23, at, 0.06, 0.07);
    }
  };
  /** A flat roof with its snow, and a parapet round it. */
  const flatRoof = (color: string, u0: number, u1: number, v0: number, v1: number, top: number) => {
    bx(solid, SNOW, u0 + 0.25, u1 - 0.25, top - 0.05, top + 0.14, v0 + 0.25, v1 - 0.25);
    for (const [a, b, c, d] of [[u0, u1, v0, v0 + 0.25], [u0, u1, v1 - 0.25, v1], [u0, u0 + 0.25, v0, v1], [u1 - 0.25, u1, v0, v1]] as const) {
      bx(solid, color, a, b, top, top + 0.22, c, d);
      bx(solid, SNOW, a, b, top + 0.22, top + 0.3, c, d);
    }
  };

  // ---- the hall: white stucco on a fieldstone base, flat-roofed, taller at the 5th St end
  const h0 = S.brickEnd;
  const t0 = S.towerFrom;
  bx(solid, STUCCO, h0, t0, 0, S.hallTop, 0, V);
  bx(solid, STUCCO, t0, U, 0, S.towerTop, 0, V);
  flatRoof(STUCCO, h0, t0 + 0.25, 0, V, S.hallTop);
  flatRoof(STUCCO, t0, U, 0, V, S.towerTop);
  // The piers at the corners of the tall end, standing a hand proud and a little above the parapet.
  for (const [u, v] of [[t0, 0], [U - 0.7, 0], [t0, V - 0.7], [U - 0.7, V - 0.7]] as const) {
    bx(solid, STUCCO, u - 0.06, u + 0.76, 0, S.towerTop + 0.45, v - 0.06, v + 0.76);
    bx(solid, SNOW, u - 0.06, u + 0.76, S.towerTop + 0.45, S.towerTop + 0.53, v - 0.06, v + 0.76);
  }
  // The stone base along the street walls, and the weathering above it.
  onWall(solid, STONE, "front", h0, U, 0, S.stone, 0, 0, 0.1);
  onWall(solid, STONE, "right", 0, V, 0, S.stone, U, 0, 0.1);
  patches("front", STONES, h0, U, 0.03, S.stone - 0.03, -0.1, 3.2, [0.25, 0.7], [0.12, 0.3]);
  patches("right", STONES, 0, V, 0.03, S.stone - 0.03, U + 0.1, 3.2, [0.25, 0.7], [0.12, 0.3]);
  patches("front", STUCCO_SHADE, h0, U, S.stone + 0.2, S.hallTop - 0.3, 0, 0.12, [0.8, 2.2], [0.3, 0.9]);
  // The Kenilworth wall: two glass-block windows upstairs, each with a vent, and the green hatches in the base.
  blocks("front", 15.3, 16.5, 3.9, 5.1, 0, 0.4, true);
  blocks("front", 22.4, 24.2, 3.7, 5.8, 0, 0.6, true);
  for (const [a0, a1] of [[15.1, 15.8], [17.3, 18.1], [24.0, 25.6]] as const) onWall(solid, GREEN, "front", a0, a1, 0.25, 0.85, 0, 0.1, 0.13);
  onWall(solid, "#22262b", "front", 20.3, 21.4, 0.3, 0.9, 0, 0.1, 0.12);
  // The tall end: a window to Kenilworth with the air conditioner under it, and the downspout at the step in the roof.
  blocks("front", 29.0, 30.2, 4.4, 5.9, 0, 0.5);
  onWall(solid, "#b9bbb8", "front", 29.2, 30.0, 3.55, 4.05, 0, 0, 0.45);
  onWall(solid, SNOW, "front", 29.2, 30.0, 4.05, 4.12, 0, 0, 0.45);
  onWall(solid, DOWNSPOUT, "front", t0 - 0.35, t0 - 0.23, 0.2, S.hallTop + 0.1, 0, 0, 0.12);
  onWall(solid, DOWNSPOUT, "front", t0 - 0.35, t0 + 1.4, 0.1, 0.22, 0, 0.1, 0.22);
  // The 5th St end, and the back.
  patches("right", STUCCO_SHADE, 0.5, V - 0.5, S.stone + 0.2, S.towerTop - 0.3, U, 0.12, [0.8, 2.2], [0.3, 0.9]);
  blocks("right", 2.2, 3.7, 4.2, 5.9, U, 0.5);
  blocks("right", 7.3, 8.8, 4.2, 5.9, U, 0.5);
  onWall(solid, GREEN, "right", 4.9, 6.1, 0, 2.15, U, 0, 0.06);
  blocks("back", 16, 17.5, 3.9, 5.4, V, 0.4);
  blocks("back", 22, 23.5, 3.9, 5.4, V, 0.4);

  // ---- the brick block: lower, standing proud of the hall, with the chimney where they meet
  const o = -S.brickOut;
  const back = V + S.brickBack;
  bx(solid, BRICK, 0, h0, 0, S.brickTop, o, back);
  flatRoof(BRICK, 0, h0, o, back, S.brickTop);
  patches("front", BRICKS, 0, h0, 0.1, S.brickTop - 0.1, o, 1.1, [0.2, 0.24], [0.06, 0.07]);
  patches("left", BRICKS, o, back, 0.1, S.brickTop - 0.1, 0, 1.1, [0.2, 0.24], [0.06, 0.07]);
  bx(solid, BRICK, h0 - 1.5, h0 - 0.7, S.brickTop, S.brickTop + 1.5, o + 0.5, o + 1.3);
  bx(solid, "#8a8275", h0 - 1.4, h0 - 0.8, S.brickTop + 1.5, S.brickTop + 1.85, o + 0.6, o + 1.2);
  bx(solid, SNOW, h0 - 1.5, h0 - 0.7, S.brickTop + 1.5, S.brickTop + 1.56, o + 0.5, o + 1.3);
  // A row of glass-block windows high on the wall, and a taller one over the doors.
  for (const a of [0.9, 2.6, 4.3]) blocks("front", a, a + 1.2, 3.2, 3.9, o, 0.5);
  blocks("front", 6.3, 7.5, 2.9, 4.5, o, 0.5);
  blocks("front", 9.3, 10.9, 3.95, 4.7, o, 0.6);
  blocks("left", 1.5, 3.0, 3.2, 3.9, 0, 0.4);
  blocks("left", 8.0, 9.5, 3.2, 3.9, 0, 0.4);
  // The green double doors, the glass-block light beside them, and the canopy on its two posts.
  const [d0, d1] = S.door;
  onWall(solid, "#143f31", "front", d0 - 0.1, d1 + 0.1, 0.15, S.doorTop + 0.1, o, 0, 0.04);
  onWall(solid, GREEN, "front", d0, (d0 + d1) / 2 - 0.02, 0.15, S.doorTop, o, 0.04, 0.08);
  onWall(solid, GREEN, "front", (d0 + d1) / 2 + 0.02, d1, 0.15, S.doorTop, o, 0.04, 0.08);
  for (const a of [(d0 + d1) / 2 - 0.5, (d0 + d1) / 2 + 0.22]) onWall(glow, "#c9d6c4", "front", a, a + 0.28, 1.2, 1.85, o, 0.08, 0.09);
  blocks("front", d0 - 1.2, d0 - 0.35, 0.5, S.doorTop, o, 0.7);
  const [c0, c1] = S.canopy;
  onWall(solid, METAL, "front", c0, c1, S.canopyY, S.canopyY + 0.2, o, 0, S.canopyOut);
  onWall(solid, SNOW, "front", c0 + 0.04, c1 - 0.04, S.canopyY + 0.2, S.canopyY + 0.3, o, 0.04, S.canopyOut - 0.04);
  for (const a of [c0 + 0.1, c1 - 0.2]) onWall(solid, "#5d6064", "front", a, a + 0.08, 0, S.canopyY, o, S.canopyOut - 0.14, S.canopyOut - 0.06);
  bx(solid, "#9a958b", d0 - 0.5, d1 + 0.5, 0, 0.15, o - 0.7, o);
  // The sign over the canopy: green, white and red, as on the flag.
  const [s0, s1] = S.sign;
  const [y0, y1] = S.signY;
  const third = (y1 - y0) / 3;
  onWall(solid, "#f4f2ea", "front", s0 - 0.05, s1 + 0.05, y0 - 0.05, y1 + 0.05, o, 0, 0.08);
  onWall(solid, "#1d7a4a", "front", s0, s1, y1 - third, y1, o, 0.08, 0.1);
  onWall(solid, "#b3242b", "front", s0, s1, y0, y0 + third * 1.25, o, 0.08, 0.1);
  const [tx, tz] = f.at((s0 + s1) / 2, o - 0.11);
  text.write("L.S.F.", tx, y1 - third / 2, tz, third * 0.72, "n");
  text.write("SONS OF ITALY", tx, y0 + third * 0.62, tz, third * 0.6, "n");
}

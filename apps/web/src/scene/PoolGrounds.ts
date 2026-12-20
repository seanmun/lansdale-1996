import type * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { POOL_GARAGE, SNACK_STAND, houseFrame, type Facing, type HouseFrame } from "@lansdale/world";
import { prism } from "./TomsHouse";

/** What the section builder's mesh collectors offer; see Mesher and Lettering in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}
interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: Facing): void;
}

// The same paint as the pool house.
const CREAM = "#e4dcc4";
const BLUE = "#3f6ea6";
const TAUPE = "#8d7f70";
const GREEN = "#2f6a4d";
const ROOF = "#2c6e55";
const SNOW = "#f7fafd";
const TRIM = "#f1ece0";
const DARK = "#2e3840";
const DOOR = "#e9e7e0";
const SEAM = "#c9c6bd";

type Point = [number, number];

/** The few shapes both buildings are made of, in a building's own frame: `u` along the front, `v` back, `y` up. */
function kit(solid: Shapes, f: HouseFrame) {
  const bx = (color: string, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number) => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    solid.box(color, x, (y0 + y1) / 2, z, sx, y1 - y0, sz);
  };
  /** An outline drawn in (v, y), run along the front from u0 to u1. */
  const alongU = (color: string, outline: Point[], u0: number, u1: number) => {
    const [x, z] = f.at((u0 + u1) / 2, 0);
    const g = prism(outline);
    solid.add(g, color, x, 0, z, 1, 1, u1 - u0, 0, f.turn, 0);
    g.dispose();
  };
  /** One plane of green metal roof, the snow slid off the bottom of it. */
  const roof = (eave: Point, top: Point, from: number, to: number) => {
    const lift = (p: Point, by: number): Point => [p[0], p[1] + by];
    const on = (t: number): Point => [eave[0] + (top[0] - eave[0]) * t, eave[1] + (top[1] - eave[1]) * t];
    alongU(ROOF, [eave, top, lift(top, 0.1), lift(eave, 0.1)], from, to);
    alongU(SNOW, [lift(on(0.3), 0.1), lift(top, 0.1), lift(top, 0.26), lift(on(0.3), 0.26)], from + 0.06, to - 0.06);
  };
  /** Blue block below, cream above, a band under the eaves, and a low gable roof with its ridge along the front. */
  const shell = (eave: number, pitch: number, frontOver: number) => {
    const U = f.wide;
    const V = f.deep;
    const top = eave + (V / 2) * pitch;
    bx(BLUE, 0, U, 0, 1.0, 0, V);
    bx(CREAM, 0, U, 1.0, eave, 0, V);
    bx(TAUPE, -0.03, U + 0.03, eave - 0.3, eave, -0.03, V + 0.03);
    alongU(TAUPE, [[0, eave], [V, eave], [V / 2, top]], 0, U);
    roof([-frontOver, eave - frontOver * pitch], [V / 2, top], -0.35, U + 0.35);
    roof([V + 0.45, eave - 0.45 * pitch], [V / 2, top], -0.35, U + 0.35);
  };
  return { bx, shell };
}

/** The snack stand inside the pool fence: a long counter under the roof, shuttered for the winter. */
export function snackStand(solid: Shapes, text: Writer, box: WorldBox): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "s");
  const S = SNACK_STAND;
  const { bx, shell } = kit(solid, f);
  const U = f.wide;
  shell(S.eave, S.pitch, S.awning);
  // Posts under the front of the roof.
  const postTop = S.eave - S.awning * S.pitch;
  for (const u of [0.1, U / 3, (2 * U) / 3, U - 0.1]) bx(GREEN, u - 0.06, u + 0.06, 0, postTop, -S.awning + 0.1, -S.awning + 0.22);
  // The hatch, its shutter down, and the shelf you leaned on.
  const [a, b] = S.hatch;
  const [y0, y1] = S.hatchY;
  bx(TRIM, a - 0.1, b + 0.1, y0 - 0.06, y1 + 0.1, -0.05, 0);
  bx(DOOR, a, b, y0, y1, -0.08, -0.05);
  for (let y = y0 + 0.2; y < y1; y += 0.2) bx(SEAM, a, b, y - 0.01, y + 0.01, -0.09, -0.08);
  for (const u of [a + (b - a) / 3, a + ((b - a) * 2) / 3]) bx(TRIM, u - 0.04, u + 0.04, y0, y1, -0.1, -0.05);
  bx(TRIM, a - 0.15, b + 0.15, y0 - 0.08, y0, -S.shelf, 0);
  bx(BLUE, a, b, 0, y0 - 0.08, -S.shelf + 0.08, 0);
  // The menu boards either side, and the door the kid who worked there went in by.
  bx(DARK, 1.2, 3.6, 1.2, 2.1, -0.04, 0);
  bx(DARK, 13.3, 14.4, 1.2, 2.1, -0.04, 0);
  bx(TRIM, 15.1, 16.15, 0, 2.12, -0.03, 0);
  bx(GREEN, 15.18, 16.07, 0, 2.05, -0.05, -0.03);
  const [x, z] = f.at((a + b) / 2, -0.04);
  text.write("SNACK BAR", x, y1 + 0.3, z, 0.3, "s");
}

/** The garage where the pool kept its equipment, behind a door that rolled up. */
export function poolGarage(solid: Shapes, text: Writer, box: WorldBox): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "s");
  const G = POOL_GARAGE;
  const { bx, shell } = kit(solid, f);
  shell(G.eave, G.pitch, 0.45);
  // The roll-up door, in its sections.
  const [a, b] = G.door;
  bx(TRIM, a - 0.12, b + 0.12, 0, G.doorTop + 0.12, -0.04, 0);
  bx(DOOR, a, b, 0, G.doorTop, -0.07, -0.04);
  for (let y = 0.5; y < G.doorTop; y += 0.5) bx(SEAM, a, b, y - 0.012, y + 0.012, -0.08, -0.07);
  bx("#8b8d8e", (a + b) / 2 - 0.12, (a + b) / 2 + 0.12, 0.28, 0.33, -0.1, -0.07);
  // The ordinary door beside it, and a window.
  const [d0, d1] = G.sideDoor;
  bx(TRIM, d0 - 0.08, d1 + 0.08, 0, 2.13, -0.03, 0);
  bx(GREEN, d0, d1, 0, 2.05, -0.05, -0.03);
  bx(TRIM, 10.5, 12.1, 1.3, 2.3, -0.04, 0);
  bx(DARK, 10.58, 12.02, 1.38, 2.22, -0.06, -0.04);
  const [x, z] = f.at((a + b) / 2, -0.04);
  text.write("POOL EQUIPMENT", x, G.eave - 0.15, z, 0.2, "s");
}

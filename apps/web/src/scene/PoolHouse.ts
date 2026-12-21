import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { POOL_HOUSE, houseFrame, type Facing } from "@lansdale/world";
import { prism } from "./TomsHouse";

/** What the section builder's mesh collectors offer; see Mesher and Lettering in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}
interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: Facing): void;
}

const CREAM = "#e4dcc4";
const BLUE = "#3f6ea6";
const TEAL = "#3c8a9c";
const TAUPE = "#8d7f70";
const BATTEN = "#7d7062";
const GREEN = "#2f6a4d";
const ROOF = "#2c6e55";
const SEAM = "#245a45";
const SNOW = "#f7fafd";
const TRIM = "#f1ece0";
const DARK = "#2e3840";
const CONCRETE = "#b9bcbd";

type Point = [number, number];
type Wall = "front" | "back" | "left" | "right";

/**
 * The pool house at 560 E 4th St, drawn whole from its outline. Positions are in the building's own
 * frame (see POOL_HOUSE): `u` along the 4th St wall from the left, `v` back toward the pool, `y` up.
 */
export function poolHouse(solid: Shapes, _glow: Shapes, text: Writer, box: WorldBox, numbers: Writer): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "w");
  const P = POOL_HOUSE;
  const U = f.wide;
  const V = f.deep;
  const mid = U / 2;
  const h0 = mid - P.hall / 2;
  const h1 = mid + P.hall / 2;
  const g0 = mid - P.gable / 2;
  const g1 = mid + P.gable / 2;
  const ridge = P.eave + (V / 2) * P.pitch;
  const peak = P.eave + (P.gable / 2) * P.gablePitch;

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
  /** An outline drawn in (u, y) as seen from the street, run back from v0 to v1. */
  const alongV = (color: string, outline: Point[], v0: number, v1: number) => {
    const [x, z] = f.at(0, (v0 + v1) / 2);
    const g = prism(outline);
    solid.add(g, color, x, 0, z, 1, 1, v1 - v0, 0, f.turn - Math.PI / 2, 0);
    g.dispose();
  };
  /**
   * One plane of metal roof from its eave up to its ridge. The snow has slid off the bottom of it,
   * as it does off metal, so the green shows along the eaves.
   */
  const roof = (along: "u" | "v", eave: Point, top: Point, from: number, to: number) => {
    const run = along === "u" ? alongU : alongV;
    const lift = (p: Point, by: number): Point => [p[0], p[1] + by];
    const on = (t: number): Point => [eave[0] + (top[0] - eave[0]) * t, eave[1] + (top[1] - eave[1]) * t];
    run(ROOF, [eave, top, lift(top, 0.1), lift(eave, 0.1)], from, to);
    run(SNOW, [lift(on(0.3), 0.1), lift(top, 0.1), lift(top, 0.26), lift(on(0.3), 0.26)], from + 0.06, to - 0.06);
    // Standing seams, on the bare part.
    for (let a = from + 0.3; a < to - 0.1; a += 0.6) run(SEAM, [lift(eave, 0.1), lift(on(0.3), 0.1), lift(on(0.3), 0.14), lift(eave, 0.14)], a, a + 0.05);
  };
  /** A box on a wall: `a` runs along it, `at` is where the wall stands, `out0..out1` how far it stands off. */
  const onWall = (color: string, wall: Wall, a0: number, a1: number, y0: number, y1: number, out0: number, out1: number) => {
    const at = wall === "front" || wall === "left" ? 0 : wall === "back" ? V : U;
    const s = wall === "front" || wall === "left" ? -1 : 1;
    const lo = Math.min(at + s * out0, at + s * out1);
    const hi = Math.max(at + s * out0, at + s * out1);
    if (wall === "front" || wall === "back") bx(color, a0, a1, y0, y1, lo, hi);
    else bx(color, lo, hi, y0, y1, a0, a1);
  };
  /** A window, dark: the pool is shut for the winter. */
  const win = (wall: Wall, a0: number, a1: number, y0: number, y1: number, panes = 1) => {
    onWall(TRIM, wall, a0 - 0.08, a1 + 0.08, y0 - 0.08, y1 + 0.08, 0, 0.05);
    const each = (a1 - a0 - (panes - 1) * 0.08) / panes;
    for (let i = 0; i < panes; i++) onWall(DARK, wall, a0 + i * (each + 0.08), a0 + i * (each + 0.08) + each, y0, y1, 0.05, 0.07);
  };
  const door = (wall: Wall, a0: number, a1: number, color: string) => {
    onWall(TRIM, wall, a0 - 0.08, a1 + 0.08, 0, 2.18, 0, 0.04);
    onWall(color, wall, a0, a1, 0, 2.1, 0.04, 0.07);
    onWall("#b9b39f", wall, a1 - 0.2, a1 - 0.12, 0.95, 1.05, 0.07, 0.12);
  };
  /** Both wings are the same, mirrored about the hall. */
  const both = (draw: (m: (u: number) => number) => void) => {
    draw((u) => u);
    draw((u) => U - u);
  };
  const span = (m: (u: number) => number, a: number, b: number): [number, number] => [Math.min(m(a), m(b)), Math.max(m(a), m(b))];

  // ---- the walls: blue block below, cream above, and the tall band under the eaves
  for (const [u0, u1] of [[0, h0], [h1, U]] as const) {
    bx(BLUE, u0, u1, 0, P.blueTop, 0, V);
    bx(CREAM, u0, u1, P.blueTop, P.eave, 0, V);
  }
  bx(CREAM, h0, h1, P.hallTop, P.eave, 0, V);
  for (const wall of ["front", "back"] as const) onWall(TAUPE, wall, -0.03, U + 0.03, P.bandFrom, P.eave, 0, 0.04);
  for (const wall of ["left", "right"] as const) onWall(TAUPE, wall, 0, V, P.bandFrom, P.eave, 0, 0.04);

  // ---- the long roof, its gable ends boarded like the band
  alongU(TAUPE, [[0, P.eave], [V, P.eave], [V / 2, ridge]], 0, U);
  const over = 0.55;
  roof("u", [-over, P.eave - over * P.pitch], [V / 2, ridge], -0.4, U + 0.4);
  roof("u", [V + over, P.eave - over * P.pitch], [V / 2, ridge], -0.4, U + 0.4);
  for (const wall of ["left", "right"] as const) {
    for (let v = 0.5; v < V; v += 0.45) onWall(BATTEN, wall, v - 0.025, v + 0.025, P.bandFrom, P.eave + (V / 2 - Math.abs(v - V / 2)) * P.pitch - 0.04, 0.04, 0.07);
  }

  // ---- the gable across the middle, over the way in
  alongV(TAUPE, [[g0, P.eave], [g1, P.eave], [mid, peak]], -0.06, V + 0.06);
  const gOver = 0.45;
  roof("v", [g0 - gOver, P.eave - gOver * P.gablePitch], [mid, peak], -0.7, V + 0.7);
  roof("v", [g1 + gOver, P.eave - gOver * P.gablePitch], [mid, peak], -0.7, V + 0.7);
  for (const wall of ["front", "back"] as const) {
    // Board and batten, up under the slope.
    for (let u = g0 + 0.2; u < g1; u += 0.4) {
      const top = P.eave + (P.gable / 2 - Math.abs(u - mid)) * P.gablePitch - 0.06;
      if (top > P.bandFrom + 0.1) onWall(BATTEN, wall, u - 0.025, u + 0.025, P.bandFrom, top, 0.06, 0.09);
    }
    // The doorway: green frames round two pairs of doors, standing open.
    onWall(GREEN, wall, h0 - 0.1, h1 + 0.1, P.hallTop - 0.14, P.hallTop + 0.04, 0, 0.06);
    for (const u of [h0 - 0.05, mid, h1 + 0.05]) onWall(GREEN, wall, u - 0.08, u + 0.08, 0, P.hallTop - 0.14, -P.post, 0.06);
  }
  const [tx, tz] = f.at(mid, -0.11);
  text.write("FOURTH STREET", tx, P.eave + 0.75, tz, 0.4, "w");
  const [nx, nz] = f.at(mid, -0.07);
  numbers.write("560", nx, P.hallTop + 0.3, nz, 0.24, "w");
  // The door leaves, folded back inside the hall at both ends.
  for (const [v0, v1] of [[0.2, 1.12], [V - 1.12, V - 0.2]] as const) {
    for (const u of [h0 + 0.05, mid - 0.14, mid + 0.14, h1 - 0.05]) {
      bx(GREEN, u - 0.025, u + 0.025, 0.02, P.hallTop - 0.16, v0, v1);
      bx(DARK, u - 0.032, u + 0.032, 1.0, P.hallTop - 0.4, v0 + 0.14, v1 - 0.14);
    }
  }
  // Inside the hall: the same blue and cream, and the hatch where you paid.
  bx(CREAM, h0 - 0.01, h0 + 0.02, 1.0, 1.95, V / 2 - 1.1, V / 2 + 1.1);
  bx(DARK, h0, h0 + 0.03, 1.08, 1.87, V / 2 - 1.0, V / 2 + 1.0);
  bx(TRIM, h0, h0 + 0.3, 0.98, 1.04, V / 2 - 1.15, V / 2 + 1.15);

  // ---- the 4th St side: long high windows either side, and a squarer one by the doors
  both((m) => {
    win("front", ...span(m, 1.2, 5.4), 2.02, 2.6, 3);
    win("front", ...span(m, 6.3, 10.3), 2.02, 2.6, 3);
    win("front", ...span(m, 11.7, 12.75), 1.55, 2.55);
    // The step of concrete along the foot of the wall.
    onWall(CONCRETE, "front", ...span(m, 0, h0), 0, 0.12, 0, 0.3);
  });

  // ---- the pool side: teal below, cream piers, dark windows, and the doors out of the changing rooms
  both((m) => {
    onWall(TEAL, "back", ...span(m, 0, h0), 0, P.blueTop, 0, 0.02);
    for (const u of [0.3, 3.95, 7.6, 11.25]) onWall(CREAM, "back", ...span(m, u - 0.22, u + 0.22), 0, P.bandFrom, 0, 0.1);
    win("back", ...span(m, 1.0, 3.2), 1.75, 2.5, 2);
    door("back", ...span(m, 5.25, 6.25), GREEN);
    win("back", ...span(m, 8.3, 10.5), 1.75, 2.5, 2);
    win("back", ...span(m, 11.85, 12.75), 1.55, 2.55);
  });
  // The clock in the gable.
  const cy = P.eave + 1.05;
  const disc = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
  const [rx, rz] = f.at(mid, V + 0.1);
  solid.add(disc, DARK, rx, cy, rz, 1.12, 0.06, 1.12, 0, 0, Math.PI / 2);
  const [cx, cz] = f.at(mid, V + 0.13);
  solid.add(disc, "#f6f3ea", cx, cy, cz, 1, 0.06, 1, 0, 0, Math.PI / 2);
  disc.dispose();
  bx(DARK, mid - 0.02, mid + 0.02, cy - 0.02, cy + 0.27, V + 0.16, V + 0.175);
  bx(DARK, mid - 0.36, mid + 0.02, cy - 0.018, cy + 0.018, V + 0.16, V + 0.175);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const [du, dy] = [Math.sin(a) * 0.42, Math.cos(a) * 0.42];
    bx(DARK, mid + du - 0.018, mid + du + 0.018, cy + dy - 0.018, cy + dy + 0.018, V + 0.16, V + 0.17);
  }

  // ---- the two ends
  door("left", 3.2, 4.1, GREEN);
  win("left", 9.5, 12.5, 2.02, 2.6, 2);
  win("right", 4.0, 7.0, 2.02, 2.6, 2);
  win("right", 9.5, 12.5, 2.02, 2.6, 2);
}

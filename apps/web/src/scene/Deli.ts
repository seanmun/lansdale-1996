import type * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { DELI, houseFrame, type Facing } from "@lansdale/world";
import { prism, seeded } from "./TomsHouse";

/** What the section builder's mesh collectors offer; see Mesher and Lettering in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}
interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: Facing): void;
}

const STUCCO = "#b7b0a0";
const SPECKS = ["#aaa392", "#c2bbab", "#b0a997"];
const SHOP = "#d6d1c3";
const TRIM = "#fbfaf7";
const SILL = "#c9c5bc";
const SHINGLE = "#59635a";
const SNOW = "#f7fafd";
const GLASS = "#9fb6c9";
const RED = "#a3202e";
const BOARD = "#8c2f2b";

type Point = [number, number];
type Wall = "front" | "back" | "left" | "right";

/**
 * Giuliano's Deli, drawn whole from its outline. Positions are in the building's own frame (see
 * DELI): `u` along the 5th St wall from the left, `v` back from that wall, `y` up.
 */
export function deli(solid: Shapes, glow: Shapes, text: Writer, box: WorldBox): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "e");
  const D = DELI;
  const U = f.wide;
  const V = f.deep;
  const rnd = seeded(box.id);

  const bx = (m: Shapes, color: string, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number) => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    m.box(color, x, (y0 + y1) / 2, z, sx, y1 - y0, sz);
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
  /** One plane of roof from its eave up to its ridge: shingles, with the snow lying on them. */
  const roof = (along: "u" | "v", eave: Point, ridge: Point, from: number, to: number) => {
    const run = along === "u" ? alongU : alongV;
    const lift = (p: Point, by: number): Point => [p[0], p[1] + by];
    run(SHINGLE, [eave, ridge, lift(ridge, 0.12), lift(eave, 0.12)], from, to);
    const len = Math.hypot(ridge[0] - eave[0], ridge[1] - eave[1]);
    const edge: Point = [eave[0] + ((ridge[0] - eave[0]) * 0.1) / len, eave[1] + ((ridge[1] - eave[1]) * 0.1) / len];
    run(SNOW, [lift(edge, 0.12), lift(ridge, 0.12), lift(ridge, 0.3), lift(edge, 0.3)], from + 0.08, to - 0.08);
  };
  /** A box on a wall: `a` runs along it, `at` is where the wall stands, `out0..out1` how far it stands off. */
  const onWall = (m: Shapes, color: string, wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, out0: number, out1: number) => {
    const s = wall === "front" || wall === "left" ? -1 : 1;
    const lo = Math.min(at + s * out0, at + s * out1);
    const hi = Math.max(at + s * out0, at + s * out1);
    if (wall === "front" || wall === "back") bx(m, color, a0, a1, y0, y1, lo, hi);
    else bx(m, color, lo, hi, y0, y1, a0, a1);
  };
  const win = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, lit: number, panes = 1) => {
    onWall(solid, TRIM, wall, a0 - 0.1, a1 + 0.1, y0 - 0.1, y1 + 0.1, at, 0, 0.05);
    onWall(solid, SILL, wall, a0 - 0.16, a1 + 0.16, y0 - 0.17, y0 - 0.1, at, 0, 0.11);
    const glass = rnd() < lit ? glow : solid;
    const each = (a1 - a0 - (panes - 1) * 0.12) / panes;
    for (let i = 0; i < panes; i++) onWall(glass, GLASS, wall, a0 + i * (each + 0.12), a0 + i * (each + 0.12) + each, y0, y1, at, 0.05, 0.08);
  };
  /** Pebble-dash: patches a shade off the wall. */
  const specks = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number) => {
    const n = Math.round((a1 - a0) * (y1 - y0) * 0.9);
    for (let i = 0; i < n; i++) {
      const w = 0.3 + rnd() * 0.5;
      const h = 0.12 + rnd() * 0.2;
      const a = a0 + rnd() * Math.max(0, a1 - a0 - w);
      const y = y0 + rnd() * Math.max(0, y1 - y0 - h);
      onWall(solid, SPECKS[Math.floor(rnd() * SPECKS.length)]!, wall, a, a + w, y, y + h, at, 0, 0.012);
    }
  };
  /** White porch railing between two points along the front, standing on the deck. */
  const railing = (u0: number, v0: number, u1: number, v1: number) => {
    const base = D.deck;
    const len = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(1, Math.round(len / 0.16));
    for (const y of [base + D.railTop - 0.07, base + 0.1]) bx(solid, TRIM, Math.min(u0, u1) - 0.03, Math.max(u0, u1) + 0.03, y, y + 0.06, Math.min(v0, v1) - 0.03, Math.max(v0, v1) + 0.03);
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      const v = v0 + ((v1 - v0) * i) / n;
      bx(solid, TRIM, u - 0.02, u + 0.02, base + 0.1, base + D.railTop - 0.05, v - 0.02, v + 0.02);
    }
  };

  // ---- the house: its gable end on 5th St, the roof coming down to the top of the ground floor
  const m0 = D.shopEnd;
  const mc = (m0 + U) / 2;
  const half = (U - m0) / 2;
  const peak = D.eave + half * D.pitch;
  const over = 0.35;
  bx(solid, STUCCO, m0, U, 0, D.eave, 0, V);
  alongV(STUCCO, [[m0, D.eave], [U, D.eave], [mc, peak]], 0, V);
  roof("v", [m0 - over, D.eave - over * D.pitch], [mc, peak], -0.3, V + 0.3);
  roof("v", [U + over, D.eave - over * D.pitch], [mc, peak], -0.3, V + 0.3);
  specks("front", m0, U, 0, D.eave - 0.2, 0);
  specks("front", mc - half * 0.55, mc + half * 0.55, D.eave + 0.6, D.eave + half * D.pitch * 0.45, 0);
  // The pent roof across the wall, with the gutter along it.
  roof("u", [-0.75, D.eave - 0.2], [0, D.eave + 0.42], m0 - 0.1, U + 0.2);
  bx(solid, TRIM, m0 - 0.1, U + 0.2, D.eave - 0.27, D.eave - 0.17, -0.8, -0.68);
  // Upstairs, three windows side by side under the peak, and the vent above them.
  win("front", mc - 1.7, mc + 1.7, 4.45, 5.95, 0, 0.5, 3);
  onWall(solid, SILL, "front", mc - 0.28, mc + 0.28, peak - 1.75, peak - 1.1, 0, 0, 0.04);
  for (let y = peak - 1.68; y < peak - 1.15; y += 0.12) onWall(solid, "#9d998f", "front", mc - 0.24, mc + 0.24, y, y + 0.04, 0, 0.04, 0.05);

  // The red sign board; its lettering is painted separately (see DeliSign).
  onWall(solid, RED, "front", D.sign[0], D.sign[1], D.signY[0], D.signY[1], 0, 0, 0.06);
  // The Coke machine, and the vent in its red frame beside it.
  onWall(solid, "#c4161c", "front", D.coke[0], D.coke[1], 0, D.cokeTop, 0, 0, D.cokeOut);
  onWall(solid, "#17171a", "front", D.coke[0] + 0.62, D.coke[1] - 0.08, 0.55, 1.6, 0, D.cokeOut, D.cokeOut + 0.02);
  onWall(glow, "#f3ece0", "front", D.coke[0] + 0.08, D.coke[0] + 0.56, 0.3, 1.7, 0, D.cokeOut, D.cokeOut + 0.02);
  onWall(solid, SNOW, "front", D.coke[0], D.coke[1], D.cokeTop, D.cokeTop + 0.1, 0, 0, D.cokeOut - 0.03);
  onWall(solid, BOARD, "front", 12.25, 12.75, 0.75, 1.35, 0, 0, 0.05);
  onWall(solid, "#8b8d8e", "front", 12.3, 12.7, 0.8, 1.3, 0, 0.05, 0.07);
  // The long red planter at the foot of the wall, snowed in.
  onWall(solid, BOARD, "front", D.planter[0], D.planter[1], 0, D.planterTop, 0, 0, D.planterOut);
  onWall(solid, SNOW, "front", D.planter[0] + 0.06, D.planter[1] - 0.06, D.planterTop, D.planterTop + 0.1, 0, 0.04, D.planterOut - 0.06);
  // The bay window by the corner, under its own little roof, on two red brackets.
  const [b0, b1] = D.bay;
  const [by0, by1] = D.bayY;
  onWall(solid, "#c9c5b8", "front", b0, b1, by0 - 0.12, by1 + 0.12, 0, 0, D.bayOut);
  roof("u", [-D.bayOut - 0.15, by1 + 0.1], [0, by1 + 0.62], b0 - 0.12, b1 + 0.12);
  const bayLit = rnd() < 0.7 ? glow : solid;
  onWall(bayLit, GLASS, "front", b0 + 0.12, (b0 + b1) / 2 - 0.05, by0, by1, 0, D.bayOut, D.bayOut + 0.02);
  onWall(bayLit, GLASS, "front", (b0 + b1) / 2 + 0.05, b1 - 0.12, by0, by1, 0, D.bayOut, D.bayOut + 0.02);
  for (const u of [b0 + 0.15, b1 - 0.27]) onWall(solid, RED, "front", u, u + 0.12, by0 - 0.5, by0 - 0.12, 0, 0, 0.3);

  // The Chestnut side and the back.
  specks("right", 0.3, V - 0.3, 0, D.eave - 0.2, U);
  win("right", 1.2, 2.5, 1.1, 2.4, U, 0.5);
  win("right", 4.2, 5.5, 1.1, 2.4, U, 0.5);
  win("back", mc - 3.6, mc - 2.4, 1.1, 2.4, V, 0.5);
  win("back", mc + 2.2, mc + 3.4, 1.1, 2.4, V, 0.5);
  win("back", mc - 1.1, mc + 1.1, 4.45, 5.95, V, 0.4, 2);
  // A chimney on the ridge.
  bx(solid, "#7a5547", mc - 0.35, mc + 0.35, peak - 0.6, peak + 0.9, V - 2.2, V - 1.5);
  bx(solid, SNOW, mc - 0.38, mc + 0.38, peak + 0.9, peak + 1.0, V - 2.23, V - 1.47);

  // ---- the shop wing, and the porch along its front under one low roof
  const pd = D.porchDeep;
  const eave: Point = [-0.35, 2.55];
  const back: Point = [V + 0.2, 3.45];
  const slope = (back[1] - eave[1]) / (back[0] - eave[0]);
  const under = (v: number) => eave[1] + slope * (v - eave[0]) - 0.02;
  bx(solid, SHOP, 0, m0, 0, D.shopTop, pd, V);
  alongU(SHOP, [[pd, D.shopTop - 0.05], [V, D.shopTop - 0.05], [V, under(V)], [pd, under(pd)]], 0, m0);
  roof("u", eave, back, -0.25, m0);
  // Posts, and the board over them with what the shop sells.
  const posts = [0.1, 2.7, D.doorBay[0], D.doorBay[1], m0 - 0.15];
  for (const u of posts) bx(solid, TRIM, u - 0.07, u + 0.07, D.deck, 2.2, 0.03, 0.17);
  bx(solid, "#7d2323", 0, m0 - 0.05, 2.2, 2.55, 0, 0.14);
  const fascia = (words: string, u: number) => {
    const [x, z] = f.at(u, -0.01);
    text.write(words, x, 2.375, z, 0.2, "e");
  };
  fascia("HOAGIES - STEAKS - FRIES", 2.7);
  fascia("BREAKFAST - COFFEE - ICE CREAM - DAIRY", 7.3);
  railing(posts[0]!, 0.1, posts[2]!, 0.1);
  railing(posts[3]!, 0.1, posts[4]!, 0.1);
  railing(0.1, 0.1, 0.1, pd - 0.05);
  // The shop front: the door in the open bay, and windows with the lights on.
  const dc = (D.doorBay[0] + D.doorBay[1]) / 2;
  onWall(solid, TRIM, "front", dc - 0.6, dc + 0.6, D.deck, 2.25, pd, 0, 0.05);
  onWall(solid, "#8c2f2b", "front", dc - 0.48, dc + 0.48, D.deck, 2.15, pd, 0.05, 0.08);
  onWall(glow, GLASS, "front", dc - 0.34, dc + 0.34, 1.05, 2.0, pd, 0.08, 0.1);
  onWall(solid, "#b08d3c", "front", dc + 0.34, dc + 0.42, 1.05, 1.13, pd, 0.08, 0.13);
  win("front", 0.9, 2.4, 1.0, 2.1, pd, 1, 2);
  win("front", 3.2, 4.7, 1.0, 2.1, pd, 1, 2);
  win("front", 8.5, 10.0, 1.0, 2.1, pd, 1, 2);
  // A step down from the deck to the sidewalk, and the white ice chest by the door.
  bx(solid, "#a8a399", D.doorBay[0] + 0.3, D.doorBay[1] - 0.3, 0, D.deck / 2, -0.4, 0);
  bx(solid, "#eef0f1", 3.3, 4.6, D.deck, D.deck + 0.95, pd - 0.75, pd - 0.08);
  bx(solid, "#2f5fa8", 3.45, 4.45, D.deck + 0.35, D.deck + 0.75, pd - 0.77, pd - 0.75);
  // The far end of the wing, and its back.
  win("left", pd + 1.2, pd + 2.4, 1.1, 2.2, 0, 0.5);
  win("back", 2.5, 3.7, 1.1, 2.2, V, 0.5);
  onWall(solid, "#4a3a31", "back", 6.2, 7.1, 0, 2.05, V, 0, 0.05);
}

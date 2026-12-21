import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { TWIN, twinFrame, twinSteps } from "@lansdale/world";
import type { Bulbs } from "./Christmas";
import { prism, seeded } from "./TomsHouse";

/** What the section builder's mesh collectors offer; see Mesher in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}

const BRICK = "#a2553f";
const BRICKS = ["#94493a", "#ad5f47", "#9b4e38"];
const TRIM = "#f6f4ee";
const PLATE = "#1d2530";
const SILL = "#dedbd2";
const SIDING = "#e6e3da";
const SHINGLE = "#6a6b68";
const SNOW = "#f7fafd";
const GLASS = "#9fb6c9";
const DOOR = "#3d2f2a";

interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: "n" | "s" | "e" | "w"): void;
}

type Point = [number, number];
type P3 = [number, number, number];
type Wall = "front" | "back" | "left" | "right";

/** A flat piece with thickness: its top face, given corner by corner, and the same again `thick` lower. */
function slab(top: THREE.Vector3[], thick: number): THREE.BufferGeometry {
  const bottom = top.map((p) => new THREE.Vector3(p.x, p.y - thick, p.z));
  const centre = new THREE.Vector3();
  for (const p of [...top, ...bottom]) centre.addScaledVector(p, 1 / (top.length * 2));
  const position: number[] = [];
  const normal: number[] = [];
  const n = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const mid = new THREE.Vector3();
  // Each triangle faces away from the middle of the piece.
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(centre);
    const [p, q] = n.dot(mid) < 0 ? [c, b] : [b, c];
    if (n.dot(mid) < 0) n.negate();
    for (const v of [a, p, q]) {
      position.push(v.x, v.y, v.z);
      normal.push(n.x, n.y, n.z);
    }
  };
  for (let i = 1; i < top.length - 1; i++) {
    tri(top[0]!, top[i]!, top[i + 1]!);
    tri(bottom[0]!, bottom[i]!, bottom[i + 1]!);
  }
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    tri(top[i]!, top[j]!, bottom[j]!);
    tri(top[i]!, bottom[j]!, bottom[i]!);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setIndex(position.map((_, i) => i).slice(0, position.length / 3));
  return g;
}

function rectOf(box: WorldBox) {
  return { minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz };
}

/**
 * 122 and 124 E 4th St, drawn whole from the outline of the two halves. Positions are in the
 * house's own frame (see TWIN): `u` along the front from the left, `v` back from the front wall,
 * `y` up.
 */
export function twin(solid: Shapes, glow: Shapes, text: Writer, box: WorldBox): void {
  const f = twinFrame(rectOf(box));
  const T = TWIN;
  const U = f.wide;
  const V = f.deep;
  const BD = T.brickDeep;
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
  const lift = (p: Point, by: number): Point => [p[0], p[1] + by];
  /** One plane of roof from its eave up to its ridge: shingles, with the snow lying on them. */
  const roof = (along: "u" | "v", eave: Point, ridge: Point, from: number, to: number) => {
    const run = along === "u" ? alongU : alongV;
    run(SHINGLE, [eave, ridge, lift(ridge, 0.12), lift(eave, 0.12)], from, to);
    const len = Math.hypot(ridge[0] - eave[0], ridge[1] - eave[1]);
    const edge: Point = [eave[0] + ((ridge[0] - eave[0]) * 0.12) / len, eave[1] + ((ridge[1] - eave[1]) * 0.12) / len];
    run(SNOW, [lift(edge, 0.12), lift(ridge, 0.12), lift(ridge, 0.3), lift(edge, 0.3)], from + 0.1, to - 0.1);
  };
  /** A box on a wall: `a` runs along it, `at` is where the wall stands, `out0..out1` how far it stands off. */
  const onWall = (m: Shapes, color: string, wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, out0: number, out1: number) => {
    const s = wall === "front" || wall === "left" ? -1 : 1;
    const lo = Math.min(at + s * out0, at + s * out1);
    const hi = Math.max(at + s * out0, at + s * out1);
    if (wall === "front" || wall === "back") bx(m, color, a0, a1, y0, y1, lo, hi);
    else bx(m, color, lo, hi, y0, y1, a0, a1);
  };
  /** A sash window in white, with the low arch of brickwork these have over them. */
  const win = (wall: Wall, mid: number, wide: number, y0: number, y1: number, at: number, lit: number) => {
    const a0 = mid - wide / 2;
    const a1 = mid + wide / 2;
    onWall(solid, TRIM, wall, a0 - 0.09, a1 + 0.09, y0 - 0.09, y1 + 0.09, at, 0, 0.05);
    onWall(solid, TRIM, wall, a0 + 0.1, a1 - 0.1, y1 + 0.09, y1 + 0.17, at, 0, 0.05);
    onWall(solid, SILL, wall, a0 - 0.15, a1 + 0.15, y0 - 0.17, y0 - 0.09, at, 0, 0.11);
    const glass = rnd() < lit ? glow : solid;
    const half = (y0 + y1) / 2;
    onWall(glass, GLASS, wall, a0, a1, y0, half - 0.03, at, 0.05, 0.08);
    onWall(glass, GLASS, wall, a0, a1, half + 0.03, y1, at, 0.05, 0.08);
  };
  const door = (wall: Wall, mid: number, at: number) => {
    onWall(solid, TRIM, wall, mid - 0.58, mid + 0.58, T.deck, T.deck + 2.2, at, 0, 0.05);
    onWall(solid, DOOR, wall, mid - 0.46, mid + 0.46, T.deck, T.deck + 2.08, at, 0.05, 0.08);
    onWall(rnd() < 0.6 ? glow : solid, GLASS, wall, mid - 0.3, mid + 0.3, T.deck + 1.2, T.deck + 1.9, at, 0.08, 0.1);
  };
  /** Bricks a shade off their neighbours, so the wall is not one flat colour. */
  const bricks = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number) => {
    const n = Math.round((a1 - a0) * (y1 - y0) * 0.55);
    for (let i = 0; i < n; i++) {
      const w = 0.25 + rnd() * 0.5;
      const a = a0 + rnd() * Math.max(0, a1 - a0 - w);
      const y = y0 + Math.floor((rnd() * (y1 - y0 - 0.1)) / 0.09) * 0.09;
      onWall(solid, BRICKS[Math.floor(rnd() * BRICKS.length)]!, wall, a, a + w, y, y + 0.08, at, 0, 0.012);
    }
  };

  // ---- the brick: one big gable to the street, and a gable out to each side further back
  const mc = U / 2;
  const peak = T.eave + mc * T.pitch;
  const over = 0.38;
  const [c0, c1] = T.cross;
  const cm = (c0 + c1) / 2;
  const cHalf = (c1 - c0) / 2;
  const cPeak = peak - T.crossDrop;
  const cPitch = (cPeak - T.eave) / cHalf;
  bx(solid, BRICK, 0, U, 0, T.eave, 0, BD);
  alongV(BRICK, [[0, T.eave], [U, T.eave], [mc, peak]], 0, BD);
  alongU(BRICK, [[c0, T.eave], [c1, T.eave], [cm, cPeak]], 0, U);
  roof("v", [-over, T.eave - over * T.pitch], [mc, peak], -0.4, BD + 0.4);
  roof("v", [U + over, T.eave - over * T.pitch], [mc, peak], -0.4, BD + 0.4);
  roof("u", [c0 - over, T.eave - over * cPitch], [cm, cPeak], -0.4, U + 0.4);
  roof("u", [c1 + over, T.eave - over * cPitch], [cm, cPeak], -0.4, U + 0.4);
  // White boards up the edge of every gable.
  const rake = 0.2;
  for (const [v0, v1] of [[-0.42, -0.34], [BD + 0.34, BD + 0.42]] as Point[]) {
    alongV(TRIM, [[-over, T.eave - over * T.pitch], [mc, peak], [mc, peak - rake], [-over, T.eave - over * T.pitch - rake]], v0, v1);
    alongV(TRIM, [[U + over, T.eave - over * T.pitch], [mc, peak], [mc, peak - rake], [U + over, T.eave - over * T.pitch - rake]], v0, v1);
  }
  for (const [u0, u1] of [[-0.42, -0.34], [U + 0.34, U + 0.42]] as Point[]) {
    alongU(TRIM, [[c0 - over, T.eave - over * cPitch], [cm, cPeak], [cm, cPeak - rake], [c0 - over, T.eave - over * cPitch - rake]], u0, u1);
    alongU(TRIM, [[c1 + over, T.eave - over * cPitch], [cm, cPeak], [cm, cPeak - rake], [c1 + over, T.eave - over * cPitch - rake]], u0, u1);
  }

  // The front: two windows under the porch, two above it, two small ones in the gable.
  const ground: Point = [T.deck + 0.85, T.deck + 2.4];
  const upper: Point = [4.5, 6.0];
  const attic: Point = [7.25, 8.35];
  bricks("front", 0.1, U - 0.1, T.roofHigh + 0.2, T.eave, 0);
  bricks("front", mc - 3, mc + 3, T.eave, T.eave + 2.4, 0);
  for (const u of [3.4, U - 3.4]) {
    win("front", u, 0.95, ground[0], ground[1], 0, 0.7);
    win("front", u, 0.95, upper[0], upper[1], 0, 0.5);
  }
  for (const u of [mc - 1.25, mc + 1.25]) win("front", u, 0.8, attic[0], attic[1], 0, 0.3);

  // Each side: the door at the back of the porch, and windows up the wall and in the side gable.
  for (const [wall, at] of [["left", 0], ["right", U]] as [Wall, number][]) {
    bricks(wall, 0.2, BD - 0.2, T.roofHigh + 0.2, T.eave, at);
    bricks(wall, T.porchBack + 0.3, BD - 0.2, 0.2, T.roofHigh, at);
    bricks(wall, cm - 2, cm + 2, T.eave, T.eave + 2, at);
    win(wall, 2.2, 0.9, ground[0], ground[1], at, 0.6);
    door(wall, 5.9, at);
    for (const v of [1.7, 3.9, cm - 1.5, cm + 1.5]) win(wall, v, 0.9, upper[0], upper[1], at, 0.5);
    for (const v of [cm - 1.5, cm + 1.5]) win(wall, v, 0.9, 1.5, 3.05, at, 0.6);
    for (const v of [cm - 0.95, cm + 0.95]) win(wall, v, 0.75, attic[0], attic[1], at, 0.3);
    // The downspout where the side gable begins.
    onWall(solid, TRIM, wall, c0 - 0.35, c0 - 0.25, 0.1, T.eave - 0.1, at, 0, 0.1);
  }
  // The back gable, over the low wing.
  for (const u of [3.4, U - 3.4]) win("back", u, 0.95, upper[0], upper[1], BD, 0.5);
  win("back", mc, 0.8, attic[0], attic[1], BD, 0.3);

  // ---- the low white wing on the back, under a roof that leans on the brick
  const r0 = T.rearInset;
  const r1 = U - T.rearInset;
  bx(solid, SIDING, r0, r1, 0, T.rearTop, BD, V);
  roof("u", [V + 0.3, T.rearTop - 0.05], [BD, T.rearTop + 1.1], r0 - 0.25, r1 + 0.25);
  alongU(SIDING, [[BD, T.rearTop], [V, T.rearTop], [BD, T.rearTop + 1.05]], r0, r1);
  onWall(solid, TRIM, "back", mc - 2.6, mc - 1.6, 0, 2.1, V, 0, 0.05);
  onWall(solid, DOOR, "back", mc - 2.5, mc - 1.7, 0, 2.0, V, 0.05, 0.08);
  win("back", mc + 1.8, 0.9, 1.1, 2.3, V, 0.6);
  win("left", (BD + V) / 2, 0.9, 1.1, 2.3, r0, 0.5);
  win("right", (BD + V) / 2, 0.9, 1.1, 2.3, r1, 0.5);

  // ---- the porch: across the front and back along both sides, under one hipped roof
  const pf = T.porchFront;
  const ps = T.porchSide;
  const pb = T.porchBack;
  const ro = T.roofOver;
  const at3 = (u: number, y: number, v: number) => {
    const [x, z] = f.at(u, v);
    return new THREE.Vector3(x, y, z);
  };
  const plane = (corners: P3[]) => {
    const pts = corners.map(([u, y, v]) => at3(u, y, v));
    const shingles = slab(pts, 0.1);
    solid.add(shingles, SHINGLE, 0, 0, 0, 1, 1, 1);
    shingles.dispose();
    // Snow on it, drawn back a little from the gutter.
    const edge = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().lerp(b, 0.07).setY(a.y + (b.y - a.y) * 0.07 + 0.16);
    const snow = slab([edge(pts[0]!, pts[3]!), edge(pts[1]!, pts[2]!), pts[2]!.clone().setY(pts[2]!.y + 0.16), pts[3]!.clone().setY(pts[3]!.y + 0.16)], 0.16);
    solid.add(snow, SNOW, 0, 0, 0, 1, 1, 1);
    snow.dispose();
  };
  const lo = T.roofLow;
  const hi = T.roofHigh;
  // Each plane: the two corners at the gutter, then the two at the wall.
  plane([[-ps - ro, lo, -pf - ro], [U + ps + ro, lo, -pf - ro], [U, hi, 0], [0, hi, 0]]);
  plane([[-ps - ro, lo, pb + ro], [-ps - ro, lo, -pf - ro], [0, hi, 0], [0, hi, pb + ro]]);
  plane([[U + ps + ro, lo, -pf - ro], [U + ps + ro, lo, pb + ro], [U, hi, pb + ro], [U, hi, 0]]);
  // The white board under the gutter, and the porch ceiling.
  const beam: Point = [lo - 0.3, lo - 0.06];
  bx(solid, TRIM, -ps - 0.05, U + ps + 0.05, beam[0], beam[1], -pf - 0.05, -pf + 0.13);
  bx(solid, TRIM, -ps - 0.05, -ps + 0.13, beam[0], beam[1], -pf, pb);
  bx(solid, TRIM, U + ps - 0.13, U + ps + 0.05, beam[0], beam[1], -pf, pb);
  bx(solid, TRIM, -ps, 0, beam[0], beam[1], pb - 0.1, pb + 0.05);
  bx(solid, TRIM, U, U + ps, beam[0], beam[1], pb - 0.1, pb + 0.05);
  bx(solid, "#e9e6de", -ps, U + ps, beam[1] - 0.02, beam[1] + 0.02, -pf, 0);
  bx(solid, "#e9e6de", -ps, 0, beam[1] - 0.02, beam[1] + 0.02, 0, pb);
  bx(solid, "#e9e6de", U, U + ps, beam[1] - 0.02, beam[1] + 0.02, 0, pb);
  // Each half's number on the board over its side of the porch.
  for (const [i, address] of T.addresses.entries()) {
    const u = i === 0 ? U * 0.25 : U * 0.75;
    const y = (beam[0] + beam[1]) / 2;
    bx(solid, PLATE, u - 0.26, u + 0.26, y - 0.13, y + 0.13, -pf - 0.09, -pf - 0.05);
    const [x, z] = f.at(u, -pf - 0.1);
    text.write(address.split(" ")[0]!, x, y, z, 0.19, "e");
  }
  // Round white columns: six across the front, three more down each side.
  const post = (u: number, v: number) => {
    bx(solid, TRIM, u - 0.09, u + 0.09, T.deck, beam[0], v - 0.09, v + 0.09);
    bx(solid, TRIM, u - 0.13, u + 0.13, T.deck, T.deck + 0.12, v - 0.13, v + 0.13);
    bx(solid, TRIM, u - 0.13, u + 0.13, beam[0] - 0.1, beam[0], v - 0.13, v + 0.13);
  };
  const inL = -ps + 0.12;
  const inR = U + ps - 0.12;
  const inF = -pf + 0.12;
  const front = [0, 1, 2, 3, 4, 5].map((i) => inL + ((inR - inL) * i) / 5);
  for (const u of front) post(u, inF);
  const side = [1, 2, 3].map((i) => inF + ((pb - 0.12 - inF) * i) / 3);
  for (const v of side) {
    post(inL, v);
    post(inR, v);
  }
  // White lattice round the foot of the deck.
  const skirt = (u0: number, u1: number, v0: number, v1: number) => bx(solid, "#e2dfd6", u0, u1, 0.02, T.deck - 0.08, v0, v1);
  const steps = twinSteps(U);
  skirt(steps[0]![1], steps[1]![0], -pf - 0.03, -pf);
  skirt(-ps - 0.03, -ps, -pf, pb);
  skirt(U + ps, U + ps + 0.03, -pf, pb);
  // The railing: 122's half of the front, and both sides. 124's half of the front is open.
  const railing = (u0: number, v0: number, u1: number, v1: number) => {
    const base = T.deck;
    const len = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(1, Math.round(len / 0.15));
    for (const y of [base + T.railTop - 0.07, base + 0.1]) bx(solid, TRIM, Math.min(u0, u1) - 0.03, Math.max(u0, u1) + 0.03, y, y + 0.06, Math.min(v0, v1) - 0.03, Math.max(v0, v1) + 0.03);
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      const v = v0 + ((v1 - v0) * i) / n;
      bx(solid, TRIM, u - 0.02, u + 0.02, base + 0.1, base + T.railTop - 0.05, v - 0.02, v + 0.02);
    }
  };
  railing(mc, -pf, steps[1]![0], -pf);
  railing(U + ps, -pf, U + ps, pb);
  railing(-ps, -pf, -ps, pb);
  // A white post at the foot of each flight of steps, either side.
  for (const [u0, u1] of steps) {
    for (const u of [u0, u1]) bx(solid, TRIM, u - 0.05, u + 0.05, 0, 0.95, -pf - 2 * T.stepDeep - 0.1, -pf - 2 * T.stepDeep);
  }
}

/** White lights along the porch gutter, round all three sides. */
export function twinLights(bulbs: Bulbs, box: WorldBox): void {
  const f = twinFrame(rectOf(box));
  const T = TWIN;
  const p = (u: number, v: number): P3 => {
    const [x, z] = f.at(u, v);
    return [x, T.roofLow - 0.02, z];
  };
  const out = T.roofOver + 0.06;
  const l = -T.porchSide - out;
  const r = f.wide + T.porchSide + out;
  const front = -T.porchFront - out;
  bulbs.path("white", [p(l, T.porchBack), p(l, front), p(r, front), p(r, T.porchBack)]);
}

import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { FAIRVIEW, fairviewDoor, DELI, TOM_HOUSE, houseFrame, type Facing, type Strand, type Trim } from "@lansdale/world";
import { seeded } from "./TomsHouse";

/**
 * Christmas lights. Every bulb in a section of town is one point in a single cloud, so a whole
 * street of them costs one draw; none of them casts real light.
 */

type P3 = [number, number, number];

const WHITE = new THREE.Color("#fff0c2");
const MULTI = [new THREE.Color("#ff2a1c"), new THREE.Color("#1fd44f"), WHITE];
/** Metres between bulbs on a string. */
const GAP = 0.3;

export class Bulbs {
  elevation=0;
  private positions: number[] = [];
  private colors: number[] = [];
  private count = 0;

  dot(strand: Strand, x: number, y: number, z: number): void {
    const c = strand === "white" ? WHITE : MULTI[this.count % MULTI.length]!;
    this.count++;
    this.positions.push(x, y+this.elevation, z);
    this.colors.push(c.r, c.g, c.b);
  }

  /** A string from one point to another. */
  run(strand: Strand, a: P3, b: P3, gap = GAP): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.round(len / gap));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.dot(strand, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    }
  }

  /** One string through several points. */
  path(strand: Strand, points: P3[], gap = GAP): void {
    for (let i = 1; i < points.length; i++) this.run(strand, points[i - 1]!, points[i]!, gap);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.positions.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    return g;
  }
}

const OUT: Record<Facing, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/** A point by metres along a box's front wall (world +X or +Z), height, and metres out from that wall. */
function frontOf(box: WorldBox, face: Facing): (along: number, y: number, out: number) => P3 {
  const [ox, oz] = OUT[face];
  const wall = oz !== 0 ? box.hz : box.hx;
  return oz !== 0 ? (along, y, out) => [box.x + along, y, box.z + oz * (wall + out)] : (along, y, out) => [box.x + ox * (wall + out), y, box.z + along];
}

export interface HouseShape {
  face: Facing;
  /** Height of the front wall. */
  h: number;
  /** "flat": brick to a parapet. "strip": a row home with a band of shingles along its roofline. "pitched": a hipped roof. */
  roof: "flat" | "strip" | "pitched";
  /** How far the hipped roof rises, and how far its eaves overhang. */
  rise: number;
  /** How far the ground floor is above the street. */
  up: number;
  /** Side walls with open air beside them. */
  open: Facing[];
  /** Width and height of each front window, or null where they are not the usual pair. */
  window: [number, number] | null;
}

/** The lights on a house itself: along the roofline, up the hips, round the front windows. */
export function houseLights(bulbs: Bulbs, box: WorldBox, trim: Trim, s: HouseShape): void {
  const at = frontOf(box, s.face);
  const alongX = s.face === "n" || s.face === "s";
  const width = alongX ? box.hx : box.hz;
  const depth = (alongX ? box.hz : box.hx) * 2;
  if (trim.roof) {
    if (s.roof === "flat") bulbs.run(trim.strand, at(-width + 0.1, s.h - 0.24, 0.12), at(width - 0.1, s.h - 0.24, 0.12));
    else if (s.roof === "strip") bulbs.run(trim.strand, at(-width + 0.2, s.h - 0.92, 0.24), at(width - 0.2, s.h - 0.92, 0.24));
    else {
      const e = width + 0.52;
      const y = s.h + 0.05;
      bulbs.run(trim.strand, at(-e, y, 0.54), at(e, y, 0.54));
      for (const side of s.open) {
        // +along is east on a house that faces north or south, and south on one that faces east or west.
        const end = side === "e" || side === "s" ? e : -e;
        bulbs.run(trim.strand, at(end, y, 0.54), at(end, y, -depth - 0.54));
      }
      if (trim.hips) for (const end of [-e, e]) bulbs.run(trim.strand, at(end, y, 0.54), at(0, s.h + s.rise + 0.05, -depth / 2));
    }
  }
  if (trim.windows && s.window) {
    const [w, tall] = s.window;
    const fv = FAIRVIEW.get(box.id);
    const centers = fv === undefined ? [-0.6*width,0.6*width] : [-Math.sign(fairviewDoor(fv))*0.72];
    for (const c of centers) {
      const y = s.up + (fv === undefined ? 1.9 : 1.25);
      const a = c - w / 2 - 0.08;
      const b = c + w / 2 + 0.08;
      bulbs.path(trim.strand, [at(a, y - tall / 2 - 0.08, 0.13), at(a, y + tall / 2 + 0.08, 0.13), at(b, y + tall / 2 + 0.08, 0.13), at(b, y - tall / 2 - 0.08, 0.13), at(a, y - tall / 2 - 0.08, 0.13)], 0.26);
    }
  }
}

/** How high a porch roof is above its deck; see `porch` in World.tsx. */
const PORCH_CLEAR = 2.35;

/** The lights on a front porch: along the edge of its roof, and along the rail. */
export function porchLights(bulbs: Bulbs, box: WorldBox, face: Facing, trim: Trim): void {
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const top = box.y + box.hy;
  const width = (alongX ? box.hx : box.hz) * 2;
  const depth = (alongX ? box.hz : box.hx) * 2;
  const at = (along: number, y: number, out: number): P3 => [alongX ? box.x + along : box.x + ox * out, y, alongX ? box.z + oz * out : box.z + along];
  if (trim.porch) bulbs.run(trim.strand, at(-width / 2 - 0.1, top + PORCH_CLEAR + 0.05, depth / 2 + 0.38), at(width / 2 + 0.1, top + PORCH_CLEAR + 0.05, depth / 2 + 0.38));
  if (!trim.rail) return;
  // The same bays and opening as the rail itself.
  const raised = box.variant?.startsWith("porch-hi") ?? false;
  const bays = Math.max(1, 2 * Math.round((width / 2.6 - 1) / 2) + 1);
  const span = width - 0.16;
  const gap = raised ? Math.min(0.7, span / 2) : span / bays / 2;
  if (bays === 1 && !raised) return;
  const fv = FAIRVIEW.get(box.id);
  const entry = fv === undefined ? 0 : fairviewDoor(fv);
  for (const [from, to] of [[-span / 2, entry-gap], [entry+gap, span / 2]] as const) {
    if (to - from > 0.3) bulbs.run(trim.strand, at(from, top + 0.93, depth / 2 - 0.02), at(to, top + 0.93, depth / 2 - 0.02));
  }
}

/** Tom's house: white lights up both gables and along every eave that faces the street. */
export function tomsLights(bulbs: Bulbs, box: WorldBox): void {
  const face = (/-(n|s|e|w)$/.exec(box.variant ?? "")?.[1] ?? "s") as Facing;
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, face);
  const T = TOM_HOUSE;
  const pitch = 0.93;
  const p = (u: number, y: number, v: number): P3 => {
    const [x, z] = f.at(u, v);
    return [x, y, z];
  };
  const g0 = T.wingEnd;
  const g1 = T.gableEnd;
  const gc = (g0 + g1) / 2;
  const peak = T.eave + ((g1 - g0) / 2) * pitch;
  const low = T.eave - 0.35 * pitch + 0.08;
  bulbs.path("white", [p(g0 - 0.35, low, -0.36), p(gc, peak + 0.08, -0.36), p(g1 + 0.35, low, -0.36)]);
  // The second gable: only the half that shows beside the first.
  const r1 = T.rearEnd;
  bulbs.run("white", p(g1 + 0.6, T.eave + (r1 - g1 - 0.6) * pitch + 0.08, T.rearFront - 0.36), p(r1 + 0.35, low, T.rearFront - 0.36));
  bulbs.run("white", p(-0.3, T.deck + 2.4, -0.4), p(g0 - 0.4, T.deck + 2.4, -0.4));
  bulbs.run("white", p(g1 + 0.4, T.patio + 2.55, -0.4), p(r1 + 0.3, T.patio + 2.55, -0.4));
  bulbs.run("white", p(gc - T.bayHalf - 0.25, 2.88, -T.bayOut - 0.35), p(gc + T.bayHalf + 0.25, 2.88, -T.bayOut - 0.35));
}

/** Giuliano's: coloured lights up the gable, along the pent roof and along the shop's porch. */
export function deliLights(bulbs: Bulbs, box: WorldBox): void {
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, "e");
  const D = DELI;
  const p = (u: number, y: number, v: number): P3 => {
    const [x, z] = f.at(u, v);
    return [x, y, z];
  };
  const m0 = D.shopEnd;
  const U = f.wide;
  const mc = (m0 + U) / 2;
  const peak = D.eave + ((U - m0) / 2) * D.pitch;
  // The rakes start above the pent roof that crosses the wall.
  const foot = 0.75;
  bulbs.path("multi", [p(m0 + foot, D.eave + foot * D.pitch + 0.08, -0.36), p(mc, peak + 0.08, -0.36), p(U - foot, D.eave + foot * D.pitch + 0.08, -0.36)]);
  bulbs.run("multi", p(m0 - 0.1, D.eave - 0.22, -0.86), p(U + 0.2, D.eave - 0.22, -0.86));
  bulbs.run("multi", p(-0.25, 2.6, -0.4), p(m0 - 0.2, 2.6, -0.4));
}

// ------------------------------------------------------------ lawn figures

interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}

const TUBE = new THREE.CylinderGeometry(1, 1, 1, 12);
const BALL = new THREE.SphereGeometry(1, 10, 7);
const CONE = new THREE.ConeGeometry(1, 1, 10);
const POOL = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const FRAME = "#eeebe2";

/**
 * A reindeer of white wire wound with white lights. `solid` takes its frame, `bulbs` its lights and
 * `pools` the glow it throws on the snow.
 */
export function lightDeer(solid: Shapes, bulbs: Bulbs, pools: Shapes, box: WorldBox): void {
  const face = (/-(n|s|e|w)$/.exec(box.variant ?? "")?.[1] ?? "s") as Facing;
  const alongX = face === "n" || face === "s";
  const [ox, oz] = OUT[face];
  // It stands side-on to the street, looking one way or the other along it.
  const dir = seeded(box.id)() < 0.5 ? 1 : -1;
  const base = box.y - box.hy;
  /** By metres toward its head, height above the ground, and metres toward the street. */
  const p = (a: number, y: number, c: number): P3 => (alongX ? [box.x + dir * a, base + y, box.z + oz * c] : [box.x + ox * c, base + y, box.z + dir * a]);
  const bar = (a: number, y: number, c: number, la: number, tall: number, lc: number) => {
    const [x, yy, z] = p(a, y, c);
    solid.box(FRAME, x, yy, z, alongX ? la : lc, tall, alongX ? lc : la);
  };
  bar(-0.05, 0.78, 0, 0.72, 0.26, 0.2);
  for (const a of [-0.34, 0.24]) for (const c of [-0.07, 0.07]) bar(a, 0.33, c, 0.05, 0.66, 0.05);
  bar(0.3, 1.0, 0, 0.11, 0.34, 0.11);
  bar(0.4, 1.2, 0, 0.3, 0.13, 0.12);
  bar(-0.43, 0.9, 0, 0.06, 0.12, 0.06);
  for (const c of [-0.06, 0.06]) {
    bar(0.3, 1.42, c, 0.035, 0.32, 0.035);
    bar(0.38, 1.47, c, 0.14, 0.03, 0.03);
    bar(0.22, 1.38, c, 0.14, 0.03, 0.03);
  }
  const gap = 0.2;
  for (const c of [-0.11, 0.11]) {
    bulbs.run("white", p(-0.41, 0.92, c), p(0.31, 0.92, c), gap);
    bulbs.run("white", p(-0.41, 0.65, c), p(0.31, 0.65, c), gap);
    for (const a of [-0.34, 0.24]) bulbs.run("white", p(a, 0.08, c), p(a, 0.62, c), gap);
    bulbs.run("white", p(0.3, 0.95, c * 0.6), p(0.3, 1.14, c * 0.6), gap);
    bulbs.run("white", p(0.27, 1.21, c * 0.65), p(0.57, 1.21, c * 0.65), gap);
    bulbs.run("white", p(0.3, 1.3, c * 0.75), p(0.3, 1.6, c * 0.75), gap);
    bulbs.dot("white", ...p(0.45, 1.49, c * 0.75));
    bulbs.dot("white", ...p(0.15, 1.4, c * 0.75));
  }
  pools.add(POOL, "#fff0c2", box.x, base + 0.3, box.z, 3.6, 1, 3.6);
}

const SUIT = "#d81f2a";
const FUR = "#fbf8f0";
const SKIN = "#f3c7a6";
const COAL = "#1c1a1a";

/** A moulded plastic Santa with a bulb inside: all of him goes to `lit`, which glows after dark. */
export function plasticSanta(lit: Shapes, pools: Shapes, box: WorldBox): void {
  const face = (/-(n|s|e|w)$/.exec(box.variant ?? "")?.[1] ?? "s") as Facing;
  const [ox, oz] = OUT[face];
  const base = box.y - box.hy;
  const x = box.x;
  const z = box.z;
  /** Metres toward the street, and to his left. */
  const off = (front: number, left: number): [number, number] => [x + ox * front - oz * left, z + oz * front + ox * left];
  lit.add(TUBE, COAL, x, base + 0.07, z, 0.21, 0.14, 0.21);
  lit.add(TUBE, SUIT, x, base + 0.42, z, 0.235, 0.56, 0.235);
  lit.add(BALL, SUIT, x, base + 0.5, z, 0.25, 0.22, 0.25);
  lit.add(TUBE, FUR, x, base + 0.17, z, 0.25, 0.08, 0.25);
  lit.add(TUBE, COAL, x, base + 0.44, z, 0.255, 0.07, 0.255);
  const [bx, bz] = off(0.25, 0);
  lit.box("#e2b93f", bx, base + 0.44, bz, 0.09, 0.09, 0.09);
  // The fur down the front of the coat, and an arm at each side with a white cuff and a black mitten.
  const [fx, fz] = off(0.225, 0);
  lit.box(FUR, fx, base + 0.3, fz, ox ? 0.04 : 0.07, 0.2, ox ? 0.07 : 0.04);
  for (const side of [-1, 1]) {
    const [ax, az] = off(0.04, side * 0.25);
    lit.add(BALL, SUIT, ax, base + 0.5, az, 0.08, 0.17, 0.08);
    lit.add(BALL, FUR, ax, base + 0.36, az, 0.075, 0.04, 0.075);
    lit.add(BALL, COAL, ax, base + 0.31, az, 0.06, 0.05, 0.06);
  }
  lit.add(BALL, SKIN, x, base + 0.83, z, 0.15, 0.15, 0.15);
  const [wx, wz] = off(0.07, 0);
  lit.add(BALL, FUR, wx, base + 0.74, wz, 0.15, 0.14, 0.13);
  const [nx, nz] = off(0.15, 0);
  lit.add(BALL, "#e58f86", nx, base + 0.84, nz, 0.03, 0.03, 0.03);
  for (const side of [-1, 1]) {
    const [ex, ez] = off(0.135, side * 0.055);
    lit.add(BALL, COAL, ex, base + 0.89, ez, 0.018, 0.022, 0.018);
  }
  lit.add(TUBE, FUR, x, base + 0.94, z, 0.16, 0.07, 0.16);
  lit.add(CONE, SUIT, x, base + 1.1, z, 0.145, 0.27, 0.145);
  lit.add(BALL, FUR, x, base + 1.24, z, 0.05, 0.05, 0.05);
  pools.add(POOL, "#ff8d6a", x, base + 0.3, z, 3, 1, 3);
}

// ---------------------------------------------------------------- materials

function discTexture(soft: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(soft ? 0.25 : 0.7, soft ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,1)");
  g.addColorStop(soft ? 1 : 0.85, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export interface LightMaterials {
  bulb: THREE.PointsMaterial;
  halo: THREE.PointsMaterial;
  lit: THREE.MeshStandardMaterial;
  pool: THREE.MeshBasicMaterial;
  /** Call every frame with how dark it is, 0 to 1. */
  set(night: number): void;
  dispose(): void;
}

export function lightMaterials(): LightMaterials {
  const hard = discTexture(false);
  const soft = discTexture(true);
  const bulb = new THREE.PointsMaterial({ size: 0.15, vertexColors: true, map: hard, alphaTest: 0.5, sizeAttenuation: true, toneMapped: false });
  // A bulb far down the street still shows as a speck, instead of flickering in and out between pixels.
  bulb.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <logdepthbuf_vertex>", "gl_PointSize = max(gl_PointSize, 2.0);\n#include <logdepthbuf_vertex>");
  };
  const halo = new THREE.PointsMaterial({ size: 0.5, vertexColors: true, map: soft, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  // Plastic lit from inside: it glows in its own colours.
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: "#ffffff", emissiveIntensity: 0.1 });
  lit.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;");
  };
  const pool = new THREE.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  return {
    bulb,
    halo,
    lit,
    pool,
    set(night) {
      // Switched on as it gets dark; by day the bulbs are there to see, but dull.
      bulb.color.setScalar(0.5 + 0.5 * night);
      halo.opacity = 0.5 * night;
      halo.visible = night > 0.01;
      lit.emissiveIntensity = 0.1 + 0.85 * night;
      pool.opacity = 0.85 * night;
      pool.visible = night > 0.01;
    },
    dispose() {
      hard.dispose();
      soft.dispose();
      for (const m of [bulb, halo, lit, pool]) m.dispose();
    },
  };
}

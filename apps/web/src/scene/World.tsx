import { furnishPorch, porchMaterial } from "./porchRoom";
import { alleyMaterial, alleyMesh } from "./alley";
import { updateEaves } from "./SnowResponse";
import { snowNoise, settledSnow, fairviewField } from "@lansdale/shared";
import { makeWindowAtlas, windowGlass } from "./windowGlass";
import { JASON_ENTRY, cornerSteps, cornerPoint, fourthStair, fourthWalk } from "@lansdale/world";
import { ParishSign } from "./ParishSign";
import { HOME_OF, stStans } from "@lansdale/world";
import { ChimneySmoke } from "./ChimneySmoke";
import { Homeowner, type Reaction, type Entry } from "./Homeowner";
import { sfx } from "../game/audio";
import { porchChance } from "../game/visitors";
import { homeLights } from "../game/sun";
import { viewDistance } from "./renderQuality";
import { vehicleBody } from "./vehicleBody";
import { curbBanks, roadMaterial, roadSurface, type StreetPiece } from "./winterRoad";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Rect, WorldBox, WorldManifest } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { isLamp } from "./Lamps";
import { HockeyNet, Prop, SnowPile } from "./Props";
import { daylight } from "./Sky";
import { fieldstoneMaterial, isBrick, wallGeometry, wallMaterial } from "./houseWalls";
import { SnowGround } from "./Snow";
import { FAIRVIEW, fairviewDoor, christmasTrim } from "@lansdale/world";
import { tomsHouse } from "./TomsHouse";
import { deli } from "./Deli";
import { sonsOfItaly } from "./SonsOfItaly";
import { poolHouse } from "./PoolHouse";
import { poolGarage, snackStand } from "./PoolGrounds";
import { twin, twinLights } from "./Twin";
import { Bulbs, deliLights, houseLights, lightDeer, lightMaterials, plasticSanta, porchLights, tomsLights, type LightMaterials } from "./Christmas";

const SNOW_COLOR = "#f7fafd";
/** Streets lie under a thin layer of packed snow, with slush where the tyres run. */
export const ROAD_SNOW = "#d6dde5";
const TRUNK = "#4f4138";

/** The world is cut into square sections; only those near the player are built and drawn. */
const SECTION = 96;
const LOAD_RADIUS = viewDistance + 50;
const KEEP_RADIUS = LOAD_RADIUS + 50;

// ------------------------------------------------------------------ meshing

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const ROOF = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4);
const SNOW_CLUMP = new THREE.SphereGeometry(0.95, 7, 5);
const DISC = new THREE.CylinderGeometry(1, 1, 1, 20);
/** A triangular prism one unit wide, tall and long, its ridge along Z: a gable. */
const GABLE = (() => {
  const g = new THREE.CylinderGeometry(2 / 3, 2 / 3, 1, 3).rotateX(-Math.PI / 2).scale(Math.sqrt(3) / 2, 1, 1).translate(0, -1 / 6, 0).toNonIndexed();
  g.computeVertexNormals();
  // Indexed like every other shape here, so they merge into one mesh.
  g.setIndex([...Array(g.attributes.position!.count).keys()]);
  return g;
})();

const colors = new Map<string, THREE.Color>();
function colorOf(hex: string): THREE.Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, (c = new THREE.Color(hex)));
  return c;
}

const m4 = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();
const euler = new THREE.Euler();

/** Every window pane is this colour, which is how the mesher knows a pane when it is given one. */
const GLASS = "#9fb6c9";
const BROKEN = "#10151c";
const SHARD = "#c3d3df";

/** One pane of glass as it was drawn: enough to tell whether a snowball struck it, and to draw it broken. */
interface Pane {
  home?: string;
  cutoff: number;
  tvEnd: number;
  shape: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  inverse: THREE.Matrix4;
  /** The shape's own bounds, before the matrix. */
  min: THREE.Vector3;
  max: THREE.Vector3;
  scale: THREE.Vector3;
  /** 0, 1 or 2: the axis the pane is thin along. */
  thin: number;
  x: number;
  y: number;
  z: number;
}

/** Collects many small coloured shapes and merges them into one mesh's geometry. */
class Mesher {
  elevation=0;
  readonly flues: THREE.Vector3[] = [];
  readonly entries = new Map<string, Entry>();
  home?: string;
  constructor(public bedtime?: ReturnType<typeof homeLights> | null, private room = false) {}

  private finishPart(g: THREE.BufferGeometry, color: string, y: number) {
    // Only the glow batch carries schedules. 241 keeps exterior fixtures on.
    if (this.bedtime !== undefined) {
      const home = this.room || color === GLASS ? this.bedtime : null;
      // Raised row-house first floors reach 3.65 m. Upper panes start around 4.4 m.
      const lower = y < 4;
      const cutoff = home ? (lower ? home.downstairs : home.upstairs) : 241;
      const tvEnd = home && lower ? home.tvEnd : 0;
      const data = new Uint8Array(g.attributes.position!.count * 2);
      for (let i = 0; i < data.length; i += 2) {
        data[i] = cutoff;
        data[i+1] = tvEnd;
      }
      g.setAttribute("bedtime", new THREE.BufferAttribute(data, 2));
    }
    this.parts.push(g);
  }

  private parts: THREE.BufferGeometry[] = [];
  /** The window panes among them. */
  readonly panes: Pane[] = [];

  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0, bayPane?: number): void {
    y+=this.elevation;
    const g = shape.clone();
    if(shape===ICE_TIP || ((shape===DRIFT || shape===CRUST) && y>2.3 && color===SNOW_COLOR))
      g.userData.loose={x,y,z};
    if(shape===UNIT_PLANE && ["#b4bac1","#a8afb5","#a9adb0","#b8bcc1"].includes(color)) g.userData.walk=true;
    g.applyMatrix4(m4.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), scl.set(sx, sy, sz)));
    if (color === GLASS) {
      this.notePane(shape, m4.clone(), new THREE.Vector3(sx, sy, sz));
      // Encode the interior in the unused space between UV tiles.
      const kind = Math.floor(seeded(x+"/"+y+"/"+z+"/room")()*4);
      const uv = g.attributes.uv!;
      // Reserve phases 64..71 for the two four-pane porch bays.
      const timing = Math.floor(seeded(x+"/"+y+"/"+z+"/pass")()*49);
      const room = this.home && sy>.6 && Math.max(sx,sz)>.38;
      // Keep curtains consistent across a home, independent of its light schedule.
      const closed = room && seeded(this.home + "/curtains")() < 0.72;
      const phase = bayPane === undefined ? timing+(closed ? 160 : room ? 80 : 0) : 64+bayPane;
      for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)+2*kind,uv.getY(i)+2*phase);
    }
    const c = colorOf(color);
    const n = g.attributes.position!.count;
    const data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      data[i * 3] = c.r;
      data[i * 3 + 1] = c.g;
      data[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    this.finishPart(g, color, y);
  }

  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.add(UNIT_BOX, color, x, y, z, sx, sy, sz);
  }

  /** A shape placed by a ready-made matrix. */
  place(shape: THREE.BufferGeometry, color: string, matrix: THREE.Matrix4): void {
    const g = shape.clone();
    g.applyMatrix4(matrix);
    if(this.elevation) g.translate(0,this.elevation,0);
    const c = colorOf(color);
    const n = g.attributes.position!.count;
    const data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(data, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    this.finishPart(g, color, matrix.elements[13]);
  }

  private notePane(shape: THREE.BufferGeometry, matrix: THREE.Matrix4, scale: THREE.Vector3): void {
    if (!shape.boundingBox) shape.computeBoundingBox();
    const { min, max } = shape.boundingBox!;
    const size = [(max.x - min.x) * scale.x, (max.y - min.y) * scale.y, (max.z - min.z) * scale.z];
    const centre = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5).applyMatrix4(matrix);
    const cutoff = this.bedtime ? (centre.y < 4 ? this.bedtime.downstairs : this.bedtime.upstairs) : 0;
    this.panes.push({ home: this.home, cutoff, tvEnd: centre.y < 4 ? this.bedtime?.tvEnd ?? 0 : 0, shape, matrix, inverse: matrix.clone().invert(), min, max, scale, thin: size.indexOf(Math.min(...size)), x: centre.x, y: centre.y, z: centre.z });
  }

  flat(color: string, r: Rect, y: number): void {
    this.add(UNIT_PLANE, color, (r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2, r.maxX - r.minX, 1, r.maxZ - r.minZ);
  }

  append(geometry: THREE.BufferGeometry) {
    this.parts.push(geometry);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false);
    let start=0;
    for (const p of this.parts) {
      const count=p.attributes.position!.count;
      if(merged && p.userData.loose) (merged.userData.loose??=[]).push({start,count,center:p.userData.loose});
      if(merged && p.userData.walk) (merged.userData.walks??=[]).push({start,count,base:new THREE.Color().fromBufferAttribute(p.attributes.color!,0)});
      start+=count;
      p.dispose();
    }
    this.parts = [];
    return merged;
  }
}

// --------------------------------------------------------------------- text

const GLYPHS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#.'&-";
const ATLAS_COLS = 8;
const ATLAS_ROWS = Math.ceil(GLYPHS.length / ATLAS_COLS);
const GLYPH_W = 64;
const GLYPH_H = 96;
/** Glyph width as a fraction of its height. */
const ADVANCE = 0.62;

/** One texture holding every character used on signs and number plates. */
function makeGlyphAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * GLYPH_W;
  canvas.height = ATLAS_ROWS * GLYPH_H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 84px ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < GLYPHS.length; i++) {
    ctx.fillText(GLYPHS[i]!, ((i % ATLAS_COLS) + 0.5) * GLYPH_W, (Math.floor(i / ATLAS_COLS) + 0.5) * GLYPH_H + 4, GLYPH_W - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Lettering as flat quads, all in one mesh per section. */
class Lettering {
  elevation=0;
  private positions: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];

  /** Write `text` centred on a point, on a surface whose outward side is `face`. */
  write(text: string, x: number, y: number, z: number, height: number, face: Facing | "ne"): void {
    y+=this.elevation;
    // "Right" as seen by someone reading the surface from outside.
    const [rx, rz] = face === "ne" ? [-Math.SQRT1_2, -Math.SQRT1_2] : face === "s" ? [1, 0] : face === "n" ? [-1, 0] : face === "e" ? [0, -1] : [0, 1];
    const step = height * ADVANCE;
    const chars = text.toUpperCase();
    let at = (-chars.length * step) / 2;
    for (const ch of chars) {
      const g = GLYPHS.indexOf(ch);
      if (g > 0) {
        const u0 = (g % ATLAS_COLS) / ATLAS_COLS;
        const v1 = 1 - Math.floor(g / ATLAS_COLS) / ATLAS_ROWS;
        const u1 = u0 + 1 / ATLAS_COLS;
        const v0 = v1 - 1 / ATLAS_ROWS;
        const base = this.positions.length / 3;
        const a = at;
        const b = at + step;
        this.positions.push(
          x + rx * a, y - height / 2, z + rz * a,
          x + rx * b, y - height / 2, z + rz * b,
          x + rx * b, y + height / 2, z + rz * b,
          x + rx * a, y + height / 2, z + rz * a,
        );
        this.uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
        this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      at += step;
    }
  }

  build(): THREE.BufferGeometry | null {
    if (!this.indices.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    return g;
  }
}

const OUT: Record<Facing, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const SIGN_GREEN = "#1f6b45";
const WREATH = new THREE.TorusGeometry(0.4, 0.115, 5, 16);
const WREATH_SIDE = WREATH.clone().rotateY(Math.PI / 2);
const PLATE = "#37332e";

/** A house number on a dark plate. A building with no known address shows its map number with a #. */
function numberPlate(solid: Mesher, text: Lettering, box: WorldBox, face: Facing, cx: number, y: number, cz: number, height = 0.25): void {
  const m = /^b0*(\d+)(-porch)?$/.exec(box.id);
  if (!m) return;
  const label = box.address ? box.address.split(" ")[0]! : `#${m[1]}`;
  const [ox, oz] = OUT[face];
  const w = label.length * height * ADVANCE + 0.12;
  solid.box(PLATE, cx, y, cz, ox ? 0.08 : w, height + 0.075, oz ? 0.08 : w);
  text.write(label, cx + ox * 0.05, y, cz + oz * 0.05, height, face);
}

/** The number over the front door (or the garage door). */
function wallPlate(solid: Mesher, text: Lettering, box: WorldBox, face: Facing): void {
  const y = Math.min(box.hy * 2 - 0.45, box.variant?.startsWith("garage") ? 2.55 : 2.95);
  const [ox, oz] = OUT[face];
  numberPlate(solid, text, box, face, box.x + ox * (box.hx + 0.06), y, box.z + oz * (box.hz + 0.06));
}

/** A street-name sign on a corner: one blade for each street, readable from both sides. */
function streetSign(solid: Mesher, text: Lettering, s: StreetSign): void {
  const height = 0.4;
  // Thinner than the blades, so it never cuts through the lettering.
  solid.box("#6c7178", s.x, 2.1, s.z, 0.05, 4.2, 0.05);
  const blade = (name: string, y: number, alongX: boolean) => {
    const w = name.length * height * ADVANCE + 0.35;
    solid.box(SIGN_GREEN, s.x, y, s.z, alongX ? w : 0.06, height + 0.2, alongX ? 0.06 : w);
    if (alongX) {
      text.write(name, s.x, y, s.z + 0.04, height, "s");
      text.write(name, s.x, y, s.z - 0.04, height, "n");
    } else {
      text.write(name, s.x + 0.04, y, s.z, height, "e");
      text.write(name, s.x - 0.04, y, s.z, height, "w");
    }
  };
  // Each blade runs parallel to the street it names.
  blade(s.alongX, 3.45, true);
  blade(s.alongZ, 4.1, false);
}

/** Deterministic 0..1 values from a box id, so a building looks the same every visit. */
function seeded(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

type Facing = "n" | "s" | "e" | "w";

/** Which wall carries the front door. Hand-built worlds face the street at z = 0. */
function facingOf(box: WorldBox): Facing | null {
  const m = /-(n|s|e|w)$/.exec(box.variant ?? "");
  if (m) return m[1] as Facing;
  if (box.variant?.startsWith("wing")) return null;
  return box.z > 0 ? "n" : "s";
}

/** A thin panel (door, window) on one wall of a box. `along` is metres from the wall's centre. */
function panel(out: Mesher, box: WorldBox, face: Facing, color: string, along: number, y: number, w: number, h: number, depth = 0.03): void {
  const t = 0.08;
  if (face === "n" || face === "s") {
    const z = box.z + (face === "s" ? 1 : -1) * (box.hz + depth);
    out.box(color, box.x + along, y, z, w, h, t);
  } else {
    const x = box.x + (face === "e" ? 1 : -1) * (box.hx + depth);
    out.box(color, x, y, box.z + along, t, h, w);
  }
}

// Keep trim in the solid batch even when the pane lights up at dusk.
function sash(solid: Mesher, glass: Mesher, box: WorldBox, face: Facing, along: number, y: number, w: number, h: number): void {
  panel(solid, box, face, PORCH_TRIM, along, y, w + 0.16, h + 0.16, 0.01);
  panel(glass, box, face, GLASS, along, y, w, h);
  panel(solid, box, face, PORCH_TRIM, along, y, w, 0.065, 0.06);
  panel(solid, box, face, "#f4f8ff", along, y - h / 2 - 0.04, w + 0.24, 0.09, 0.09);
}

const BACK: Record<Facing, Facing> = { n: "s", s: "n", e: "w", w: "e" };

/**
 * The back of a house, one set for each home in the outline: a kitchen door at yard level with a
 * window beside it, and two windows to each floor above. A home on a hill has its floors that much
 * higher, so at the back the door opens from the basement.
 */
function backWall(solid: Mesher, glow: Mesher, box: WorldBox, front: Facing, homes: number, up: number): void {
  const face = BACK[front];
  const h = box.hy * 2;
  const full = (face === "n" || face === "s" ? box.hx : box.hz) * 2;
  const each = full / homes;
  const rnd = seeded(`${box.id}/back`);
  const lit = (chance: number) => (rnd() < chance ? glow : solid);
  for (let i = 0; i < homes; i++) {
    const mid = (i + 0.5) * each - full / 2;
    const off = Math.min(1.5, each * 0.24);
    // Which side the door is on alternates down the row, as mirrored floor plans do.
    const door = (i % 2 ? 1 : -1) * off;
    const rearGrade=up && box.x>14 && box.x<29 && box.z>73 && box.z<116 ? fairviewField.hy*2 : 0;
    panel(solid, box, face, "#4a3a31", mid + door, 1.05+rearGrade, 1, 2.1);
    solid.box("#a8a399", ...stoop(box, face, mid + door,rearGrade), face === "n" || face === "s" ? 1.4 : 0.7, 0.16, face === "n" || face === "s" ? 0.7 : 1.4);
    const wide = Math.min(1.2, each * 0.3);
    if (up > 0) {
      // Basement window beside the door, then the kitchen and bedroom windows above.
      if (!rearGrade) sash(solid, lit(0.25), box, face, mid - door, 1.35, Math.min(0.9, wide), 0.6);
      for (const side of [-off, off]) sash(solid, lit(0.6), box, face, mid + side, up + 1.9, wide, 1.3);
    } else {
      sash(solid, lit(0.6), box, face, mid - door, 1.9, wide, 1.3);
    }
    const top = Math.min(up + 4.6, h - 1.1);
    if (top > up + 3.6) for (const side of [-off, off]) sash(solid, lit(0.3), box, face, mid + side, top, wide, 1.2);
  }
}

/** Where the slab outside a back door goes: its centre, just clear of the wall. */
function stoop(box: WorldBox, face: Facing, along: number, grade=0): [number, number, number] {
  const [ox, oz] = OUT[face];
  return oz !== 0 ? [box.x + along, grade+0.08, box.z + oz * (box.hz + 0.35)] : [box.x + ox * (box.hx + 0.35), grade+0.08, box.z + along];
}

const SIDES: Record<Facing, Facing[]> = { n: ["e", "w"], s: ["e", "w"], e: ["n", "s"], w: ["n", "s"] };

/** The side walls of each house that have open air beside them, and so can have windows. */
const openSides = new Map<string, Facing[]>();

function findOpenSides(boxes: WorldBox[]): void {
  openSides.clear();
  const walls = boxes.filter((b) => b.kind === "house" || b.kind === "building");
  for (const box of walls) {
    const face = box.kind === "house" ? facingOf(box) : null;
    if (!face || box.variant?.startsWith("garage") || box.variant === "tom-part" || box.variant === "deli-part" || box.variant === "sons-part" || box.variant === "twin-part" || box.variant === "poolhouse-part" || box.variant === "poolgrounds-part") continue;
    const open = SIDES[face].filter((side) => {
      const [ox, oz] = OUT[side];
      // A strip of ground just outside the wall: anything built there hides it.
      const x = box.x + ox * (box.hx + 0.75);
      const z = box.z + oz * (box.hz + 0.75);
      const hx = ox ? 0.7 : box.hx - 0.3;
      const hz = oz ? 0.7 : box.hz - 0.3;
      return !walls.some((o) => o !== box && Math.abs(o.x - x) < o.hx + hx && Math.abs(o.z - z) < o.hz + hz);
    });
    if (open.length) openSides.set(box.id, open);
  }
}

/** Windows down the open sides of a house: one to a room, on each floor. */
function sideWalls(solid: Mesher, glow: Mesher, box: WorldBox, front: Facing, up: number): void {
  const h = box.hy * 2;
  for (const face of openSides.get(box.id) ?? []) {
    const long = (face === "n" || face === "s" ? box.hx : box.hz) * 2;
    const rooms = Math.max(1, Math.min(4, Math.floor(long / 3.6)));
    const rnd = seeded(`${box.id}/${face}`);
    for (let i = 0; i < rooms; i++) {
      const along = ((i + 0.5) / rooms - 0.5) * long;
      sash(solid, rnd() < 0.5 ? glow : solid, box, face, along, up + 1.9, 1.1, 1.3);
      if (h >= up + 5.4) sash(solid, rnd() < 0.3 ? glow : solid, box, face, along, Math.min(up + 4.4, h - 1.1), 1.1, 1.2);
    }
  }
}

/** How far a row home's porch deck, and so its front door, sits above the street. */
const RAISE = 1.75;
const BAY_OUT = 0.55;

/** The Fairview Ave row, from photographs: red tin roofs, white trim, and a parapet that steps down the street. */
const TIN_RED = "#8c3b33";
const AWNING = "#5e1c22";
const IRON = "#23262b";

const ARCH_HEAD = new THREE.CylinderGeometry(1,1,1,18,1,false,0,Math.PI);

// The narrower street face and two canted cheeks form a single projecting bay.
const FAIRVIEW_BAY = (() => {
  const g = new THREE.BoxGeometry(1,1,1);
  const v = g.attributes.position!;
  for (let i=0;i<v.count;i++) if (v.getX(i)<0) v.setZ(i,v.getZ(i)*0.42);
  g.computeVertexNormals();
  return g;
})();

// A curved inside edge masks the upper corners of the rectangular sash.
// Keep the pane itself intact for frost, reflections and snowball impacts.
const BAY_ARCH = (() => {
  const g = new THREE.BoxGeometry(0.065,1,1.04,1,1,16);
  const v = g.attributes.position!;
  for (let i=0;i<v.count;i++) {
    const t = v.getZ(i)/0.52;
    v.setY(i,v.getY(i)>0 ? 1.0 : 0.82-0.27*t*t);
  }
  g.computeVertexNormals();
  return g;
})();

function bedroomBay(solid: Mesher, glass: Mesher, box: WorldBox, index: number) {
  const x = box.x-box.hx, z = box.z, y = 5.64;
  const half = 1.53, depth = 0.72, nose = half*0.42;
  const shell = (color:string, level:number, thick:number, lip:number) =>
    solid.add(FAIRVIEW_BAY,color,x-depth/2,level,z,depth+lip*2,thick,2*(half+lip));
  shell(PORCH_TRIM,y,2.22,0);
  shell("#bbb4a7",y-1.09,0.11,0.055);
  shell(PORCH_TRIM,y+1.09,0.12,0.065);
  shell(TIN_RED,y+1.18,0.08,0.10);
  shell(SNOW_COLOR,y+1.30,0.17,0.11);
  for(const side of [-1,0,1]) {
    const angle = side*Math.atan2(depth,half-nose);
    const cx = x-(side ? depth/2 : depth), cz = z+side*(half+nose)/2;
    const panelAt = (out:Mesher,c:string,dy:number,d:number,w:number,h:number) =>
      out.add(UNIT_BOX,c,cx-d*Math.cos(angle),y+dy,cz+d*Math.sin(angle),0.055,h,w,0,angle);
    panelAt(solid,"#aba99f",0,0.025,1.01,1.75);
    panelAt(glass,GLASS,0,0.05,0.92,1.66);
    panelAt(solid,PORCH_TRIM,0.06,0.085,0.96,0.065);
    panelAt(solid,PORCH_TRIM,-0.88,0.08,1.06,0.10);
    panelAt(solid,SNOW_COLOR,-0.81,0.10,1.04,0.05);
    if(index===0) panelAt(solid,AWNING,0.65,0.17,1.04,0.42);
  }
  solid.add(BAY_ARCH,"#b7ae9f",x-depth-0.09,y-0.035,z,1,1,1);
  solid.add(BAY_ARCH,PORCH_TRIM,x-depth-0.11,y,z,1,1,1);
}

// Across the field from 27 Fairview. From the porch, positive Z is on the left.
function fieldHouse(solid: Mesher, glow: Mesher, b: WorldBox) {
  const wall = b.x+b.hx;
  const trim = "#ede9dd";
  const front = (color:string,z:number,y:number,w:number,h:number,d=0.035) =>
    panel(solid,b,"e",color,z,y,w,h,d);
  solid.entries.set(b.id,{x:wall+0.14,z:b.z+0.72,y:solid.elevation+0.32,yaw:Math.PI/2});
  for(const side of [-1,1]) {
    const door = side*0.72;
    front("#47352d",door,1.4,1.12,2.24);
    front(trim,door,1.4,1.01,2.16,0.06);
    front("#29323b",door,1.69,0.77,1.39,0.085);
    front("#d3d0c6",door,0.68,0.78,0.48,0.085);
    front(trim,door,0.68,0.71,0.41,0.1);
    front("#b09560",door-side*0.44,1.26,0.07,0.16,0.12);
    front("#b9b3a5",door,2.54,1.22,0.11);
    if(side>0) {
      for(const dx of [-0.13,0.13]) front("#c9c7bf",door+dx,1.69,0.024,1.39,0.11);
      for(const dy of [-0.34,0,0.34]) front("#c9c7bf",door,1.69+dy,0.77,0.024,0.11);
    }
    const center=side*3.03;
    for(const y of [1.66,4.17]) {
      const glass = side>0 || y>3 ? glow : solid;
      for (const dz of [-0.44,0.44]) {
        sash(solid,glass,b,"e",center+dz,y,0.79,1.47);
        front(trim,center+dz,y+0.38,0.033,0.71,0.06);
      }
      front(trim,center,y-0.81,1.99,0.11,0.08);
      front("#b9aea0",center,y+0.84,1.97,0.10);
    }
    for (const along of [-2.1,0.85]) for (const y of [1.66,4.17])
      sash(solid,solid,b,side>0?"s":"n",along,y,0.84,1.38);
  }
  for(const dz of [-0.59,0.59]) sash(solid,solid,b,"e",dz,4.17,0.8,1.47);
  for(const y of [1.66,4.17]) for(const dz of [-3,0,3]) sash(solid,solid,b,"w",dz,y,1.04,1.4);
  front("#a69c92",0,0.14,b.hz*2,0.28);
  // A single outdoor chair tucked beside the shared landing.
  const seatX=wall+0.44, seatZ=b.z+1.97;
  solid.box("#bea585",seatX,0.45,seatZ,0.49,0.07,0.53);
  solid.box(SNOW_COLOR,seatX,0.52,seatZ,0.49,0.08,0.53);
  solid.add(UNIT_BOX,"#b29976",seatX-0.26,0.75,seatZ,0.05,0.51,0.52,0,0,0.12);
  for (const side of [-1,1]) {
    for (const foot of [-1,1]) solid.box(IRON,seatX+foot*0.2,0.23,seatZ+side*0.24,0.03,0.46,0.03);
    solid.box(IRON,seatX-0.25,0.72,seatZ+side*0.26,0.03,0.57,0.03);
  }
  solid.box(trim,b.x,5.61,b.z,b.hx*2+0.65,0.14,b.hz*2+0.65);
}

// Looking west from Fairview, 37 is on the left of 35.
function fairviewGarage(s: Mesher, brick: Mesher, text: Lettering, b: WorldBox) {
  const white = b.id==="fifth-29-garage", ribbed = b.id==="fifth-35-garage";
  const h=b.hy*2, rise=white ? 1.55 : 1.38, w=b.hz*2, d=b.hx*2;
  const trim=ribbed ? "#eeeae2" : "#d8d4c9";
  const front=(c:string,u:number,y:number,width:number,height:number,depth:number)=>
    panel(s,b,"e",c,u,y,width,height,depth);
  if (white) {
    s.add(ROOF,SNOW_COLOR,b.x,h+rise/2,b.z,d+0.65,rise,w+0.65);
    s.box(trim,b.x,h-0.04,b.z,d+0.58,0.14,w+0.58);
    s.box("#545358",b.x+b.hx+0.18,h-0.08,b.z,0.46,0.09,w-0.33);
    s.box(SNOW_COLOR,b.x+b.hx+0.18,h,b.z,0.5,0.1,w-0.28);
  } else {
    const gable=GABLE.clone().scale(w,rise,d).rotateY(Math.PI/2);
    if (!ribbed) {
      const {position,uv}=gable.attributes;
      for(let i=0;i<position!.count;i++)
        uv!.setXY(i,(b.hz-position!.getZ(i))/1.92,(position!.getY(i)+rise/2+h)/1.92);
    }
    (ribbed ? s : brick).add(gable,ribbed ? trim : b.color!,b.x,h+rise/2,b.z,1,1,1);
    gable.dispose();
    if(ribbed) {
      front(trim,0,2.46,w,0.2,0.03);
      for(let i=-19;i<=19;i++){
        const u=i*0.15, height=0.19+rise*(1-Math.abs(u)/b.hz);
        front("#d4d1ca",u,2.36+height/2,0.019,height,0.04);
      }
    }
    const slope=Math.atan2(rise,b.hz),run=b.hz+0.23;
    for (const sign of [-1,1]) {
      const z=b.z+sign*run/2, y=h+rise-run*Math.tan(slope)/2;
      s.add(UNIT_BOX,trim,b.x,y,z,d+0.46,0.15,run/Math.cos(slope)+0.08,sign*slope);
      s.add(UNIT_BOX,SNOW_COLOR,b.x,y+0.15,z,d+0.5,0.17,run/Math.cos(slope)+0.11,sign*slope);
    }
    const number=ribbed ? "35" : "37";
    front("#e3dfd4",0,2.27,w-0.44,0.23,0.08);
    front("#423c37",0,2.27,0.38,0.205,0.125);
    text.write(number,b.x+b.hx+0.18,2.27,b.z,0.19,"e");
  }
  const opening=w-0.91;
  for(const side of [-1,1]){
    front(trim,side*(opening/2+0.08),1.09,0.16,2.18,0.085);
    s.box("#cac8bf",b.x+b.hx+0.07,1.2,b.z+side*(b.hz-0.12),0.095,2.4,0.095);
    s.box("#bcbcb6",b.x,2.43,b.z+side*(b.hz+0.16),d+0.4,0.115,0.13);
  }
  front("#706b63",0,1.075,opening,2.15,0.018);
  const rows=ribbed ? 16 : 4;
  const rowH=2.12/rows;
  for(let row=0;row<rows;row++){
    const y=0.02+(row+0.5)*rowH;
    front(ribbed?"#ddd5c4":"#ebe8e1",0,y,opening-0.05,rowH-0.014,0.038);
    if(ribbed) continue;
    const cols=white ? 6 : 8, span=(opening-0.16)/cols;
    for(let i=0;i<cols;i++){
      const u=(i-(cols-1)/2)*span;
      front("#bdb9b2",u,y,span-0.045,rowH-0.086,0.048);
      front("#dedbd5",u,y,span-0.085,rowH-0.13,0.065);
    }
  }
  front("#504e49",0,0.055,opening,0.065,0.07);
}

function formerDaycare(s:Mesher, glow:Mesher, b:WorldBox) {
  const h=b.hy*2;
  s.box(b.color!,b.x,h/2,b.z,b.hx*2,h,b.hz*2);
  s.box("#465361",b.x,h,b.z,11,0.15,6.92);
  s.box(SNOW_COLOR,b.x,h+0.14,b.z,11.04,0.16,6.96);
  const detail=(color:string,u:number,y:number,w:number,height:number,d:number)=>
    panel(s,b,"n",color,3.94+u,y,w,height,d);
  detail("#394552",0,1.13,1.21,2.26,0.02);
  detail("#873d36",0,1.06,0.98,2.12,0.07);
  for(const u of [-0.21,0.21]) detail("#743731",u,0.77,0.35,1.16,0.09);
  detail(PORCH_TRIM,0,1.76,0.82,0.55,0.1);
  for(const u of [-0.25,0,0.25]) for(const y of [1.64,1.88]) detail(GLASS,u,y,0.22,0.21,0.12);
  for(const y of [0.89,1.05]) detail("#27262a",-0.39,y,0.07,0.07,0.16);
  detail("#28292d",-0.89,1.7,0.19,0.31,0.12);
  panel(glow,b,"n","#ffdb94",3.05,1.69,0.13,0.19,0.17);
  s.box("#aaa7a0",b.x+3.94,0.05,184,1.62,0.1,1.2);
}

function sixthBrick(s:Mesher, brick:Mesher, glow:Mesher, b:WorldBox) {
  const bay=b.id==="sixth-bay", rise=bay?2.35:4.3, h=b.hy*2;
  const g=GABLE.clone().scale(b.hx*2,rise,b.hz*2);
  const {position,uv}=g.attributes;
  for(let i=0;i<position!.count;i++)
    uv!.setXY(i,(position!.getX(i)+b.hx)/1.92,(position!.getY(i)+rise/2+h)/1.92);
  brick.add(g,b.color!,b.x,h+rise/2,b.z,1,1,1);
  g.dispose();
  const slope=Math.atan2(rise,b.hx), run=b.hx+0.28;
  for(const sign of [-1,1]){
    const x=b.x+sign*run/2,y=h+rise-run*Math.tan(slope)/2;
    for(const snow of [false,true])
      s.add(UNIT_BOX,snow?SNOW_COLOR:PORCH_TRIM,x,y+(snow?0.17:0),b.z,
        run/Math.cos(slope),snow?0.16:0.22,b.hz*2+0.62,0,0,-sign*slope);
  }
  function tall(face:Facing,u:number,y:number,height=1.58){
    sash(s,y<4?glow:s,b,face,u,y,0.85,height);
    for(let i=-5;i<=5;i++) panel(s,b,face,PORCH_TRIM,u+i*0.09,
      y+height/2+0.09-0.003*i*i,0.093,0.15,0.015);
  }
  tall("n",bay?0:1.28,bay?8.54:8.85,bay?0.76:1.38);
  tall("n",bay?0:3.86,6.02);
  if(bay){
    for(const u of [-1.45,1.45]) tall("n",u,3.04);
    tall("e",0,6.02);
    return;
  }
  for(const u of [-2.45,-0.88,0.86,2.44]) {
    tall("e",u,6.02);
    if(u<1) tall("e",u,3.14);
  }
  for(const y of [2.2,5.8]) for(const u of [-1.65,1.65]) tall("w",u,y);
  panel(s,b,"e",PORCH_TRIM,2.44,2.89,1.24,2.28);
  panel(s,b,"e","#392f29",2.44,2.83,1.04,2.16,0.09);
  panel(s,b,"e",GLASS,2.44,3.28,0.77,0.87,0.13);
  s.box("#475361",145.45,8.34,b.z,3.4,1.55,3.8);
  s.add(UNIT_BOX,SNOW_COLOR,145.46,9.39,b.z,3.86,0.18,4.16,0,0,-0.13);
  for(const z of [191.2,192.9]) {
    s.box(PORCH_TRIM,147.17,8.43,z,0.1,1.17,1.12);
    s.box(GLASS,147.24,8.43,z,0.07,1,0.96);
  }
}

function house(solid: Mesher, glow: Mesher, text: Lettering, box: WorldBox, walls: { brick: Mesher; siding: Mesher }): void {
  if(box.id==="b0178") return formerDaycare(solid,glow,box);
  const fv = FAIRVIEW.get(box.id);
  // The row was built in runs of eight, and every second home's parapet is a step lower.
  const h = box.hy * 2 + (fv === undefined ? 0 : 0.9 - 0.3 * Math.floor((fv % 8) / 2));
  const face = facingOf(box);
  if (face && box.address === DUTCH_COLONIAL) return dutchColonial(solid, glow, box, face);
  if (face && box.address === GOTHIC_BRICK) return gothicBrick(solid, glow, box, face, walls.brick);
  const third = THIRD_ROW.indexOf(box.id);
  if (face && third >= 0) return brickRow(solid, glow, text, box, face, third);
  const variant = box.variant ?? "";
  const garage = variant.startsWith("garage");
  // Row homes: brick to a flat parapet, with a bay window upstairs.
  const flat = variant.startsWith("row") || variant === "wing-flat";
  const up = /up-[nsew]$/.test(variant) ? RAISE : 0;
  const rise = garage ? 1.1 : box.id === "b0268" ? 1.6 : 2.2;
  const color = box.color ?? "#a9744f";
  const wallBatch = isBrick(color) ? walls.brick : walls.siding;
  const shell = wallGeometry(box.hx * 2, h, box.hz * 2);
  wallBatch.add(shell, color, box.x, h / 2, box.z, 1, 1, 1);
  shell.dispose();
  if(box.id==="b0179" || box.id==="sixth-bay") return sixthBrick(solid,walls.brick,glow,box);
  if (garage && /^fifth-(29|35|37)-garage$/.test(box.id)) return fairviewGarage(solid,walls.brick,text,box);
  if (box.id === "b0278") {
    // Run the ridge from Fifth to the field so the attic has a full end wall.
    solid.add(GABLE, color, box.x, h + rise / 2, box.z, box.hz * 2, rise, box.hx * 2, 0, Math.PI / 2);
    const slope = Math.atan2(rise, box.hz);
    const run = box.hz + 0.16;
    for (const side of [-1, 1]) {
      solid.add(UNIT_BOX, SNOW_COLOR, box.x, h + rise - run * Math.tan(slope) / 2 + 0.095,
        box.z + side * run / 2, box.hx * 2 + 0.5, 0.21, run / Math.cos(slope) + 0.1, side * slope, 0, 0);
    }
    if (!garage) {
      sash(solid, glow, box, "e", 0, h + 0.84, 1.06, 1.23);
      panel(solid, box, "e", PORCH_TRIM, 0, h + 0.84, 0.05, 1.23, 0.06);
    }
  } else if (flat) solid.box(SNOW_COLOR, box.x, h + 0.1, box.z, box.hx * 2 - 0.5, 0.2, box.hz * 2 - 0.5);
  else solid.add(ROOF, SNOW_COLOR, box.x, h + rise / 2, box.z, box.hx * 2 + (garage ? 0.5 : 1), rise, box.hz * 2 + (garage ? 0.5 : 1));
  if (box.id === "b0268") return fieldHouse(solid,glow,box);
  if (box.id === "b0418" || box.id === "b0419") return;
  if (!face) return;
  const width = face === "n" || face === "s" ? box.hx : box.hz;
  // A house with a porch hangs its number from the porch instead, where the street can see it.
  if (garage || variant.startsWith("front")) wallPlate(solid, text, box, face);
  if (garage) {
    panel(solid, box, face, "#d9d9d4", 0, 1.05, Math.min(2.6, width * 1.5), 2.1);
    return;
  }
  roofAerial(solid,box,flat?h+0.2:h+rise);
  if (!flat) {
    const chimney = box.x + box.hx * 0.55;
    if (seeded(box.id+"/fire")()<0.42) solid.flues.push(new THREE.Vector3(chimney,h+solid.elevation+2.78,box.z));
    solid.box("#7a4a3a", chimney, h + 1.6, box.z, 0.8, 2, 0.8);
    solid.box("#55453d", chimney, h + 2.59, box.z, 0.94, 0.14, 0.94);
    solid.box(SNOW_COLOR, chimney, h + 2.71, box.z, 0.96, 0.11, 0.96);
    solid.box("#dedbd2", box.x, h - 0.08, box.z, box.hx * 2 + 0.86, 0.16, box.hz * 2 + 0.86);
  }
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const wall = alongX ? box.hz : box.hx;
  /** A box on the front wall: metres along it, and how far its middle stands out from it. */
  const front = (out: Mesher, shape: THREE.BufferGeometry, color: string, along: number, y: number, d: number, w: number, tall: number, deep: number) => {
    const x = alongX ? box.x + along : box.x + ox * (wall + d);
    const z = alongX ? box.z + oz * (wall + d) : box.z + along;
    out.add(shape, color, x, y, z, alongX ? w : deep, tall, alongX ? deep : w);
  };
  const arch = (along: number, y: number, half: number) =>
    solid.add(ARCH_HEAD, PORCH_TRIM, box.x-wall-0.04, y, box.z+along, 0.15, 0.08, half, 0, 0, Math.PI/2);
  const detail = seeded(box.id + "/trim");
  if (!flat) {
    front(solid, UNIT_BOX, "#959da1", 0, h - 0.06, 0.5, width * 2 + 1, 0.14, 0.15);
    front(solid, UNIT_BOX, SNOW_COLOR, 0, h + 0.05, 0.49, width * 2 + 1, 0.1, 0.2);
    for (const side of [-1, 1]) {
      front(solid, UNIT_BOX, PORCH_TRIM, side * (width - 0.09), h / 2, 0.03, 0.18, h, 0.08);
    }
    const pipe = (detail() < 0.5 ? -1 : 1) * (width - 0.1);
    front(solid, UNIT_BOX, "#aab1b1", pipe, h / 2, 0.13, 0.105, h - 0.24, 0.105);
    front(solid, UNIT_BOX, "#aab1b1", pipe, h - 0.16, 0.32, 0.105, 0.105, 0.48);
  }
  const shutter = ["#374d48", "#343d52", "#633638", "#394048"][Math.floor(detail() * 4)]!;
  const rnd = seeded(box.id);
  backWall(solid, glow, box, face, flat ? Math.max(1, Math.round((width * 2) / 6)) : 1, up);
  // Stepped casing, glazing bead and two raised panels below the glass.
  const white = fv !== undefined;
  const door = white ? fairviewDoor(fv) : 0;
  const paint = white ? PORCH_TRIM : "#50382c";
  const shadow = white ? "#a59e90" : "#301e18";
  const bead = white ? "#fffaf0" : "#80563e";
  solid.entries.set(box.id, {
    x: box.x + ox * (wall + 0.14), z: box.z + door + oz * (wall + 0.14),
    y: up+solid.elevation, yaw: Math.atan2(ox, oz),
  });
  const doorPart = (color: string, x: number, y: number, w: number, height: number, depth: number) =>
    front(solid, UNIT_BOX, color, door + x, up + y, depth / 2, w, height, depth);
  if (white) {
    arch(door, up + 2.1, 0.64);
    numberPlate(solid,text,box,face,box.x-wall-0.11,up+2.15,box.z+door,0.125);
  }
  else doorPart(PORCH_TRIM, 0, 2.14, 1.39, 0.12, 0.16);
  doorPart(paint, 0, 1.05, 1.1, 2.1, 0.04);
  const glassY = white ? 1.45 : 1.57;
  const glassW = white ? 0.72 : 0.8;
  const glassH = white ? 0.95 : 0.7;
  doorPart(bead, 0, glassY, glassW + 0.09, glassH + 0.09, 0.095);
  doorPart(white ? "#2b3138" : "#344453", 0, glassY, glassW, glassH, 0.105);
  const panelH = white ? 0.67 : 0.87;
  for (const side of [-1, 1]) {
    doorPart(PORCH_TRIM, side * 0.6, 1.05, 0.12, 2.1, 0.1);
    doorPart("#fffcf3", side * 0.64, 1.05, 0.035, 2.1, 0.13);
    const x = side * 0.215;
    const y = 0.16 + panelH / 2;
    doorPart(shadow, x, y, 0.36, panelH, 0.05);
    doorPart(bead, x, y, 0.325, panelH - 0.04, 0.07);
    doorPart(paint, x, y, 0.27, panelH - 0.1, 0.085);
  }
  doorPart("#c5a569", 0.46, 0.97, 0.08, 0.09, 0.13);
  // Wall-mounted letter box with a hinged lid, tucked beside the latch.
  const mailX = 0.88;
  if (width * 0.6 > mailX + 0.91) {
    doorPart("#263330", mailX, 1.21, 0.32, 0.25, 0.13);
    doorPart("#47514d", mailX, 1.35, 0.36, 0.055, 0.17);
    doorPart("#ad9066", mailX, 1.23, 0.14, 0.04, 0.14);
  }
  if (detail() < 0.32) {
    front(solid, alongX ? WREATH : WREATH_SIDE, "#205039", door, glassY, 0.15, 0.46, 0.46, 0.46);
    for (const sign of [-1, 1]) front(solid, UNIT_BOX, "#9c2730", door + sign * 0.065, glassY - 0.18, 0.21, 0.12, 0.09, 0.06);
    front(solid, UNIT_BOX, "#c13432", door, glassY - 0.18, 0.24, 0.06, 0.07, 0.06);
  }
  if (white) {
    const along = -Math.sign(door)*0.72;
    arch(along, up+2.10, 1.02);
    sash(solid,rnd()<0.7 ? glow : solid,box,face,along,up+1.25,1.86,1.55);
    if (fv===4 || (fv!==3 && detail()<0.38))
      panel(solid,box,face,PORCH_TRIM,along,up+1.25,0.055,1.55,0.065);
  } else {
    for (const side of [-0.6, 0.6]) {
      const along = side * width;
      const window = (y: number, w: number, height: number, chance: number) => {
        sash(solid, rnd() < chance ? glow : solid, box, face, along, y, w, height);
        if (flat || width - Math.abs(along) < w / 2 + 0.64 || Math.abs(along) < w / 2 + 1.15) return;
        for (const sign of [-1, 1]) {
          const x = along + sign * (w / 2 + 0.27);
          panel(solid, box, face, shutter, x, y, 0.34, height + 0.16);
          for (const dy of [-0.44, 0, 0.44]) panel(solid, box, face, shutter, x, y + dy * height, 0.36, 0.085, 0.06);
        }
      };
      window(up + 1.9, Math.min(1.5, width * 0.5), 1.3, 0.7);
      if (!flat && h >= up + 5.4) window(Math.min(up + 4.4, h - 1.1), Math.min(1.3, width * 0.45), 1.2, 0.3);
    }
  }
  sideWalls(solid, glow, box, face, up);
  if (!flat) return;

  // White coping along the top of the parapet.
  front(solid, UNIT_BOX, PORCH_TRIM, 0, h - 0.09, 0.03, width * 2, 0.18, 0.1);
  front(solid, UNIT_BOX, SNOW_COLOR, 0, h + 0.055, 0.035, width * 2, 0.11, 0.2);
  if (fv !== undefined) return bedroomBay(solid,rnd()<0.3 ? glow : solid,box,fv);
  // One bay for each home in the outline.
  const homes = Math.max(1, Math.round((width * 2) / 6));
  const bay = Math.min(2.5, ((width * 2) / homes) * 0.5);
  const y = Math.min(up + 4.55, h - 1.5);
  for (let i = 0; i < homes; i++) {
    const along = ((i + 0.5) / homes - 0.5) * width * 2;
    front(solid, UNIT_BOX, PORCH_TRIM, along, y, BAY_OUT / 2, bay, 1.8, BAY_OUT);
    front(solid, ROOF, SNOW_COLOR, along, y + 0.9 + 0.22, 0.05, bay + 0.3, 0.45, BAY_OUT * 2 + 0.3);
    for (const side of [-0.24, 0.24]) front(rnd() < 0.3 ? glow : solid, UNIT_BOX, "#9fb6c9", along + side * bay, y + 0.05, BAY_OUT + 0.03, bay * 0.36, 1.2, 0.08);

  }
}

const PORCH_TRIM = "#ece8dd";
const PORCH_CLEAR = 2.35;
const PORCH_PITCH = 0.1;

const ICE_TIP = new THREE.ConeGeometry(1, 1, 6);
const DRIFT = new THREE.SphereGeometry(1, 7, 4);

// Snow collects in scallops over the lip. Meltwater freezes in clusters
// under the heavier pockets. All pieces share the section's opaque batch.
function frozenEave(s: Mesher, key: string, x: number, z: number, width: number, y: number, grade = 0) {
  const rand = seeded(key+"/thaw");
  for (let u = -width/2+0.12; u < width/2; u += 0.34+rand()*0.26) {
    const h = y-grade*u;
    const load = rand();
    s.add(DRIFT, SNOW_COLOR, x+0.09,h+0.075,z+u,0.19,0.06+load*0.10,0.28+rand()*0.18,Math.atan(grade));
    if (load < 0.33) continue;
    const longest = 0.16+load*load*0.49;
    for (let i=-2; i<=2; i++) {
      const dz = i*0.068+rand()*0.021;
      const length = longest*(i===0 ? 1 : 0.18+rand()*0.54);
      const radius = 0.014+length*0.052;
      s.add(ICE_TIP, i%2 ? "#c1d9ea" : "#e1f3ff", x-0.018-rand()*0.026,
        h-grade*dz+0.07-length/2,z+u+dz,radius,length,radius,Math.PI);
    }
  }
}

// Low-poly pieces for the larger neighborhood batch. Keep the drift against
// the outer edge of the tread, leaving the middle at its physics height.
const CRUST = new THREE.SphereGeometry(1, 7, 4);
function shovelEdges(s: Mesher, alongX: boolean, x: number, y: number, z: number, length: number, width: number) {
  const rand = seeded(x+"/"+z+"/cut");
  // Sweep a steep inside cut and a soft outer shoulder along both edges.
  // Sink the ends into the tread so every rise has a closed snow lip.
  const points:number[] = [], colors:number[] = [], indices:number[] = [];
  const slices = Math.max(4, Math.ceil(length/0.19));
  for (const side of [-1,1]) {
    const reverse = alongX ? side<0 : side>0;
    for (let j=0; j<=slices; j++) {
      const u = length*(j/slices-0.5);
      const cut = width/2 - 0.095 + (rand()-0.5)*0.075;
      const h = j===0 || j===slices ? -0.025 : 0.115+rand()*0.115;
      const start = points.length/3;
      function vertex(offset:number, rise:number, light:number) {
        const v = side*(cut+offset);
        points.push(x+(alongX ? u : v), y+rise, z+(alongX ? v : u));
        colors.push(light*0.94,light*0.975,light);
      }
      vertex(-0.055,-0.035,0.62);
      vertex(0,h*0.72,0.84);
      vertex(0.09,h,1);
      vertex(0.24,h*0.79,0.94);
      vertex(0.47,-0.05,0.78);
      if (!j) continue;
      for (let k=start; k<start+4; k++) {
        const a=k-5;
        if (reverse) indices.push(a,k,a+1,k,k+1,a+1);
        else indices.push(a,a+1,k,k,a+1,k+1);
      }
    }
  }
  const ridge = new THREE.BufferGeometry();
  ridge.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  ridge.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  ridge.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(points.length/3*2),2));
  ridge.setIndex(indices);
  ridge.computeVertexNormals();
  s.append(ridge);
}

// Subtle damp concrete in the footpath, with granular snow left at the margins.
function stepFinish(s: Mesher, b: WorldBox) {
  const w=b.hx*2, d=b.hz*2;
  const top=new THREE.PlaneGeometry(w,d,Math.ceil(w/.095),Math.ceil(d/.095));
  top.rotateX(-Math.PI/2).translate(b.x,b.y+b.hy+.003,b.z);
  const pos=top.attributes.position!;
  const colors=new THREE.BufferAttribute(new Float32Array(pos.count*3),3);
  const base=colorOf(b.color ?? "#d8d4ca"), snow=colorOf("#dae4ee");
  const tint=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i);
    const edge=b.hz-Math.abs(z-b.z);
    const grit=snowNoise(22*x,22*z);
    const damp=snowNoise(4*x,4*z);
    const residue=Math.max(0,1-edge/(.15+.35*damp));
    tint.copy(base).multiplyScalar(.73+.16*damp+.13*grit)
      .lerp(snow,residue*(.6+.4*grit));
    colors.setXYZ(i,tint.r,tint.g,tint.b);
  }
  top.setAttribute("color",colors);
  s.append(top);
}

function shoveledSteps(s: Mesher, b: WorldBox) {
  const rand = seeded(b.id+"/blade");
  function swath(x:number, y:number, half:number, depth:number) {
    for (const side of [-1,1]) {
      const count = Math.ceil(depth/0.34);
      for (let i=0; i<count; i++) {
        const px = x-depth/2+(i+0.5)*depth/count;
        const pz = b.z+side*(half+rand()*0.11);
        const height = 0.09+rand()*0.15;
        s.add(DRIFT,"#c6d5e5",px,y-0.04,pz,depth/count*0.86,height+0.05,0.26);
        s.add(DRIFT,"#f4f8ff",px+0.025,y+height*0.52,pz+side*0.05,depth/count*0.75,height*0.62,0.21);
        s.add(DRIFT,"#e3edf6",px,y,pz-side*0.22,0.08+rand()*0.12,0.025+rand()*0.05,0.08);
      }
    }
  }
  stepFinish(s,b);
  swath(b.x,b.y+b.hy,b.hz,b.hx*2);
  const walk = fourthWalk(b);
  if (!walk) return;
  const depth = walk.maxX-walk.minX, x = walk.minX+depth/2;
  const surface = 0.043;
  swath(x,surface,walk.maxZ-b.z,depth);
  for (let i=0; i<14; i++) {
    s.add(DRIFT,i%3 ? "#c9d3dc" : "#e1e9ef",walk.minX+rand()*depth,surface,
      b.z+(rand()-0.5)*b.hz*1.5,0.04+rand()*0.17,0.009,0.025+rand()*0.05);
  }
}

/** Sam's house on E 4th St and the one next door had their porches screened in. */
const SCREENED_PORCHES = ["15 E 4th St", "17 E 4th St"];
const SCREEN = "#4f5857";

/** A front porch: the box is its deck, facing away from the house wall it stands against. */
// Looking east from Fourth Street. The paired entrances share a gable at z=50.
function samFront(s: Mesher, glow: Mesher, text: Lettering, interior: Mesher, glazing: Mesher): void {
  const trim = "#f3ecda", shadow = "#b7b09f", glass = "#354453", red = "#b51f30";
  const panel = (color: string, z: number, y: number, w: number, h: number, x = -116, depth = 0.06) =>
    s.box(color, x, y, z, depth, h, w);
  frozenEave(s,"sam-upper",-114.08,49.95,10.4,7.83);
  panel(trim, 49.95, 7.68, 10.5, 0.18, -113.9, 0.28);
  panel(SNOW_COLOR, 49.95, 7.83, 10.5, 0.14, -113.9, 0.36);
  for (let i = 0; i < 5; i++) {
    panel("#93897b", 50, 1.71 - i * 0.15, 3.5, 0.05, -116.3 - i * 0.3, 0.06);
    panel("#ede5d8", 50, 1.75 - i * 0.15, 3.5, 0.035, -116.3 - i * 0.3, 0.09);
  }
  panel("#847668", 49.95, 0.875, 10.5, 1.75, -114.9, 2.2);
  panel(trim, 49.95, 1.69, 10.5, 0.12, -116);
  for (const side of [-1, 1]) {
    const home = side < 0 ? "b0418" : "b0419";
    s.home = glow.home = home;
    glow.bedtime = homeLights(seeded(home + "/bedtime"));
    const bay = 50 + side * 3.55;
    frozenEave(s,"bay"+side,-116.24,bay,3.2,4.61);
    frozenEave(s,"peak"+side,-116.37,50+side*1.08,2.04,5.06,side*0.43);
    // Leave the openings empty. The original collision boxes stay intact.
    interior.bedtime = glazing.bedtime = glow.bedtime;
    glazing.home = home;
    furnishPorch(interior,bay,side);
    panel(trim,bay,2.045,3.3,.59,-115.94,.12);
    panel(trim,bay,4.20,3.3,.59,-115.94,.12);
    for(const edge of [-1,1])panel(trim,bay+edge*1.625,3.12,.15,2.74,-114.9,2.2);
    for(let k=-1;k<=1;k++)panel(trim,bay+k*.79,3.13,.071,1.59,-116,.105);
    for (let i = 0; i < 4; i++) {
      const z = bay + (i - 1.5) * 0.79;
      panel(shadow, z, 2.05, 0.71, 0.43, -116.01);
      panel(trim, z, 2.05, 0.66, 0.38, -116.02);
      glazing.add(UNIT_BOX,GLASS,-116.015,3.13,z,0.06,1.57,0.72,0,0,0,i+(side<0?0:4));
      // Keep the fitted porch shades in front of the frosted glass.
      const shade = side < 0 ? [0.36,0.23,0.24,0.44][i]! : 0.58;
      panel(side < 0 ? "#938e85" : "#757775",z,3.91-shade/2,0.696,shade,-116.05,0.01);
      panel("#c5bdac",z,3.91-shade,0.7,0.021,-116.057,0.012);
      if (i === 1 || i === 2) panel(trim, z, 3.13, 0.73, 0.045, -116.05);
      panel(glass, z, 4.11, 0.72, 0.25, -116.015);
    }
    panel(trim, bay, 2.31, 3.32, 0.07, -116.05, 0.13);
    panel(trim, bay, 4.48, 3.36, 0.18, -114.99, 2.42);
    panel(SNOW_COLOR, bay, 4.62, 3.4, 0.12, -115, 2.48);
    for (let i = -2; i <= 2; i++) panel(shadow, bay + i * 0.68, 4.33, 0.1, 0.14, -116.06, 0.18);
    for (let i = 0; i < 3; i++) {
      const z = 50 + side * (1.05 + 1.69 * i);
      panel(trim, z, 5.89, 0.84, 1.62, -113.84, 0.1);
      (i === 2 ? glow : s).box(GLASS,-113.9,5.9,z,0.06,1.48,0.7);
      panel(trim, z, 5.9, 0.74, 0.05, -113.94);
      s.add(DRIFT,SNOW_COLOR,-114,5.13,z,0.13,0.067,0.47);
      panel(trim, z, 5.07, 0.97, 0.1, -113.92, 0.23);
      for (let k = -4; k <= 4; k++)
        s.add(UNIT_BOX, "#74382a", -113.86, 6.82 - k*k*0.006, z+k*0.12, 0.13, 0.2, 0.113, k*0.09);
      if (side < 0 && i === 1) {
        panel("#b1b0a6", z, 5.31, 0.52, 0.36, -114, 0.34);
        for (let j = 0; j < 6; j++) panel("#534f49", z, 5.21+j*0.04, 0.39, 0.02, -114.17);
      }
    }
    for (const off of [-0.76, 0.76]) {
      s.add(SNOW_CLUMP, "#274237", -116.51, 1.52, bay+off, 0.55, 0.74, 0.82);
      s.add(SNOW_CLUMP, SNOW_COLOR, -116.51, 2.04, bay+off, 0.46, 0.24, 0.65);
    }
    const angle = Math.atan(0.43);
    s.add(UNIT_BOX, trim, -115.07, 4.92, 50+side*1.08, 2.57, 0.16, 2.39, side*angle);
    s.add(UNIT_BOX, SNOW_COLOR, -115.07, 5.05, 50+side*1.08, 2.61, 0.12, 2.4, side*angle);
    for (let i = 1; i <= 3; i++) panel(trim, 50+side*i*0.56, 5.2-i*0.24, 0.09, 0.18, -116.16, 0.28);
  }
  s.add(GABLE, trim, -114.95, 4.895, 50, 4.30, 0.93, 2.3, 0, Math.PI / 2);
  panel(trim, 50, 4.37, 4.14, 0.16, -116.06, 0.18);
  panel(trim, 51.84, 3.02, 0.18, 2.57, -115.91, 0.18);
  panel(trim, 49.05, 3.06, 1.9, 2.62, -114.9, 2.2);
  for (const z of [48.32, 49.78]) {
    for (let i = 0; i < 5; i++) panel(glass, z, 2.39+i*0.327, 0.25, 0.29, -116.02);
    panel(glass, z, 4.1, 0.25, 0.26, -116.02);
  }
  panel(glass, 49.05, 4.1, 1, 0.26, -116.02);
  panel(red, 49.05, 2.83, 1, 2.16, -116.04);
  panel("#542629", 49.05, 3.02, 0.78, 1.54, -116.08);
  panel("#dedacb", 49.05, 3.02, 0.73, 1.49, -116.09);
  for (let i = 0; i < 23; i++) panel(shadow, 49.05, 2.31+i*0.064, 0.73, 0.009, -116.1);
  s.add(WREATH, "#224733", -116.17, 3.39, 49.05, 0.49, 0.49, 0.49, 0, Math.PI/2);
  text.write("17", -116.08, 2.17, 49.05, 0.11, "w");
  panel("#8b1621", 49.05, 2.03, 0.76, 0.12, -116.06);
  panel("#b28948", 49.05, 1.87, 0.28, 0.06, -116.08);
  s.add(SNOW_CLUMP, "#ac8043", -116.12, 2.72, 48.61, 0.06, 0.06, 0.06);
  panel(trim, 50.95, 2.86, 1.16, 2.22, -113.88, 0.18);
  panel("#e9a870", 50.95, 3.19, 0.77, 1.19, -113.96);
  panel(trim, 50.95, 3.19, 0.8, 0.05, -113.99);
  text.write("19", -114, 2.41, 50.95, 0.12, "w");
  for (const x of [-116.1, -117.39]) panel(trim, 50, 2.18+(x+116.1)*0.5, 0.055, 0.9, x);
  s.add(UNIT_BOX, trim, -116.75, 2.31, 50, 1.57, 0.06, 0.06, 0, 0, Math.atan(0.5));
}

function porch(solid: Mesher, winter: Mesher, text: Lettering, box: WorldBox): void {
  const face = facingOf(box) ?? "s";
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const top = box.y + box.hy;
  const width = (alongX ? box.hx : box.hz) * 2;
  const depth = (alongX ? box.hz : box.hx) * 2;
  /** A box placed by metres along the house wall and metres out from the middle of the deck. */
  const part = (color: string, along: number, y: number, out: number, w: number, h: number, d: number, pitch = 0) => {
    const x = alongX ? box.x + along : box.x + ox * out;
    const z = alongX ? box.z + oz * out : box.z + along;
    // The roof falls away from the house.
    solid.add(UNIT_BOX, color, x, y, z, alongX ? w : d, h, alongX ? d : w, alongX ? oz * pitch : 0, 0, alongX ? 0 : -ox * pitch);
  };
  if(box.id==="b0179-porch" || box.id==="sixth-return"){
    const dark="#252c34";
    part("#877971",0,top/2,0,width,top,depth);
    part("#ddd9cc",0,top-0.08,0,width,0.15,depth+0.07);
    part(dark,0,4.26,0,width,0.17,depth+0.25);
    part(SNOW_COLOR,0,4.41,0,width+0.12,0.16,depth+0.32,0.09);
    for(const u of [-width/2+0.12,width/2-(alongX?1.25:0.12)]) part(dark,u,3,0.96,0.15,2.5,0.15);
    if(alongX){
      part(dark,-2.16,3,0.94,5.42,2.5,0.14);
      for(let i=0;i<5;i++) part(GLASS,-4.31+i*1.07,3.34,1.04,0.96,1.56,0.07);
      part(dark,0.6,3,0.96,0.16,2.5,0.16);
      // Use the landing's diagonal for the ridge, eaves and number plate.
      const yaw=-Math.PI/4, ridge=cornerPoint(-0.8);
      solid.add(UNIT_BOX,dark,ridge.x,4.27,ridge.z,3.14,0.17,3.4,0,yaw);
      solid.add(GABLE,PORCH_TRIM,ridge.x,4.9,ridge.z,3.14,1.1,3.4,0,yaw);
      for(const sign of [-1,1]){
        const roof=cornerPoint(-0.8,sign*0.84);
        const slope=-sign*Math.atan2(1.1,1.57);
        solid.add(UNIT_BOX,dark,roof.x,4.87,roof.z,2.08,0.13,3.66,0,yaw,slope);
        solid.add(UNIT_BOX,SNOW_COLOR,roof.x,5,roof.z,2.09,0.14,3.68,0,yaw,slope);
      }
      const plate=cornerPoint(0.94), digits=cornerPoint(1.01);
      solid.add(UNIT_BOX,dark,plate.x,4.69,plate.z,0.83,0.35,0.11,0,yaw);
      text.write("100",digits.x,4.69,digits.z,0.26,"ne");
    }else{
      part(dark,0,2.66,0.96,width,0.08,0.1);
      for(let i=-15;i<=15;i++)part(dark,i*0.2,2.21,0.96,0.038,0.91,0.038);
    }
    return;
  }
  if (box.id === "b0268-porch") {
    part(box.color!,0,box.y,0,width,box.hy*2,depth);
    part("#c1b6a8",0,top-0.04,0,width+0.05,0.08,depth+0.06);
    for(const side of [-1,1]) part(SNOW_COLOR,side*(width/2-0.1),top+0.025,0,0.21,0.06,depth);
    return;
  }
  if (box.address === DUTCH_COLONIAL) return brickPierPorch(solid, text, box, face, part, { top, width, depth });
  if (THIRD_ROW.includes(box.id.replace(/-porch$/, ""))) return openStoop(part, { top, width, depth });
  const raised = box.variant?.startsWith("porch-hi") ?? false;
  const fv = FAIRVIEW.get(box.id);
  const pick = seeded(`${box.id}/life`);
  // On Fairview some porches kept their turned wooden rails and others had black iron put in.
  const iron = fv !== undefined && fv > 1 && (fv === 3 || fv === 4 || pick() < 0.45);
  const railColor = iron ? IRON : PORCH_TRIM;
  const railThick = iron ? 0.04 : 0.07;
  if (raised) {
    // White lattice (brick on Fairview) below a deck of grey boards; the stairs are boxes of their own.
    part(fv === undefined ? "#e2ded4" : "#6d372d", 0, (top - 0.12) / 2, 0, width, top - 0.12, depth);
    part("#8f8a82", 0, top - 0.06, 0.04, width, 0.12, depth + 0.08);
  } else {
    part(box.color ?? "#8f8a82", 0, top/2, 0, width, top, depth);
    part("#a8a399", 0, top / 4, depth / 2 + 0.22, Math.min(1.5, width), top / 2, 0.44);
  }

  // An odd number of bays, so the middle one is open in front of the door.
  const bays = fv !== undefined ? 1 : Math.max(1, 2 * Math.round((width / 2.6 - 1) / 2) + 1);
  const span = width - 0.16;
  const edge = depth / 2 - 0.08;
  const postX = (i: number) => -span / 2 + (span * i) / bays;
  for (let i = 0; i <= bays; i++) part(PORCH_TRIM, postX(i), top + PORCH_CLEAR / 2, edge, raised ? 0.2 : 0.14, PORCH_CLEAR, raised ? 0.2 : 0.14);
  for (let i = 0; i <= bays; i++) {
    part(PORCH_TRIM, postX(i), top + 0.18, edge, 0.26, 0.36, 0.26);
    part(PORCH_TRIM, postX(i), top + PORCH_CLEAR - 0.19, edge, 0.32, 0.12, 0.28);
  }
  // The opening in the rail: the whole middle bay, or on a raised porch just the head of the stairs.
  const gap = raised ? Math.min(0.7, span / 2) : span / bays / 2;
  const jason=box.address===GOTHIC_BRICK;
  const entry = jason ? JASON_ENTRY : fv === undefined ? 0 : fairviewDoor(fv);
  const runs: [number, number][] = bays === 1 && !raised ? [] : [[-span / 2, entry-gap], [entry+gap, span / 2]];
  const screened = SCREENED_PORCHES.includes(box.address ?? "");
  // Keep props against a post or the wall, outside the route up the steps.
  const decor = seeded(box.id+"/january");
  const corner = (entry ? -Math.sign(entry) : decor()<0.5 ? -1 : 1)*(width/2-0.57);
  const item = decor();
  if(jason){
    const wood="#95603e", u=1.77;
    for(let i=0;i<6;i++){
      part(wood,u,top+0.49,-0.29+i*0.095,1.79,0.05,0.081);
      part(wood,u,top+0.57+i*0.097,-0.33-i*0.018,1.79,0.081,0.055);
    }
    part("#67402f",u,top+0.42,0.19,1.84,0.1,0.07);
    for(const side of [-1,1]){
      const end=u+side*0.86;
      part(wood,end,top+0.75,-0.06,0.105,0.07,0.72);
      part(wood,end,top+0.6,0.18,0.06,0.3,0.06);
      part("#543421",end,top+0.76,-0.37,0.07,0.68,0.06,0.17);
      const joint=new THREE.Vector3(box.x,top+1.2,box.z+end);
      for(const v of [-0.31,0.21]) limb(solid,DISC,IRON,joint,new THREE.Vector3(box.x+v,top+0.47,box.z+end),0.013);
      part(IRON,end,top+1.9,0,0.021,1.41,0.021);
    }
    text.write("32",box.x-box.hx+0.15,top+0.48,box.z+entry,0.14,face);
  } else if (!screened && width>3.6) {
    if (item<0.29) {
      // A molded plastic sled with rolled sides and a hand hold.
      const paint = decor()<0.58 ? "#bc2a21" : "#166ea4";
      const piece = (color:string, u:number, h:number, w:number, tall:number, d:number) =>
        part(color,corner+u,top+h,edge-0.15-h*0.2,w,tall,d,-0.2);
      piece(paint,0,0.57,0.49,1.16,0.06);
      for (const side of [-1,1]) {
        piece(paint,side*0.24,0.57,0.055,1.12,0.13);
        piece("#ede4c5",side*0.16,1.14,0.022,0.21,0.04);
      }
      piece("#ede4c5",0,1.24,0.34,0.025,0.04);
    } else if (item<0.6) {
      const out = edge-0.21;
      part("#943627",corner,top+0.19,out,0.48,0.37,0.09);
      part("#b6bcc0",corner,top+0.03,out+0.04,0.5,0.055,0.055);
      part("#a67946",corner,top+0.83,out-0.09,0.05,1.09,0.05,-0.16);
      for (const side of [-1,1]) part("#243337",corner+side*0.075,top+1.4,out-0.18,0.03,0.16,0.04);
      for (const h of [1.32,1.48]) part("#243337",corner,top+h,out-0.18,0.18,0.035,0.04);
    }
    if (decor()<0.47) {
      const u = (corner>0 ? -1 : 1)*(gap+0.15);
      part("#3877ad",u,top+0.06,edge-0.25,0.42,0.115,0.16);
      part("#e0d9c4",u+0.19,top+0.06,edge-0.25,0.065,0.097,0.135);
      part("#202e39",u,top+0.065,edge-0.25,0.014,0.12,0.17);
    }
    const winterLife=seeded(box.id+"/delivery");
    if(item>=0.6 && winterLife()<0.72){
      // Open blue recycling tub with a rim, bundled papers and two glass bottles.
      const out=edge-0.37;
      part("#295888",corner,top+0.17,out,0.56,0.34,0.4);
      part("#457ab0",corner,top+0.34,out,0.59,0.045,0.43);
      part("#193853",corner,top+0.365,out,0.51,0.012,0.36);
      for(let i=0;i<4;i++) part(i%2?"#aaa89b":"#e3dac5",corner-0.09,top+0.38+i*0.021,out,0.29,0.02,0.29);
      for(const v of [-0.08,0.07]){
        part("#254d38",corner+0.17,top+0.42,out+v,0.082,0.115,0.08);
        part("#376448",corner+0.17,top+0.51,out+v,0.039,0.07,0.04);
      }
    }
    if(runs.length && winterLife()<0.42){
      const paint=winterLife()<0.5?"#a22535":"#274581";
      const hook=(corner>0?-1:1)*(gap+0.43);
      for(const side of [-1,1]){
        const u=hook+side*0.103;
        part(paint,u,top+0.877,edge,0.123,0.057,0.18);
        part(paint,u,top+0.778,edge+0.087,0.128,0.19,0.067);
        part(paint,u+side*0.075,top+0.793,edge+0.09,0.055,0.082,0.054);
        part("#ece0c1",u,top+0.849,edge+0.089,0.131,0.026,0.071);
      }
    }
    if(!raised && winterLife()<0.37){
      // A rolled delivery beside the front step, lightly buried at one end.
      const x=box.x+(alongX?corner:ox*(edge+0.55)),z=box.z+(alongX?oz*(edge+0.55):corner);
      solid.add(DISC,"#dad6c7",x,0.064,z,0.074,0.39,0.074,alongX?0:Math.PI/2,0,alongX?Math.PI/2:0);
      solid.add(DISC,"#aa4a30",x,0.064,z,0.077,0.025,0.077,alongX?0:Math.PI/2,0,alongX?Math.PI/2:0);
      solid.add(CRUST,SNOW_COLOR,x+(alongX?0.16:0),0.095,z+(alongX?0:0.16),0.115,0.065,0.11);
    }
    // A few evergreen swags still tied to the rail with red bows.
    if (runs.length && decor()<0.28) {
      for (const [a,b] of runs) {
        if (b-a<0.9) continue;
        for (let j=0;j<7;j++) {
          const f=j/6;
          part("#244530",a+(b-a)*f,top+0.85-0.19*Math.sin(f*Math.PI),edge+0.06,(b-a)/6+0.02,0.13,0.08);
        }
        part("#a52027",(a+b)/2,top+0.68,edge+0.11,0.19,0.11,0.07);
      }
    }
  }

  if (screened) {
    // Screened in: a boarded knee wall, then dark insect screen up to the header, in white frames,
    // across the front and down both ends, with a screen door at the head of the stairs.
    const knee = top + 0.75;
    const head = top + PORCH_CLEAR - 0.14;
    const panel = (along: number, out: number, w: number, d: number) => {
      part(PORCH_TRIM, along, (top + knee) / 2, out, w, knee - top, d);
      part(SCREEN, along, (knee + head) / 2, out, Math.max(0.02, w - (w > d ? 0 : 0.03)), head - knee, Math.max(0.02, d - (d > w ? 0 : 0.03)));
    };
    for (const [from, to] of runs) {
      if (to - from <= 0.1) continue;
      panel((from + to) / 2, edge, to - from, 0.05);
      const n = Math.max(1, Math.round((to - from) / 0.95));
      for (let i = 1; i < n; i++) part(PORCH_TRIM, from + ((to - from) * i) / n, (knee + head) / 2, edge, 0.06, head - knee, 0.07);
      part(PORCH_TRIM, (from + to) / 2, knee, edge, to - from, 0.08, 0.08);
    }
    for (const end of [-1, 1]) {
      panel((end * span) / 2, 0, 0.05, depth - 0.16);
      part(PORCH_TRIM, (end * span) / 2, knee, 0, 0.08, 0.08, depth - 0.16);
      part(PORCH_TRIM, (end * span) / 2, (knee + head) / 2, 0, 0.07, head - knee, 0.06);
    }
    // The screen door: a white frame with a rail across the middle.
    const doorTop = top + 2.05;
    part(SCREEN, 0, (top + doorTop) / 2, edge, gap * 2, doorTop - top, 0.03);
    for (const side of [-1, 1]) part(PORCH_TRIM, side * (gap - 0.04), (top + head) / 2, edge, 0.08, head - top, 0.07);
    for (const y of [top + 0.06, top + 0.95, doorTop]) part(PORCH_TRIM, 0, y, edge, gap * 2, 0.1, 0.06);
    part(SCREEN, 0, (doorTop + head) / 2, edge, gap * 2, head - doorTop, 0.03);
  }
  for (const y of screened ? [] : [top + 0.85, top + (raised ? 0.12 : 0.42)]) {
    for (const [from, to] of runs) if (to - from > 0.1) part(railColor, (from + to) / 2, y, edge, to - from, railThick, railThick - 0.01);
    // Rails down both ends, which also part one row home's porch from the next.
    for (const end of [-1, 1]) part(railColor, (end * span) / 2, y, 0, railThick - 0.01, railThick, depth - 0.16);
  }
  if (!screened) {
    for (const [from, to] of runs) {
      const n = Math.floor((to - from) / (iron ? 0.2 : 0.28));
      for (let i = 1; i < n; i++) part(railColor, from + ((to - from) * i) / n, top + (raised ? 0.48 : 0.635), edge, iron ? 0.025 : 0.05, raised ? 0.7 : 0.43, iron ? 0.025 : 0.05);
    }
  }

  if (["b0415-porch","b0420-porch","b0423-porch"].includes(box.id)) {
    frozenEave(solid,box.id,box.x-box.hx-0.4,box.z,width,top+PORCH_CLEAR+0.18);
    if (!screened) for (const [a,b] of runs) if (b>a)
      solid.add(DRIFT,SNOW_COLOR,box.x-edge,top+0.9,box.z+(a+b)/2,0.066,0.055,(b-a)/2);
  } else {
    const thaw = seeded(box.id+"/gutter");
    const lip = depth/2+0.38;
    const level = top+PORCH_CLEAR+0.11;
    const along = (u: number, out: number) => [
      box.x+(alongX ? u : ox*out), box.z+(alongX ? oz*out : u)
    ] as const;
    // Patches of snow above the gutter. Only some downspouts freeze over.
    const icy = thaw()<0.72;
    for (let u=-width/2+0.48; u<width/2; u+=0.82+thaw()*0.65) {
      const [x,z] = along(u,lip-0.09);
      const size = 0.39+thaw()*0.29;
      winter.add(CRUST,SNOW_COLOR,x,level+0.09,z,alongX ? size : 0.18,0.08+thaw()*0.09,alongX ? 0.18 : size);
      if (!icy || thaw()<0.5) continue;
      const longest = 0.21+thaw()*0.45;
      for (let k=-2; k<=2; k++) {
        const [px,pz] = along(u+k*0.083+thaw()*0.03,lip+0.026);
        const height = longest*(k===0 ? 1 : 0.16+thaw()*0.63);
        const r = 0.015+height*0.047;
        winter.add(ICE_TIP,k%2 ? "#bcd6e9" : "#e3f3fc",px,level-height/2,pz,r,height,r,Math.PI);
      }
    }
    if (!screened) for (const [a,b] of runs) {
      if (b-a<0.15) continue;
      const [x,z] = along((a+b)/2,edge);
      winter.add(CRUST,SNOW_COLOR,x,top+0.89,z,alongX ? (b-a)/2 : 0.07,0.067,alongX ? 0.07 : (b-a)/2);
    }
  }
  const roofDepth = depth + 0.35;
  part("#a8adae", 0, top + PORCH_CLEAR + 0.04, depth / 2 + 0.36, width + 0.3, 0.11, 0.12);
  const roofY = top + PORCH_CLEAR + 0.08 + (PORCH_PITCH * roofDepth) / 2;
  part(PORCH_TRIM, 0, top + PORCH_CLEAR - 0.07, edge, width, 0.14, 0.14);
  if (fv === undefined) {
    part(PORCH_TRIM, 0, roofY, 0.17, width + 0.3, 0.14, roofDepth, PORCH_PITCH);
    part(SNOW_COLOR, 0, roofY + 0.13, 0.12, width + 0.2, 0.13, roofDepth - 0.15, PORCH_PITCH);
  } else {
    // Red tin, bare along the eave where the snow has slid back.
    part(TIN_RED, 0, roofY, 0.17, width + 0.3, 0.14, roofDepth, PORCH_PITCH);
    part(SNOW_COLOR, 0, roofY + 0.13, -0.05, width + 0.2, 0.13, roofDepth - 0.5, PORCH_PITCH);
    fairviewPorch(solid, box, face, fv, part, pick, { top, width, depth, edge });
    return;
  }

  if(jason) return;
  const plate = 0.21;
  numberPlate(solid, text, box, face, box.x + ox * (alongX ? 0 : edge + 0.08), top + PORCH_CLEAR - 0.14 - (plate + 0.075) / 2, box.z + oz * (alongX ? edge + 0.08 : 0), plate);
}

type PorchPart = (color: string, along: number, y: number, out: number, w: number, h: number, d: number, pitch?: number) => void;

/** What the photographs show on the Fairview porches: the number by the steps, and what was kept out there. */
function fairviewPorch(solid: Mesher, box: WorldBox, face: Facing, fv: number, part: PorchPart, pick: () => number, size: { top: number; width: number; depth: number; edge: number }): void {
  const { top, width, depth, edge } = size;
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  /** A point given by metres along the house wall and metres out from the middle of the deck. */
  const at = (along: number, out: number): [number, number] => [alongX ? box.x + along : box.x + ox * out, alongX ? box.z + oz * out : box.z + along];
  /** A disc standing on edge, its flat sides facing along the wall or out from it. */
  const wheel = (color: string, along: number, y: number, out: number, r: number, thick: number) => {
    const [x, z] = at(along, out);
    if (alongX) solid.add(DISC, color, x, y, z, r, thick, r, Math.PI / 2, 0, 0);
    else solid.add(DISC, color, x, y, z, r, thick, r, 0, 0, Math.PI / 2);
  };

  part(PORCH_TRIM, 0, top - 0.3, depth / 2 + 0.02, width, 0.5, 0.04);
  part(PORCH_TRIM, 0, top + PORCH_CLEAR - 0.05, edge + 0.13, width, 0.20, 0.22);
  part("#f4ecdb", 0, top + PORCH_CLEAR + 0.04, edge + 0.20, width, 0.07, 0.22);
  const windowSide = -Math.sign(fairviewDoor(fv));

  // Number 21 had a dark red awning along the porch as well.
  if (fv === 0) part(AWNING, 0, top + PORCH_CLEAR - 0.42, edge + 0.16, width - 0.3, 0.07, 0.75, 0.75);

  const photo = fv === 4; // number 29: bikes, lawn chairs and wind chimes
  const wallSide = -depth / 2 + 0.3;
  if (photo || pick() < 0.3) {
    // A bike leaning on the house wall.
    const mid = windowSide * (width / 2 - 1.05);
    const paint = photo || pick() < 0.5 ? "#b3322c" : "#2f62a8";
    for (const end of [-0.5, 0.5]) {
      wheel("#1b1c1f", mid + end, top + 0.31, wallSide, 0.31, 0.05);
      wheel("#9aa0a6", mid + end, top + 0.31, wallSide, 0.25, 0.055);
    }
    part(paint, mid, top + 0.58, wallSide, 0.95, 0.05, 0.05);
    part(paint, mid - 0.2, top + 0.44, wallSide, 0.05, 0.3, 0.05);
    part("#1b1c1f", mid - 0.22, top + 0.78, wallSide, 0.24, 0.06, 0.12);
    part("#c9ccd0", mid + 0.42, top + 0.72, wallSide, 0.05, 0.4, 0.05);
    part("#1b1c1f", mid + 0.42, top + 0.92, wallSide, 0.05, 0.05, 0.46);
  }
  if (photo || fv===3 || pick() < 0.4) {
    // A folding lawn chair in yellow and white webbing, its back to the wall.
    const mid = windowSide * (fv===3 ? 0.94 : 0.25);
    const out = -depth / 2 + 0.5;
    part("#d9b84a", mid, top + 0.4, out, 0.52, 0.05, 0.5);
    part("#ece8dd", mid, top + 0.4, out, 0.18, 0.06, 0.5);
    part("#d9b84a", mid, top + 0.72, out - 0.27, 0.52, 0.6, 0.05, -0.2);
    part("#ece8dd", mid, top + 0.72, out - 0.275, 0.18, 0.6, 0.06, -0.2);
    for (const a of [-0.25, 0.25]) for (const o of [-0.22, 0.22]) part("#c9ccd0", mid + a, top + 0.2, out + o, 0.03, 0.4, 0.03);
  }
  if (photo || pick() < 0.3) {
    // Wind chimes under the edge of the roof.
    for (let i = 0; i < 4; i++) part("#e8eaec", 0.95 + i * 0.05, top + PORCH_CLEAR - 0.5 - i * 0.04, edge - 0.3, 0.025, 0.45 + i * 0.08, 0.025);
  }
}

/** 108 E 3rd St, from a photograph: a Dutch colonial, brick below and siding above, behind a porch on brick piers. */
const DUTCH_COLONIAL = "108 E 3rd St";
const SHINGLE = "#3b3a38";
const SIDING_TAN = "#a59c88";
const PIER_BRICK = "#7c3d31";
const GAMBREL_FOOT = 3;
const GAMBREL_HEAD = 6;
/** How far the steep lower roof leans back between its foot and the top of the upper floor. */
const GAMBREL_LEAN = 1.2;

function dutchColonial(solid: Mesher, glow: Mesher, box: WorldBox, face: Facing): void {
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const W = (alongX ? box.hx : box.hz) * 2;
  const D = (alongX ? box.hz : box.hx) * 2;
  // Which way is right for someone looking at the front from the street.
  const right = alongX ? oz : -ox;
  /** A box by metres along the front, and metres back from the front wall to its middle. */
  const put = (out: Mesher, shape: THREE.BufferGeometry, color: string, along: number, y: number, back: number, w: number, tall: number, deep: number, pitch = 0) => {
    const off = D / 2 - back;
    const x = alongX ? box.x + along : box.x + ox * off;
    const z = alongX ? box.z + oz * off : box.z + along;
    out.add(shape, color, x, y, z, alongX ? w : deep, tall, alongX ? deep : w, alongX ? oz * pitch : 0, 0, alongX ? 0 : -ox * pitch);
  };
  const rnd = seeded(box.id);
  const lit = (chance: number) => (rnd() < chance ? glow : solid);

  // Brick to the top of the ground floor.
  put(solid, UNIT_BOX, PIER_BRICK, 0, GAMBREL_FOOT / 2, D / 2, W, GAMBREL_FOOT, D);
  // The sided upper floor, stepped back in thin slices so its ends follow the lean of the roof.
  const tall = GAMBREL_HEAD - GAMBREL_FOOT;
  const slices = 6;
  for (let i = 0; i < slices; i++) {
    const inset = Math.min(GAMBREL_LEAN, (((i + 1) / slices) * tall * GAMBREL_LEAN) / 2.5) + 0.06;
    put(solid, UNIT_BOX, SIDING_TAN, 0, GAMBREL_FOOT + ((i + 0.5) * tall) / slices, (inset + D) / 2, W, tall / slices, D - inset);
  }
  // The steep lower slope of the gambrel across the front.
  put(solid, UNIT_BOX, SHINGLE, 0, GAMBREL_FOOT + 1.25, GAMBREL_LEAN / 2, W + 0.3, 0.12, Math.hypot(GAMBREL_LEAN, 2.5) + 0.2, Math.atan2(2.5, GAMBREL_LEAN));

  // The long dormer that breaks through it, with its two windows.
  const dormer = W * 0.74;
  const faceBack = 0.3;
  put(solid, UNIT_BOX, SIDING_TAN, 0, (GAMBREL_FOOT + 0.25 + GAMBREL_HEAD) / 2, faceBack + 0.5, dormer, GAMBREL_HEAD - GAMBREL_FOOT - 0.25, 1);
  for (const side of [-0.28, 0.28]) {
    put(solid, UNIT_BOX, PORCH_TRIM, side * dormer, 4.65, faceBack - 0.02, 1.16, 1.5, 0.08);
    put(lit(0.4), UNIT_BOX, "#9fb6c9", side * dormer, 4.65, faceBack - 0.05, 0.96, 1.3, 0.08);
    put(solid, UNIT_BOX, PORCH_TRIM, side * dormer, 4.65, faceBack - 0.07, 0.96, 0.06, 0.08);
  }
  put(solid, UNIT_BOX, PORCH_TRIM, right * (dormer / 2 - 0.25), 4.6, faceBack - 0.05, 0.1, 2.7, 0.1);

  // A low roof over the lot, its ridge along the street, white at the eaves.
  const pitch = 0.18;
  const half = (D + 0.4) / 2;
  const mid = (D + 0.2) / 2;
  const eave = GAMBREL_HEAD + 0.05;
  for (let k = 0; k < 3; k++) {
    const top = eave + 0.25 + k * 0.3;
    const reach = half - (top - eave) / Math.tan(pitch);
    if (reach > 0.2) put(solid, UNIT_BOX, SIDING_TAN, 0, top - 0.15 - 0.03, mid, W, 0.3, reach * 2);
  }
  for (const dir of [-1, 1]) {
    const y = eave + (Math.tan(pitch) * half) / 2 + 0.05;
    put(solid, UNIT_BOX, SHINGLE, 0, y, mid + (dir * half) / 2, W + 0.7, 0.1, half / Math.cos(pitch) + 0.05, -dir * pitch);
    put(solid, UNIT_BOX, SNOW_COLOR, 0, y + 0.11, mid + dir * (half / 2 - 0.1), W + 0.6, 0.13, half / Math.cos(pitch) - 0.2, -dir * pitch);
  }
  put(solid, UNIT_BOX, PORCH_TRIM, 0, GAMBREL_HEAD, -0.12, W + 0.7, 0.18, 0.1);
  put(solid, UNIT_BOX, "#7a4a3a", -right * W * 0.3, 7.3, D * 0.62, 0.7, 1.6, 0.7);

  // Ground floor, under the porch: a wide window on the left and the door on the right, each under an arch.
  const floor = 0.3;
  const arch = (along: number, y: number, half: number) => {
    const off = D / 2 + 0.04;
    const x = alongX ? box.x + along : box.x + ox * off;
    const z = alongX ? box.z + oz * off : box.z + along;
    if (alongX) solid.add(DISC, PORCH_TRIM, x, y, z, half, 0.08, 0.26, Math.PI / 2, 0, 0);
    else solid.add(DISC, PORCH_TRIM, x, y, z, 0.26, 0.08, half, 0, 0, Math.PI / 2);
  };
  const door = right * W * 0.15;
  arch(door, floor + 2.05, 0.5);
  put(solid, UNIT_BOX, PORCH_TRIM, door, floor + 1.03, -0.04, 1, 2.06, 0.08);
  for (const y of [0.55, 1.45]) for (const side of [-0.22, 0.22]) put(solid, UNIT_BOX, "#d6d2c6", door + side, floor + y, -0.07, 0.3, 0.62, 0.06);
  const win = -right * W * 0.14;
  arch(win, floor + 2.25, 0.88);
  put(solid, UNIT_BOX, PORCH_TRIM, win, floor + 1.55, -0.04, 1.76, 1.5, 0.08);
  for (const side of [-0.42, 0.42]) put(lit(0.7), UNIT_BOX, "#9fb6c9", win + side, floor + 1.55, -0.07, 0.74, 1.3, 0.08);
  put(solid, UNIT_BOX, PORCH_TRIM, win, floor + 1.55, -0.09, 1.6, 0.06, 0.08);
  // The black mailbox beside the door.
  put(solid, UNIT_BOX, "#1b1c1f", door - right * 0.85, floor + 1.4, -0.07, 0.22, 0.32, 0.12);

  backWall(solid, glow, box, face, 1, 0);
  sideWalls(solid, glow, box, face, 0);
}

/** The porch at 108 E 3rd St: brick piers with clustered white posts, white rails, and steps to the right. */
function brickPierPorch(solid: Mesher, text: Lettering, box: WorldBox, face: Facing, part: PorchPart, size: { top: number; width: number; depth: number }): void {
  const { top, width, depth } = size;
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const right = alongX ? oz : -ox;
  const edge = depth / 2 - 0.3;
  part("#8f8a82", 0, box.y, 0, width, box.hy * 2, depth);

  const pier = 0.85;
  const middle = -0.02 * width;
  const ends = width / 2 - pier / 2;
  for (const at of [-ends, middle, ends]) {
    const a = right * at;
    part(PIER_BRICK, a, (top + 0.9) / 2, edge, pier, top + 0.9, 0.6);
    part("#b9b3a6", a, top + 0.94, edge, pier + 0.1, 0.08, 0.7);
    for (const o of [-0.24, 0, 0.24]) part(PORCH_TRIM, a + o, top + 0.98 + (PORCH_CLEAR - 0.98) / 2, edge, 0.09, PORCH_CLEAR - 0.98, 0.09);
    for (const y of [top + 1.03, top + PORCH_CLEAR - 0.2]) part(PORCH_TRIM, a, y, edge, 0.62, 0.1, 0.13);
  }
  part(PORCH_TRIM, 0, top + PORCH_CLEAR - 0.07, edge, width, 0.14, 0.3);

  // White rails between the piers, open at the steps in front of the door.
  const stepFrom = 0.09 * width;
  const stepTo = 0.34 * width;
  const runs: [number, number][] = [[-ends + pier / 2, middle - pier / 2], [middle + pier / 2, stepFrom], [stepTo, ends - pier / 2]];
  for (const [from, to] of runs) {
    if (to - from < 0.15) continue;
    const mid = (right * (from + to)) / 2;
    part(PORCH_TRIM, mid, top + 0.85, edge, to - from, 0.08, 0.07);
    part(PORCH_TRIM, mid, top + 0.14, edge, to - from, 0.07, 0.06);
    const n = Math.max(2, Math.round((to - from) / 0.15));
    for (let i = 1; i < n; i++) part(PORCH_TRIM, right * (from + ((to - from) * i) / n), top + 0.5, edge, 0.045, 0.66, 0.045);
  }
  for (const at of [stepFrom, stepTo]) part(PORCH_TRIM, right * at, top + 0.48, edge, 0.11, 0.96, 0.11);
  for (const end of [-1, 1]) {
    part(PORCH_TRIM, end * (width / 2 - 0.06), top + 0.85, -0.3, 0.07, 0.08, depth - 0.6);
    part(PORCH_TRIM, end * (width / 2 - 0.06), top + 0.14, -0.3, 0.06, 0.07, depth - 0.6);
  }
  part("#8f8a82", (right * (stepFrom + stepTo)) / 2, top / 4, depth / 2 + 0.2, stepTo - stepFrom, top / 2, 0.4);

  // The main roof sweeps down over the porch: dark shingle at the eave, snow further up.
  const pitch = 0.22;
  const roofDepth = depth + 0.45;
  const eave = top + PORCH_CLEAR + 0.07;
  const roofY = eave + (Math.tan(pitch) * roofDepth) / 2 + 0.03;
  part(SHINGLE, 0, roofY, 0.2, width + 0.4, 0.12, roofDepth / Math.cos(pitch), pitch);
  part(SNOW_COLOR, 0, roofY + 0.16, -0.1, width + 0.3, 0.13, roofDepth / Math.cos(pitch) - 0.6, pitch);
  part(PORCH_TRIM, 0, eave - 0.04, depth / 2 + 0.42, width + 0.4, 0.14, 0.06);

  // The number runs down the posts between the window and the door.
  const digits = (box.address ?? "").split(" ")[0] ?? "";
  const size0 = 0.2;
  const a = right * middle;
  const out = edge + 0.07;
  part(PLATE, a, top + 1.72, out, 0.22, digits.length * size0 + 0.08, 0.04);
  [...digits].forEach((d, i) => {
    const x = alongX ? box.x + a : box.x + ox * (out + 0.03);
    const z = alongX ? box.z + oz * (out + 0.03) : box.z + a;
    text.write(d, x, top + 1.72 + ((digits.length - 1) / 2 - i) * size0, z, size0 - 0.03, face);
  });
}

/** 32 E 4th St, from a photograph: old brick under a slate roof, with a steep pointed gable over the middle window. */
const GOTHIC_BRICK = "32 E 4th St";
const SLATE = "#4b4d52";
const OLD_BRICK = "#7a3a30";

function gothicBrick(solid: Mesher, glow: Mesher, box: WorldBox, face: Facing, brick:Mesher): void {
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const W = (alongX ? box.hx : box.hz) * 2;
  const D = (alongX ? box.hz : box.hx) * 2;
  /**
   * A shape by metres along the front, and metres back from the front wall to its middle.
   * `pitch` tips it down toward the street, `roll` tips it down toward the +along end.
   */
  const put = (out: Mesher, shape: THREE.BufferGeometry, color: string, along: number, y: number, back: number, w: number, tall: number, deep: number, pitch = 0, roll = 0) => {
    const off = D / 2 - back;
    const x = alongX ? box.x + along : box.x + ox * off;
    const z = alongX ? box.z + oz * off : box.z + along;
    out.add(shape, color, x, y, z, alongX ? w : deep, tall, alongX ? deep : w, alongX ? oz * pitch : roll, 0, alongX ? -roll : -ox * pitch);
  };
  /** A gable whose triangle faces the street: `w` wide, `deep` from front to back. */
  const gable = (out: Mesher, color: string, along: number, y: number, back: number, w: number, tall: number, deep: number) => {
    const off = D / 2 - back;
    const x = alongX ? box.x + along : box.x + ox * off;
    const z = alongX ? box.z + oz * off : box.z + along;
    out.add(GABLE, color, x, y, z, w, tall, deep, 0, alongX ? 0 : Math.PI / 2, 0);
  };
  const rnd = seeded(box.id);
  const lit = (chance: number) => (rnd() < chance ? glow : solid);
  // The house stands on a rise, its porch up a flight of steps.
  const raised = /up-[nsew]$/.test(box.variant ?? "");
  const floor = raised ? RAISE : 0.3;
  const eave = floor + 5.1;
  const shell=wallGeometry(box.hx*2,eave,box.hz*2);
  brick.add(shell,OLD_BRICK,box.x,eave/2,box.z,1,1,1);
  shell.dispose();

  // The main roof, its ridge along the street, with brick gable ends: slate at the edges, snow above.
  const pitch = 0.42;
  const rise = Math.tan(pitch) * (D / 2);
  solid.add(GABLE, OLD_BRICK, box.x, eave + rise / 2, box.z, alongX ? W : D, rise, alongX ? D : W, 0, alongX ? Math.PI / 2 : 0, 0);
  const slope = D / 2 / Math.cos(pitch);
  for (const dir of [-1, 1]) {
    const back = D / 2 + (dir * D) / 4;
    put(solid, UNIT_BOX, SLATE, 0, eave + rise / 2 + 0.06, back + dir * 0.15, W + 0.5, 0.1, slope + 0.35, -dir * pitch);
    put(solid, UNIT_BOX, SNOW_COLOR, 0, eave + rise / 2 + 0.2, back - dir * 0.2, W + 0.1, 0.14, slope - 0.5, -dir * pitch);
  }
  put(solid, UNIT_BOX, PORCH_TRIM, 0, eave - 0.06, -0.06, W + 0.4, 0.16, 0.1);

  // The steep gable over the middle of the front, white along its edges.
  const gw = 3.2;
  const gh = 3.3;
  const gd = 3.6;
  const steep = Math.atan2(gh, gw / 2);
  const run = Math.hypot(gh, gw / 2);
  const peak=GABLE.clone().scale(gw,gh,gd).rotateY(Math.PI/2);
  const {position,uv}=peak.attributes;
  for(let i=0;i<position!.count;i++)
    uv!.setXY(i,(box.hz-position!.getZ(i))/1.92,(position!.getY(i)+gh/2+eave)/1.92);
  brick.add(peak,OLD_BRICK,box.x+box.hx-gd/2+0.04,eave+gh/2,box.z,1,1,1);
  peak.dispose();
  for (const side of [-1, 1]) {
    put(solid, UNIT_BOX, SLATE, (side * gw) / 4 + side * 0.1, eave + gh / 2 + 0.02, gd / 2 - 0.02, run + 0.5, 0.1, gd + 0.2, 0, side * steep);
    put(solid, UNIT_BOX, PORCH_TRIM, (side * gw) / 4 + side * 0.11, eave + gh / 2 + 0.01, -0.12, run + 0.52, 0.2, 0.12, 0, side * steep);
  }
  // Its window comes to a point.
  put(solid, UNIT_BOX, PORCH_TRIM, 0, eave + 1.15, -0.07, 0.8, 0.9, 0.08);
  gable(solid, PORCH_TRIM, 0, eave + 1.9, -0.07, 0.8, 0.6, 0.08);
  put(lit(0.3), UNIT_BOX, "#9fb6c9", 0, eave + 1.17, -0.1, 0.58, 0.74, 0.08);
  gable(solid, "#9fb6c9", 0, eave + 1.75, -0.1, 0.58, 0.42, 0.08);
  put(solid, UNIT_BOX, "#b9b3a6", 0, eave + 0.66, -0.1, 0.96, 0.08, 0.16);

  // Tall windows under shallow brick arches, three upstairs and two beside the door.
  const arch = (along: number, y: number, half: number) => {
    const off = D / 2 + 0.04;
    const ax = alongX ? box.x + along : box.x + ox * off;
    const az = alongX ? box.z + oz * off : box.z + along;
    if (alongX) solid.add(DISC, PORCH_TRIM, ax, y, az, half, 0.08, 0.2, Math.PI / 2, 0, 0);
    else solid.add(DISC, PORCH_TRIM, ax, y, az, 0.2, 0.08, half, 0, 0, Math.PI / 2);
  };
  const tallWindow = (along: number, y: number, chance: number) => {
    arch(along, y + 0.85, 0.52);
    put(solid, UNIT_BOX, PORCH_TRIM, along, y, -0.04, 1.04, 1.76, 0.08);
    put(lit(chance), UNIT_BOX, "#9fb6c9", along, y, -0.07, 0.84, 1.58, 0.08);
    put(solid, UNIT_BOX, PORCH_TRIM, along, y, -0.09, 0.84, 0.06, 0.08);
  };
  for (const side of [-0.33, 0, 0.33]) tallWindow(side * W, floor + 3.75, 0.35);
  for (const side of [0, 0.33]) tallWindow(side * W, floor + 1.6, 0.7);
  panel(solid,box,face,PORCH_TRIM,JASON_ENTRY,floor+1.1,1.18,2.2);
  panel(solid,box,face,"#ada89e",JASON_ENTRY,floor+1.06,1,2.11,0.08);
  panel(solid,box,face,GLASS,JASON_ENTRY,floor+1.45,0.87,1.18,0.13);
  panel(solid,box,face,PORCH_TRIM,JASON_ENTRY,floor+1.4,0.9,0.045,0.18);
  panel(solid,box,face,"#27272b",JASON_ENTRY+0.47,floor+1,0.05,0.2,0.18);
  panel(solid,box,face,"#353337",JASON_ENTRY+0.97,floor+1.12,0.48,0.26,0.12);

  backWall(solid, glow, box, face, 1, raised ? RAISE : 0);
  sideWalls(solid, glow, box, face, raised ? RAISE : 0);
}

/** The 200 block of E 3rd St, from a photograph: plain brick rows up a bank, with stoops and no porch roofs. */
const THIRD_ROW = [
  // 200 to 216, then 211 to 235 across the street. Each run starts on an even place, so its doors pair up.
  ...["b0805", "b0807", "b0809", "b0812", "b0815", "b0818", "b0821", "b0824", "b0827", ""],
  ...["b0810", "b0813", "b0816", "b0819", "b0822", "b0825", "b0828", "b0829", "b0830", "b0832", "b0833", "b0835", "b0838"],
];
const FIRE_WALL = "#c9c2b4";
const AIR_CON = "#d8d6cf";

function brickRow(solid: Mesher, glow: Mesher, text: Lettering, box: WorldBox, face: Facing, n: number): void {
  const [ox, oz] = OUT[face];
  const alongX = oz !== 0;
  const right = alongX ? oz : -ox;
  const W = (alongX ? box.hx : box.hz) * 2;
  const D = (alongX ? box.hz : box.hx) * 2;
  const h = box.hy * 2;
  const floor = RAISE;
  /** A box by metres along the front (to the viewer's right), and metres back from the front wall to its middle. */
  const put = (out: Mesher, color: string, along: number, y: number, back: number, w: number, tall: number, deep: number) => {
    const off = D / 2 - back;
    const a = right * along;
    out.box(color, alongX ? box.x + a : box.x + ox * off, y, alongX ? box.z + oz * off : box.z + a, alongX ? w : deep, tall, alongX ? deep : w);
  };
  const rnd = seeded(box.id);
  const lit = (chance: number) => (rnd() < chance ? glow : solid);
  put(solid, box.color ?? "#7b3f33", 0, h / 2, D / 2, W, h, D);
  put(solid, SNOW_COLOR, 0, h + 0.1, D / 2 + 0.2, W - 0.4, 0.2, D - 0.8);

  // A strip of dark shingles along the roofline, and the fire walls that stand up through it between homes.
  put(solid, SHINGLE, 0, h - 0.36, -0.05, W, 0.8, 0.14);
  put(solid, SNOW_COLOR, 0, h + 0.08, 0.02, W, 0.12, 0.34);
  put(solid, PORCH_TRIM, 0, h - 0.8, -0.07, W, 0.1, 0.2);
  for (const end of [-1, 1]) {
    put(solid, FIRE_WALL, (end * W) / 2, h - 0.2, 0.05, 0.24, 1.3, 0.6);
    put(solid, SNOW_COLOR, (end * W) / 2, h + 0.5, 0.05, 0.3, 0.1, 0.66);
  }

  // Floor plans mirror down the row, so front doors come in pairs either side of a shared wall.
  const side = n % 2 ? 1 : -1;
  const door = side * 0.27 * W;
  put(solid, PORCH_TRIM, door, floor + 1.1, -0.03, 1.12, 2.2, 0.08);
  put(solid, "#e4e1d8", door, floor + 1.03, -0.06, 0.92, 2.06, 0.08);
  put(lit(0.5), GLASS, door, floor + 1.72, -0.09, 0.5, 0.26, 0.08);
  put(glow, "#ffe7a8", door - side * 0.82, floor + 1.95, -0.1, 0.13, 0.2, 0.13);
  put(solid, IRON, door - side * 0.82, floor + 2.08, -0.1, 0.17, 0.06, 0.17);
  if (box.address) numberPlate(solid, text, box, face, (alongX ? box.x + right * door : box.x + ox * (D / 2 + 0.07)), floor + 2.5, alongX ? box.z + oz * (D / 2 + 0.07) : box.z + right * door, 0.2);

  /** Twin sashes in one white frame. */
  const twin = (along: number, y: number, tall: number, chance: number) => {
    put(solid, PORCH_TRIM, along, y, -0.03, 1.96, tall + 0.16, 0.08);
    for (const half of [-0.47, 0.47]) {
      put(lit(chance), GLASS, along + half, y, -0.06, 0.84, tall, 0.08);
      put(solid, PORCH_TRIM, along + half, y, -0.08, 0.84, 0.05, 0.08);
    }
    put(solid, "#b9b3a6", along, y - tall / 2 - 0.12, -0.08, 2.1, 0.08, 0.16);
  };
  const lower = -side * 0.2 * W;
  const upper = side * 0.03 * W;
  twin(lower, floor + 1.75, 1.25, 0.65);
  twin(upper, floor + 4.4, 1.3, 0.35);
  // Window air conditioners, left in all winter.
  if (rnd() < 0.6) put(solid, AIR_CON, upper + (rnd() < 0.5 ? -0.47 : 0.47), floor + 4.4 - 0.43, -0.22, 0.62, 0.4, 0.4);
  if (rnd() < 0.4) put(solid, AIR_CON, lower + 0.47, floor + 1.75 - 0.4, -0.22, 0.62, 0.4, 0.4);

  backWall(solid, glow, box, face, 1, RAISE);
  sideWalls(solid, glow, box, face, RAISE);
}

/** The landing outside a row home's front door: brick with a concrete top and black iron rails, open to the sky. */
function openStoop(part: PorchPart, size: { top: number; width: number; depth: number }): void {
  const { top, width, depth } = size;
  part("#733a30", 0, (top - 0.1) / 2, 0, width, top - 0.1, depth);
  part("#b5b0a6", 0, top - 0.05, 0.03, width, 0.1, depth + 0.06);
  // Snow lies where nobody has walked, either side of the path to the door.
  for (const end of [-1, 1]) part(SNOW_COLOR, end * (width / 4 + 0.45), top + 0.03, -0.1, width / 2 - 1.1, 0.06, depth - 0.5);
  const edge = depth / 2 - 0.06;
  const gap = 0.75;
  for (const end of [-1, 1]) {
    const from = gap;
    const to = width / 2 - 0.04;
    for (const y of [top + 0.9, top + 0.14]) {
      part(IRON, (end * (from + to)) / 2, y, edge, to - from, 0.04, 0.04);
      part(IRON, end * to, y, 0, 0.04, 0.04, depth - 0.12);
    }
    const bars = Math.floor((to - from) / 0.2);
    for (let i = 0; i <= bars; i++) part(IRON, end * (from + ((to - from) * i) / bars), top + 0.52, edge, 0.025, 0.76, 0.025);
    part(IRON, end * from, top + 0.47, edge, 0.05, 0.94, 0.05);
  }
}

const TWIGS = ["#4a5a3e", "#56614a", "#3f4d38"];

/** A big old shrub in winter: a thicket of twigs taller than a kid, loaded with snow. */
function bigBush(solid: Mesher, box: WorldBox): void {
  const rnd = seeded(box.id);
  const base = box.y - box.hy;
  const h = box.hy * 2;
  const n = Math.max(5, Math.round((box.hx * box.hz * 4) / 1.6));
  for (let i = 0; i < n; i++) {
    const r = 0.95 + rnd() * 0.45;
    const x = box.x + (rnd() * 2 - 1) * Math.max(0, box.hx - r * 0.8);
    const z = box.z + (rnd() * 2 - 1) * Math.max(0, box.hz - r * 0.8);
    const tall = h * (0.72 + rnd() * 0.28);
    solid.add(SNOW_CLUMP, TWIGS[i % TWIGS.length]!, x, base + tall / 2, z, r, tall / 2 / 0.95, r);
    solid.add(SNOW_CLUMP, SNOW_COLOR, x, base + tall * 0.93, z, r * 0.78, 0.26, r * 0.78);
  }
}

/** A dented galvanised trash can with a lid, and a cap of snow on it. Big enough for a kid. */
function trashCan(solid: Mesher, box: WorldBox): void {
  const { x, z, hx: r } = box;
  const top = box.hy * 2;
  const drift = seeded(box.id+"/buried");
  for (let i=0; i<4; i++) {
    const a = i*1.6+drift()*0.4;
    solid.add(CRUST,SNOW_COLOR,x+r*Math.cos(a),0.04,z+r*Math.sin(a),r*1.14,top*(0.21+drift()*0.33),r);
  }
  solid.add(DISC, "#8d949b", x, top * 0.45, z, r * 0.94, top * 0.9, r * 0.94);
  for (const y of [0.06, 0.34, 0.62, 0.86]) solid.add(DISC, "#757c84", x, top * y, z, r, 0.045, r);
  solid.add(DISC, "#a2a9b0", x, top * 0.92, z, r * 1.06, 0.06, r * 1.06);
  solid.add(SNOW_CLUMP, SNOW_COLOR, x, top * 0.95, z, r * 0.9, 0.12, r * 0.9);
  for (const side of [-1, 1]) solid.box("#5f666e", x + side * r, top * 0.72, z, 0.05, 0.05, 0.2);
}

const UP = new THREE.Vector3(0, 1, 0);
const STEM = new THREE.CylinderGeometry(0.62, 1, 1, 7);
const BOUGH = new THREE.CylinderGeometry(0.54, 1, 1, 5, 1, true);
const TWIG = new THREE.CylinderGeometry(0.1, 1, 1, 3, 1, true);

/** A tapered segment with its local Y axis pointing along the branch. */
function limb(solid: Mesher, shape: THREE.BufferGeometry, color: string, a: THREE.Vector3, b: THREE.Vector3, radius: number) {
  const axis = b.clone().sub(a);
  const length = axis.length();
  solid.place(shape, color, new THREE.Matrix4().compose(
    a.clone().lerp(b, 0.5),
    new THREE.Quaternion().setFromUnitVectors(UP, axis.normalize()),
    new THREE.Vector3(radius, length, radius),
  ));
}

function bareTree(solid: Mesher, box: WorldBox) {
  const rnd = seeded(box.id);
  const top = box.hy * 2;
  const bark = rnd() < 0.5 ? TRUNK : "#604c40";
  const base = new THREE.Vector3(box.x, 0, box.z);
  const crown = base.clone().setY(top);
  limb(solid, STEM, bark, base, crown, box.hx * 1.08);
  const turn = rnd() * Math.PI * 2;
  for (let i = 0; i < 7; i++) {
    const angle = turn + i * 2.4 + rnd() * 0.35;
    const start = base.clone().setY(top * (0.64 + i * 0.06));
    const reach = (1.05 - i * 0.1) * (0.75 + rnd() * 0.4);
    const rise = 0.4 + i * 0.12 + rnd() * 0.28;
    const grow = (from: THREE.Vector3, direction: number, span: number, height: number) =>
      from.clone().add(new THREE.Vector3(Math.cos(direction) * span, height, Math.sin(direction) * span));
    const bend = grow(start, angle, reach, rise);
    const end = grow(bend, angle + rnd() - 0.5, reach * 0.75, rise * 0.74);
    limb(solid, BOUGH, bark, start, bend, 0.125);
    limb(solid, BOUGH, bark, bend, end, 0.07);
    // Snow settles on the flatter limbs, thinning out towards the tips.
    if (rise < reach * 1.3) {
      limb(solid, BOUGH, SNOW_COLOR, start.clone().setY(start.y + 0.12), bend.clone().setY(bend.y + 0.07), 0.085);
    }
    for (const side of [-1, 1]) {
      const fork = grow(bend, angle + side * 1.1, 0.42 + rnd() * 0.44, 0.65 + rnd() * 0.6);
      limb(solid, TWIG, bark, bend, fork, 0.05);
      limb(solid, TWIG, bark, end, grow(end, angle + side * 0.85, 0.28 + rnd() * 0.48, 0.35 + rnd() * 0.6), 0.042);
    }
  }
}

/** Alternating drooping tips and recesses break up the outline of each whorl. */
function firTier() {
  const tier = new THREE.ConeGeometry(1, 1, 20);
  const p = tier.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (p.getY(i) > 0 || x * x + z * z < 0.1) continue;
    const angle = Math.atan2(x, z);
    const tip = Math.cos(angle * 10) > 0;
    const scale = (tip ? 1 : 0.66) + 0.08 * Math.sin(angle * 3);
    p.setXYZ(i, x * scale, tip ? -0.56 : -0.29, z * scale);
  }
  tier.computeVertexNormals();
  return tier;
}
const FIR = firTier();

// Wind strips snow off exposed tips and leaves heavier lobes on the lee side.
const snowTiers = [0, 2.1, 4.2].map(phase => {
  const tier = firTier();
  const p = tier.attributes.position!;
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), z=p.getZ(i);
    if (x*x+z*z < 0.1) continue;
    const angle = Math.atan2(x,z);
    const load = 0.10*Math.sin(angle+phase)+0.06*Math.cos(3*angle-phase);
    p.setXYZ(i,x*(1+load),p.getY(i)-load*0.74,z*(1+load));
  }
  tier.computeVertexNormals();
  return tier;
});

function pine(solid: Mesher, box: WorldBox): void {
  const low = box.variant === "pine";
  // Stable per tree, including when the neighbourhood section is rebuilt.
  const rnd = seeded(box.id);
  const top = (box.hy * 2 + (low ? 0 : 2.05)) * (0.94 + rnd() * 0.24);
  const base = low ? top * 0.1 : Math.max(0.4, top - 4.4);
  const width = (low ? 1.75 : 1.9) * (0.87 + rnd() * 0.24);
  const tiers = 5 + Math.floor(rnd() * 3);
  const taper = 0.68 + rnd() * 0.18;
  const coverage = 0.68 + rnd() * 0.19;
  solid.add(STEM, TRUNK, box.x, top * 0.35, box.z, box.hx, top * 0.7, box.hz);
  for (let i = 0; i < tiers; i++) {
    // Keep the lowest skirt and the crown anchored while staggering the inner tiers.
    const jitter = i === 0 || i === tiers - 1 ? 0 : (rnd() - 0.5) * 0.42;
    const t = (i + jitter) / (tiers - 1);
    const r = width * (1 - taper * t) * (0.93 + rnd() * 0.14);
    const h = (top - base) * (0.42 - 0.14 * t);
    const y = base + t * (top - base - h) + h / 2;
    const turn = rnd() * Math.PI * 2;
    solid.add(FIR, i % 2 ? "#214337" : "#305748", box.x, y, box.z, r, h, r, 0, turn, 0);
    const snow = r * (coverage + rnd() * 0.1 - 0.05);
    solid.add(snowTiers[i % snowTiers.length]!, SNOW_COLOR, box.x, y + h * 0.14, box.z, snow, h * 0.82, snow, 0, turn, 0);
  }
}

/** Where two shrubs meet overhead: branches arching over the walk between them. */
function winterShrub(s:Mesher,b:WorldBox){
  const rand=seeded(b.id), clumps=Math.ceil(b.hz*1.3);
  for(let i=0;i<clumps;i++){
    const z=b.z+b.hz*((2*i+1)/clumps-1);
    const root=new THREE.Vector3(b.x+rand()-0.5,0.48,z);
    for(let stem=0;stem<8;stem++){
      const angle=stem*2.4+rand(), c=Math.cos(angle), d=Math.sin(angle);
      const bark=rand()<0.5?"#574538":"#756052";
      const fork=root.clone().add(new THREE.Vector3(c*0.45,0.88+rand()*0.9,d*0.42));
      limb(s,BOUGH,bark,root,fork,0.047+rand()*0.034);
      for(const side of [-1,1]){
        const end=fork.clone().add(new THREE.Vector3(c*0.53+side*0.25,0.9+rand()*1.15,d*0.48+side*0.24));
        limb(s,BOUGH,bark,fork,end,0.027);
        for(let j=0;j<5;j++){
          const a=end.clone().lerp(fork,j*0.18);
          const tip=a.clone().add(new THREE.Vector3(rand()-0.5,0.38+rand()*0.66,rand()-0.5));
          limb(s,TWIG,bark,a,tip,0.016);
          limb(s,TWIG,bark,a.clone().lerp(tip,0.54),tip.clone().add(new THREE.Vector3(0.26-rand()*0.52,0.14,rand()*0.5-0.25)),0.009);
        }
      }
    }
  }
}

function bushArch(s:Mesher,b:WorldBox){
  const rand=seeded(b.id);
  for(const side of [-1,1]) for(let i=0;i<7;i++){
    const x=b.x+(rand()-0.5)*2.3;
    const root=new THREE.Vector3(x,0.66,b.z+side*1.29);
    const bend=new THREE.Vector3(x+rand()*0.4,2.67+rand()*0.42,b.z+side*0.91);
    const tip=new THREE.Vector3(x-0.46+rand(),3.35+rand()*0.86,b.z-side*0.22);
    limb(s,BOUGH,"#554638",root,bend,0.045);
    limb(s,BOUGH,"#68503f",bend,tip,0.026);
    for(let j=0;j<7;j++){
      const a=bend.clone().lerp(tip,j/7);
      limb(s,TWIG,"#594437",a,a.clone().add(new THREE.Vector3(rand()-0.5,rand()*0.7+0.17,rand()-0.5)),0.014);
    }
  }
}

const HEDGE = "#2f4a33";

/** A clipped hedge with snow on its flat top. */
function hedge(solid: Mesher, box: WorldBox): void {
  if (FAIRVIEW.has(box.id.replace(/-hedge1$/, ""))) {
    const random = seeded(box.id);
    const top = box.y+box.hy;
    solid.box("#243626",box.x,box.y-0.04,box.z,2*box.hx-0.12,2*box.hy-0.08,2*box.hz-0.19);
    const n = Math.ceil(box.hz*6);
    const step = 2*box.hz/n;
    for (let i=0;i<n;i++) {
      const z = box.z-box.hz+(i+0.5)*step;
      const height = top-0.08+random()*0.06;
      for(const row of [-1,0,1]) {
        const color = ["#344b36","#293f2b","#384f35","#304530"][Math.floor(random()*4)]!;
        solid.add(DRIFT,color,box.x-0.05,box.y+row*box.hy*0.55-0.05,z,
          box.hx+random()*0.06,box.hy*0.54,step*0.88,random()*0.3);
      }
      solid.add(CRUST,SNOW_COLOR,box.x,height,z,box.hx+0.06,0.13+random()*0.05,step*1.14);
    }
    return;
  }
  if(box.id.startsWith("sixth-")){
    const along=box.hx>box.hz, n=16, pick=seeded(box.id);
    for(let i=0;i<n;i++){
      const t=2*(i+0.5)/n-1,x=box.x+(along?t*box.hx:0),z=box.z+(along?0:t*box.hz);
      const h=box.hy+pick()*0.1;
      solid.add(DRIFT,i%2?"#354431":"#293929",x,box.y,z,0.64,h+0.2,0.64);
      solid.add(CRUST,SNOW_COLOR,x,box.y+h,z,0.55,0.18,0.55);
    }
    return;
  }
  solid.box(HEDGE, box.x, box.y - 0.04, box.z, box.hx * 2, box.hy * 2 - 0.08, box.hz * 2);
  solid.box(SNOW_COLOR, box.x, box.y + box.hy - 0.03, box.z, box.hx * 2 - 0.1, 0.12, box.hz * 2 - 0.1);
}

/**
 * A car at the kerb, snowed on: a minivan with wood-grain sides or a station wagon. The box is the
 * car's outline, longer along the street; the variant ends with the way its nose points.
 */
function parkedCar(solid: Mesher, box: WorldBox): void {
  const van = box.variant?.startsWith("parked-minivan") ?? false;
  const face = (/-(n|s|e|w)$/.exec(box.variant ?? "")?.[1] ?? "n") as Facing;
  const [fx, fz] = OUT[face];
  const alongX = fx !== 0;
  const long = (alongX ? box.hx : box.hz) * 2;
  const wide = (alongX ? box.hz : box.hx) * 2;
  // Leave the front bumper clear of the utility pole at the Fairview curb.
  const clearance = box.id === "fairview-minivan" ? 0.18 : 0;
  const style = van ? "minivan" : box.variant?.startsWith("parked-sedan") ? "sedan" : "wagon";
  const cover = box.variant?.includes("-buried-") ? "buried" : box.variant?.includes("-dig-") ? "dig"
    : box.variant?.includes("-clear-") ? "clear" : "dust";
  const cap = cover === "buried" ? 0.23 : cover === "dig" ? 0.08 : 0;
  const body = vehicleBody(style, wide, long - clearance, box.hy * 2 - cap, box.color ?? "#1f2440", cover);
  body.translate(0, 0, clearance / 2);
  solid.append(body.rotateY(Math.atan2(-fx, -fz)).translate(box.x, 0, box.z));
}

/** The ONE WAY sign: black, with the white arrow pointing down the street (-Z). Read from either side. */
function oneWay(solid: Mesher, text: Lettering, box: WorldBox): void {
  const y = box.y + box.hy - 0.25;
  solid.box("#6c7178", box.x, box.y, box.z, 0.06, box.hy * 2, 0.06);
  solid.box("#15171a", box.x, y, box.z, 0.05, 0.36, 1.1);
  for (const side of [-1, 1]) {
    const x = box.x + side * 0.03;
    // The arrow: a white bar above and below the words, closing to a point at one end.
    for (const dy of [-0.11, 0.11]) solid.box("#f2f2ee", x, y + dy, box.z + 0.08, 0.01, 0.025, 0.8);
    solid.box("#f2f2ee", x, y, box.z + 0.48, 0.01, 0.245, 0.025);
    solid.add(UNIT_BOX, "#f2f2ee", x, y, box.z - 0.36, 0.01, 0.2, 0.2, Math.PI / 4, 0, 0);
    text.write("ONE WAY", box.x + side * 0.04, y, box.z + 0.08, 0.15, side < 0 ? "w" : "e");
  }
}

function schoolyardHoop(s: Mesher) {
  const {x,z,height,tilt} = stStans.hoop;
  const wood = "#795439", edge = "#543b28", red = "#a83b22";
  s.box(wood,x,2.12,z-0.85,0.2,4.24,0.2);
  s.box(SNOW_COLOR,x,4.25,z-0.85,0.22,0.04,0.22);
  for (const side of [-1,1]) {
    s.add(UNIT_BOX,edge,x+side*0.29,height+0.47,z-0.46,0.085,0.11,1,0,side*0.65);
    s.box(wood,x+side*0.57,height+0.25,z-0.09,0.1,1.1,0.1);
  }
  s.add(UNIT_BOX,wood,x,height-0.42,z-0.45,0.11,0.11,1.13,-0.8);
  for (let i=0;i<8;i++) {
    s.box(["#d0b590","#d9c09f","#ccb28d"][i%3]!,x,height-0.31+(i+0.5)*1.15/8,z,1.83,0.141,0.1);
  }
  s.box(SNOW_COLOR,x,height+0.855,z,1.86,0.04,0.13);
  for (const side of [-1,1]) {
    for (const dy of [-0.19,0.13,0.46,0.72]) {
      s.box("#554a3a",x+side*0.57,height+dy,z+0.059,0.035,0.035,0.018);
    }
    s.box(edge,x+side*0.30,height+0.23,z+0.055,0.038,0.46,0.012);
    s.box(edge,x,height+0.23+side*0.21,z+0.055,0.6,0.04,0.012);
  }
  s.box(red,x,height-0.045,z+0.12,0.15,0.09,0.17);
  // Pitch about the mounting point so the front lip droops by nearly 5 cm.
  const radius = 0.229, cy = height-radius*Math.sin(tilt), cz = z+0.2+radius*Math.cos(tilt);
  const ring = new THREE.TorusGeometry(radius,0.014,8,36);
  s.add(ring,red,x,cy,cz,1,1,1,Math.PI/2+tilt);
  ring.dispose();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
  function knot(v: THREE.Vector3, row:number, col:number) {
    const angle=(col+row*0.5)*Math.PI/6, r=radius-0.026*row;
    v.set(x+Math.cos(angle)*r,cy-0.105*row-Math.sin(angle)*r*Math.sin(tilt),cz+Math.sin(angle)*r*Math.cos(tilt));
  }
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), scale = new THREE.Vector3();
  for (let row=0;row<4;row++) for (let i=0;i<12;i++) for (const offset of [0,-1]) {
    knot(a,row,i);
    knot(b,row+1,i+offset);
    b.sub(a);
    scale.set(0.009,b.length(),0.009);
    a.addScaledVector(b,0.5);
    s.place(UNIT_BOX,"#ded7c2",matrix.compose(a,q.setFromUnitVectors(up,b.normalize()),scale));
  }
}

// Schoolyard classroom wing and the older Main Street entrance.
function schoolWing(s: Mesher, brick: Mesher, text: Lettering, b: WorldBox) {
  const {x,z,hx,hz,id} = b, h = b.hy*2;
  const rear = id==="stans-school", sign = id==="stans-lettering", entry = id==="stans-entry";
  const shell = wallGeometry(hx*2,h,hz*2);
  brick.add(shell,"#904735",x,h/2,z,1,1,1);
  shell.dispose();
  const stone = "#beb7a9", frame = "#deddd5";
  if (sign || rear) {
    for (const [y,t] of [[1.12,0.21],[3.66,0.34],[5.47,0.21],[8.01,0.34],[h-0.21,0.42]] as const) {
      s.box(stone,x,y,z,2*hx+0.10,t,2*hz+0.10);
    }
    s.box(SNOW_COLOR,x,h+0.08,z,2*hx+0.22,0.16,2*hz+0.22);
  } else {
    s.box("#494849",x,h,z,2*hx+0.52,0.19,2*hz+0.5);
    s.add(ROOF,SNOW_COLOR,x,h+(entry?0.65:0.94),z,2*hx+0.52,entry?1.3:1.88,2*hz+0.5);
  }
  function windowBay(face: Facing, offset:number, y:number, width:number, ac=false) {
    const color = y>4 ? "#728493" : "#44525c";
    panel(s,b,face,color,offset,y,width,2.26,0.085);
    const metal = entry && y>4 ? "#71665c" : frame;
    for (let j=-1;j<=1;j++) panel(s,b,face,metal,offset+j*width/2,y,0.07,2.26,0.14);
    for (let i=-2;i<=2;i++) panel(s,b,face,metal,offset,y+i*0.55,width,0.052,0.14);
    if (ac) {
      panel(s,b,face,"#a9a8a2",offset+0.55,y-0.82,0.84,0.51,0.23);
      for (let j=0;j<4;j++) panel(s,b,face,"#434447",offset+0.55,y-0.98+j*0.095,0.68,0.045,0.29);
    }
  }
  if (sign) {
    text.write("SAINT STANISLAUS",x+hx+0.13,7.07,z,0.57,"e");
    text.write("PARISH SCHOOL",x+hx+0.13,6.36,z,0.57,"e");
    panel(s,b,"e",stone,0,1.48,0.84,0.55,0.09);
    windowBay("s",0,6.71,1.65);
    panel(s,b,"s","#303c40",0,1.66,2.1,3.32,0.12);
    for (const i of [-1,0,1]) panel(s,b,"s",frame,i*1.02,1.66,0.06,3.32,0.19);
    return;
  }
  if (rear) {
    for (let i=-6;i<=6;i++) {
      if (i===2 || i===3) continue;
      for (const y of [2.36,6.71]) windowBay("e",i*4.62,y,2.7,y<4 && i%3===1);
    }
    for (const side of ["n","s"] as const) for (const i of [-4,0,4])
      for (const y of [2.36,6.71]) windowBay(side,i,y,2.55);
    return;
  }
  if (!entry) {
    for (const i of [-9,-3,3,9]) windowBay("w",i,2.39,4.32,i===9);
    windowBay(id==="stans-left"?"n":"s",0,2.39,4.5);
    return;
  }
  for (const i of [-3.65,0,3.65]) {
    windowBay("w",i,6.06,2.6);
    if (i) windowBay("w",i,2.35,2.6);
  }
  const front=x-hx;
  panel(s,b,"w","#372629",0,1.57,3,3.14,0.09);
  const wreath = new THREE.TorusGeometry(0.29,0.075,6,16);
  for (const side of [-1,1]) {
    panel(s,b,"w","#713842",side*0.65,1.45,1.26,2.77,0.16);
    panel(s,b,"w","#263438",side*0.65,1.95,0.99,1.36,0.22);
    s.add(wreath,"#265034",front-0.32,1.98,z+side*0.65,1,1,1,0,Math.PI/2);
    s.box("#ae2923",front-0.4,2.28,z+side*0.65,0.09,0.15,0.23);
    s.box(frame,front-0.27,2.95,z+side*1.55,0.48,0.63,0.26);
  }
  wreath.dispose();
  s.add(GABLE,frame,front-0.75,3.57,z,4.2,0.94,1.55,0,Math.PI/2);
  for (const side of [-1,1]) s.add(UNIT_BOX,SNOW_COLOR,front-0.75,3.64,z+side*1.05,1.72,0.12,2.38,side*0.42);
  s.box("#665e50",front-0.35,4.62,z,0.06,1.9,0.06);
  for (let i=0;i<13;i++) s.box(i%2?frame:"#a72c36",front-0.4,5.5-i*0.065,z+0.49,0.05,0.066,1);
  s.box("#243556",front-0.44,5.31,z+0.22,0.05,0.45,0.46);
}

function parishBuilding(s:Mesher, brick:Mesher, text:Lettering, box:WorldBox) {
  const {x,z,hx,hz,id} = box, h = box.hy*2;
  const gym = id==="stans-gym", church = id==="stans-church";
  const stone = "#d5c7ab";
  const shell = wallGeometry(2*hx,h,2*hz);
  brick.add(shell,church?"#976652":"#894b39",x,h/2,z,1,1,1);
  shell.dispose();
  s.box(stone,x,h-0.22,z,2*hx+0.28,0.32,2*hz+0.28);
  s.box("#a49683",x,0.31,z,2*hx+0.12,0.62,2*hz+0.12);
  const rise = gym?0.25:church?5:3;
  s.add(gym?UNIT_BOX:ROOF,SNOW_COLOR,x,h+rise/2,z,2*hx+0.45,rise,2*hz+0.45);
  if (id==="stans-tower") {
    for (const face of ["e","w","s","n"] as const) {
      for (const i of [-1,0,1]) panel(s,box,face,"#332e2e",i*1.2,h-2.6,0.84,3);
    }
    s.box("#725331",x,h+3.8,z,0.15,2.6,0.15);
    s.box("#725331",x,h+4.3,z,0.15,0.16,1.52);
    return;
  }
  for (const face of ["e","w","n","s"] as const) {
    const end = face==="s"||face==="n", half = end?hx:hz;
    const door = face==="s";
    if (gym) {
      panel(s,box,face,stone,0,4.15,2*half,0.16,0.09);
      for (const side of [-1,1]) {
        panel(s,box,face,"#734134",side*(half-0.38),h/2,0.64,h-0.8,0.16);
        panel(s,box,face,stone,side*(half-0.38),h-0.55,0.77,0.32,0.19);
      }
    }
    const count = Math.floor((half-1)/3.1);
    for (let i=-count;i<=count;i++) {
      if (door && Math.abs(i)<2) continue;
      if (church) {
        panel(s,box,face,stone,i*3.1,5,1.85,6);
        panel(s,box,face,"#34445c",i*3.1,5,1.57,5.72,0.085);
        panel(s,box,face,stone,i*3.1,5,0.09,5.72,0.14);
      } else if (gym) sash(s,s,box,face,i*3.1,6.35,2.4,1.25);
      else for (const y of [2.15,5.95]) {
        sash(s,s,box,face,i*3.1,y,1.35,2.05);
        panel(s,box,face,stone,i*3.1,y,0.075,2.05,0.09);
      }
    }
    if (!door) continue;
    panel(s,box,face,stone,0,2.1,7.6,4.2);
    panel(s,box,face,"#4e362d",0,1.55,3.8,3.1,0.1);
    for (const i of [-1,1]) {
      panel(s,box,face,"#283745",i*0.92,1.98,1.55,1.65,0.16);
      panel(s,box,face,"#c49b50",i*0.16,1.08,0.065,0.5,0.17);
    }
    const label = gym?"GYMNASIUM":church?"ST. STANISLAUS":"CONVENT";
    const sign = label.length*0.49*ADVANCE+0.4;
    panel(s,box,face,"#263834",0,3.62,sign,0.82,0.19);
    text.write(label,x,3.62,z+hz+0.28,0.49,face);
    for (const side of [-1,1]) {
      panel(s,box,face,"#b09f83",side*3.57,2.05,0.42,4.1,0.16);
      panel(s,box,face,"#493d33",side*2.48,2.23,0.32,0.64,0.15);
      panel(s,box,face,"#ebddb5",side*2.48,2.23,0.23,0.47,0.21);
    }
    s.box(SNOW_COLOR,x,4.27,z+hz,7.98,0.16,0.88);
  }
}

function building(solid: Mesher, glow: Mesher, text: Lettering, box: WorldBox): void {
  const h = box.hy * 2;
  solid.box(box.color ?? "#7b3f33", box.x, box.y, box.z, box.hx * 2, h, box.hz * 2);
  solid.box(SNOW_COLOR, box.x, box.y + box.hy + 0.12, box.z, box.hx * 2 - 0.5, 0.24, box.hz * 2 - 0.5);
  // Generated buildings get rows of windows on the street side. Hand-built ones bring their own.
  const m = /^front-(n|s|e|w)$/.exec(box.variant ?? "");
  if (!m) return;
  const face = m[1] as Facing;
  wallPlate(solid, text, box, face);
  const width = (face === "n" || face === "s" ? box.hx : box.hz) * 2;
  const columns = Math.max(1, Math.floor((width - 1.5) / 3.2));
  const storeys = Math.max(1, Math.floor(h / 3.3));
  const rnd = seeded(box.id);
  for (let s = 0; s < storeys; s++) {
    for (let c = 0; c < columns; c++) {
      const along = (c - (columns - 1) / 2) * 3.2;
      if (s === 0 && c === Math.floor(columns / 2)) {
        panel(solid, box, face, "#2b2f36", along, 1.1, 1.3, 2.2);
        continue;
      }
      panel(rnd() < 0.28 ? glow : solid, box, face, "#93a9b8", along, s * 3.3 + 1.9, 1.7, 1.5);
    }
  }
}

/** Wire mesh: a diamond pattern that tiles, mostly see-through. */
function makeChainLinkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = "#c3c9d0";
  ctx.lineWidth = 5;
  ctx.beginPath();
  // Two diagonals, drawn past the edges so the pattern joins up when repeated.
  for (const o of [-size, 0, size]) {
    ctx.moveTo(o, 0);
    ctx.lineTo(o + size, size);
    ctx.moveTo(o + size, 0);
    ctx.lineTo(o, size);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Meters covered by one repeat of the wire pattern. */
const LINK_TILE = 0.22;

/** Chain-link panels for a section: one flat sheet per fence, in a single mesh. */
class Wire {
  private positions: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];

  sheet(x1: number, z1: number, x2: number, z2: number, y0: number, y1: number): void {
    const base = this.positions.length / 3;
    const u = Math.hypot(x2 - x1, z2 - z1) / LINK_TILE;
    const v = (y1 - y0) / LINK_TILE;
    this.positions.push(x1, y0, z1, x2, y0, z2, x2, y1, z2, x1, y1, z1);
    this.uvs.push(0, 0, u, 0, u, v, 0, v);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry | null {
    if (!this.indices.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    return g;
  }
}

const STEEL = "#8b9199";

/** Chain-link fence: steel posts and a top rail, with wire mesh between. */
function roofAerial(s:Mesher,b:WorldBox,y:number){
  const rand=seeded(b.id+"/reception"),choice=rand();
  if(choice>0.42) return;
  const x=b.x-b.hx*0.38,z=b.z;
  const dish=choice<0.12;
  const height=dish?0.65:1.65;
  s.box(STEEL,x,y+height/2-0.11,z,0.055,height+0.34,0.055);
  if(dish){
    s.add(CRUST,"#777c80",x,y+height,z,0.41,0.405,0.078,-0.55);
    s.add(CRUST,"#b5babc",x,y+height+0.02,z+0.036,0.39,0.39,0.06,-0.55);
    s.add(UNIT_BOX,STEEL,x,y+height-0.16,z+0.25,0.033,0.035,0.52,-0.49);
    s.box("#353a42",x,y+height-0.04,z+0.48,0.12,0.1,0.13);
  }else{
    s.box(STEEL,x,y+height,z,1.85,0.04,0.04);
    for(let i=0;i<7;i++) s.box("#999fa5",x-0.86+i*0.28,y+height,z,0.025,0.032,1.38-i*0.16);
  }
}

const RIM=new THREE.TorusGeometry(0.23,0.017,5,18);
function backyard(s:Mesher,wire:Wire,b:WorldBox){
  const kind=b.variant!.split("-")[1],face=b.variant!.slice(-1);
  const side=face==="e" || face==="w",sign=face==="n" || face==="w"?1:-1;
  const offset=kind==="line"?1.95:kind==="swing"?1.5:0;
  const X=(u:number,v:number)=>b.x+(side?v*sign:u-offset);
  const Z=(u:number,v:number)=>b.z+(side?u-offset:v*sign);
  const part=(c:string,u:number,y:number,v:number,w:number,h:number,d:number)=>
    s.box(c,X(u,v),y,Z(u,v),side?d:w,h,side?w:d);
  const cap=(u:number,y:number,v:number,w:number,d:number)=>
    s.add(CRUST,SNOW_COLOR,X(u,v),y,Z(u,v),side?d:w,0.092,side?w:d);
  const red="#a24433",dark="#33373e",oak="#805234";
  if(kind==="wood" || kind==="grill"){
    const w=kind==="wood"?1.7:1.25;
    for(let i=-2;i<=2;i++) part("#91755e",0,0.09,i*0.17,w,0.18,0.163);
    if(kind==="wood"){
      for(let row=0;row<4;row++) for(let i=0;i<8-row;i++){
        const u=(i-(7-row)/2)*0.2;
        const log=(c:string,r:number,len:number)=>s.add(DISC,c,X(u,0),0.29+row*0.178,Z(u,0),r,len,r,side?0:Math.PI/2,0,side?Math.PI/2:0);
        log(i%2?oak:"#593b2f",0.104,0.64);
        log("#c29362",0.081,0.655);
      }
      cap(0,0.94,0,0.62,0.38);
    }else{
      for(const u of [-0.4,0.4]) for(const v of [-0.25,0.25]) part(dark,u,0.5,v,0.044,0.66,0.044);
      part(dark,0,0.83,0,1.19,0.085,0.7);
      part("#293f37",0,0.98,0,0.86,0.32,0.67);
      part(STEEL,0,1,0.38,0.62,0.048,0.088);
      cap(0,1.15,0,0.52,0.39);
      cap(-0.5,0.88,0,0.125,0.34);
    }
  }else if(kind==="pool"){
    for(const [c,y,r,h] of [["#8daab8",0.56,2.24,1.12],["#dedad2",1.12,2.3,0.1],["#224f68",1.18,2.23,0.06]] as const)
      s.add(DISC,c,b.x,y,b.z,r,h,r);
    for(let i=0;i<14;i++) part("#e4e3db",2.245*Math.cos(i*0.449),0.56,2.245*Math.sin(i*0.449),0.075,1.11,0.075);
    cap(0,1.21,0,2.19,2.19);
  }else if(kind==="hoop"){
    part(STEEL,0,1.64,0,0.1,3.28,0.1);
    part(b.color ?? "#d5d3c4",0,3.39,0,1.45,0.92,0.1);
    for(const u of [-0.27,0.27]) part(red,u,3.27,0.055,0.035,0.41,0.012);
    for(const y of [3.08,3.47]) part(red,0,y,0.055,0.57,0.035,0.012);
    for(const y of [3.05,3.08]) s.add(RIM,y===3.05?red:SNOW_COLOR,X(0,0.295),y,Z(0,0.295),1,1,1,Math.PI/2);
    for(let i=0;i<10;i++) part("#e3ded2",0.195*Math.cos(0.628*i),2.86,0.295+0.195*Math.sin(0.628*i),0.012,0.38,0.012);
    cap(0,3.87,0,0.81,0.095);
  }else if(kind==="pitch"){
    wire.sheet(X(-0.76,0),Z(-0.76,0),X(0.76,0),Z(0.76,0),0.12,1.78);
    for(const u of [-0.76,0.76]){
      part(red,u,0.91,0,0.052,1.82,0.052);
      part(red,u,0.06,0,0.065,0.06,0.51);
      part("#f2cc6d",u*0.37,1,0.04,0.03,0.74,0.022);
    }
    for(const y of [0.63,1.37]) part("#f2cc6d",0,y,0.04,0.57,0.03,0.022);
    part(red,0,1.79,0,1.54,0.06,0.055);
    cap(0,1.83,0,0.83,0.067);
  }else{
    const swing=kind==="swing";
    for(const u of [-offset,offset]){
      part(swing?red:STEEL,u,0.97,0,0.078,1.94,0.078);
      if(!swing) part(STEEL,u,1.93,0,0.055,0.055,0.74);
    }
    if(swing){
      part("#45647a",0,1.96,0,3.1,0.09,0.09);
      cap(0,2,0,1.72,0.094);
      for(const u of [-0.68,0.68]){
        for(const dx of [-0.245,0.245]) part(STEEL,u+dx,1.2,0,0.018,1.52,0.018);
        part(dark,u,0.44,0,0.55,0.055,0.23);
        cap(u,0.49,0,0.31,0.15);
      }
    }else for(const v of [-0.29,0,0.29]){
      part("#86877c",0,1.94,v,3.9,0.013,0.013);
      for(const u of [-1.3,-1.15,0.72]) part("#ae855e",u,1.93,v,0.022,0.095,0.026);
    }
  }
}

function chainLink(solid: Mesher, wire: Wire, box: WorldBox): void {
  const alongX = box.hx >= box.hz;
  const half = alongX ? box.hx : box.hz;
  const y0 = box.y - box.hy;
  const top = box.y + box.hy;
  const posts = Math.max(1, Math.round((half * 2) / 3));
  for (let i = 0; i <= posts; i++) {
    const t = -half + (i / posts) * half * 2;
    solid.box(STEEL, box.x + (alongX ? t : 0), box.y, box.z + (alongX ? 0 : t), 0.07, box.hy * 2, 0.07);
  }
  solid.box(STEEL, box.x, top - 0.03, box.z, alongX ? half * 2 : 0.05, 0.05, alongX ? 0.05 : half * 2);
  if (alongX) wire.sheet(box.x - half, box.z, box.x + half, box.z, y0, top);
  else wire.sheet(box.x, box.z - half, box.x, box.z + half, y0, top);
}

const PLAY_RED = "#c8322b";
const PLAY_YELLOW = "#e2b23a";
const PLAY_BLUE = "#2f62a8";
const PLAY_STEEL = "#b9bfc6";

/**
 * Playground equipment, built inside its collision box. Everything is laid out
 * along the box's long side (u) and across it (w), so a piece can face either way.
 */
function playground(solid: Mesher, wire: Wire, box: WorldBox): void {
  const alongX = box.hx >= box.hz;
  const half = alongX ? box.hx : box.hz; // along the long side
  const wide = alongX ? box.hz : box.hx; // across it
  const top = box.hy * 2;
  const at = (u: number, w: number): [number, number] => (alongX ? [box.x + u, box.z + w] : [box.x + w, box.z + u]);
  /** An upright post. */
  const post = (color: string, u: number, w: number, y0: number, y1: number, t = 0.08) => {
    const [x, z] = at(u, w);
    solid.box(color, x, (y0 + y1) / 2, z, t, y1 - y0, t);
  };
  /** A straight bar between two points in the plane that runs along the long side. */
  const beam = (color: string, u0: number, y0: number, u1: number, y1: number, w: number, t = 0.08, breadth = t) => {
    const [x, z] = at((u0 + u1) / 2, w);
    const len = Math.hypot(u1 - u0, y1 - y0);
    const a = Math.atan2(y1 - y0, u1 - u0);
    if (alongX) solid.add(UNIT_BOX, color, x, (y0 + y1) / 2, z, len, t, breadth, 0, 0, a);
    else solid.add(UNIT_BOX, color, x, (y0 + y1) / 2, z, breadth, t, len, -a, 0, 0);
  };
  /** A straight bar between two points in the plane that runs across the long side. */
  const cross = (color: string, w0: number, y0: number, w1: number, y1: number, u: number, t = 0.08) => {
    const [x, z] = at(u, (w0 + w1) / 2);
    const len = Math.hypot(w1 - w0, y1 - y0);
    const b = Math.atan2(y1 - y0, w1 - w0);
    if (alongX) solid.add(UNIT_BOX, color, x, (y0 + y1) / 2, z, t, t, len, -b, 0, 0);
    else solid.add(UNIT_BOX, color, x, (y0 + y1) / 2, z, len, t, t, 0, 0, b);
  };

  switch (box.variant) {
    case "play-swings": {
      // An A-frame at each end, a top bar, and three swings on chains.
      for (const u of [-half + 0.1, half - 0.1]) {
        cross(PLAY_RED, -wide, 0, 0, top, u);
        cross(PLAY_RED, wide, 0, 0, top, u);
      }
      beam(PLAY_RED, -half + 0.1, top, half - 0.1, top, 0, 0.1);
      const seats = 3;
      for (let i = 0; i < seats; i++) {
        const u = ((i + 0.5) / seats - 0.5) * (half * 2 - 1.2);
        for (const du of [-0.22, 0.22]) post(PLAY_STEEL, u + du, 0, 0.55, top, 0.025);
        const [x, z] = at(u, 0);
        solid.box("#2a2d33", x, 0.55, z, alongX ? 0.5 : 0.2, 0.04, alongX ? 0.2 : 0.5);
        solid.box(SNOW_COLOR, x, 0.6, z, alongX ? 0.46 : 0.18, 0.06, alongX ? 0.18 : 0.46);
      }
      break;
    }
    case "play-slide": {
      // A tower with a ladder at one end and a chute running down to the other.
      const deck = top - 1;
      const t0 = -half;
      const t1 = -half + 1.5;
      for (const u of [t0 + 0.05, t1 - 0.05]) for (const w of [-wide + 0.05, wide - 0.05]) post(PLAY_BLUE, u, w, 0, top);
      {
        const [x, z] = at((t0 + t1) / 2, 0);
        solid.box(PLAY_YELLOW, x, deck, z, alongX ? 1.5 : wide * 2, 0.08, alongX ? wide * 2 : 1.5);
      }
      for (const w of [-wide + 0.05, wide - 0.05]) beam(PLAY_BLUE, t0, top - 0.05, t1, top - 0.05, w, 0.06);
      // Ladder up the back.
      for (let y = 0.3; y < deck; y += 0.3) cross(PLAY_STEEL, -wide + 0.1, y, wide - 0.1, y, t0 - 0.02, 0.04);
      // Chute, with a side rail each side and snow lying in it.
      beam(PLAY_STEEL, t1, deck, half - 0.3, 0.3, 0, 0.05, wide * 1.5);
      beam(SNOW_COLOR, t1 + 0.4, deck - 0.2, half - 0.5, 0.42, 0, 0.05, wide * 1.1);
      for (const w of [-wide * 0.75, wide * 0.75]) beam(PLAY_RED, t1, deck + 0.12, half - 0.3, 0.42, w, 0.14, 0.05);
      beam(PLAY_STEEL, half - 0.3, 0.3, half, 0.3, 0, 0.05, wide * 1.5);
      post(PLAY_STEEL, half - 0.15, 0, 0, 0.3);
      break;
    }
    case "play-climber": {
      // A cube of bars two levels high, with a rope net down one side.
      for (const u of [-half, 0, half]) for (const w of [-wide, 0, wide]) if (u !== 0 || w !== 0) post(PLAY_YELLOW, u, w, 0, top);
      for (const y of [top / 2, top]) {
        for (const w of [-wide, 0, wide]) beam(PLAY_RED, -half, y, half, y, w, 0.07);
        for (const u of [-half, 0, half]) cross(PLAY_RED, -wide, y, wide, y, u, 0.07);
      }
      const [x0, z0] = at(-half, -wide - 0.02);
      const [x1, z1] = at(half, -wide - 0.02);
      wire.sheet(x0, z0, x1, z1, 0, top);
      const [x2, z2] = at(half + 0.02, -wide);
      const [x3, z3] = at(half + 0.02, wide);
      wire.sheet(x2, z2, x3, z3, 0, top);
      break;
    }
    case "play-roundabout": {
      // Merry-go-round: a low deck on a hub, with push bars.
      const r = Math.min(half, wide);
      solid.add(DISC, PLAY_STEEL, box.x, 0.2, box.z, 0.14, 0.4, 0.14);
      solid.add(DISC, PLAY_RED, box.x, 0.42, box.z, r, 0.08, r);
      solid.add(DISC, SNOW_COLOR, box.x, 0.48, box.z, r * 0.92, 0.05, r * 0.92);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        solid.box(PLAY_YELLOW, box.x + c * r * 0.85, 0.42 + (top - 0.42) / 2, box.z + s * r * 0.85, 0.05, top - 0.42, 0.05);
        solid.add(UNIT_BOX, PLAY_YELLOW, box.x + c * r * 0.45, top, box.z + s * r * 0.45, r * 0.85, 0.05, 0.05, 0, -a, 0);
      }
      solid.box(PLAY_YELLOW, box.x, 0.42 + (top - 0.42) / 2, box.z, 0.07, top - 0.42, 0.07);
      break;
    }
    case "play-seesaw": {
      // A plank tipped over a low stand, one end on the ground.
      post(PLAY_BLUE, 0, 0, 0, 0.5, 0.16);
      const tip = 0.17;
      const rise = Math.sin(tip) * half;
      beam(PLAY_RED, -half, 0.5 - rise, half, 0.5 + rise, 0, 0.06, 0.24);
      for (const side of [-1, 1]) {
        const u = side * (half - 0.45);
        const y = 0.5 + side * Math.sin(tip) * (half - 0.45);
        post(PLAY_STEEL, u, 0, y, y + 0.3, 0.035);
        cross(PLAY_STEEL, -0.16, y + 0.3, 0.16, y + 0.3, u, 0.035);
      }
      break;
    }
  }
}

/** A garden shed: board walls, a snow-loaded roof and a double door toward the house. */
function shed(solid: Mesher, box: WorldBox): void {
  const h = box.hy * 2;
  const color = box.color ?? "#7d3b32";
  solid.box(color, box.x, box.hy, box.z, box.hx * 2, h, box.hz * 2);
  // White corner boards.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.box(PORCH_TRIM, box.x + sx * box.hx, box.hy, box.z + sz * box.hz, 0.12, h, 0.12);
  solid.add(ROOF, SNOW_COLOR, box.x, h + 0.4, box.z, box.hx * 2 + 0.5, 0.8, box.hz * 2 + 0.5);
  const face = facingOf(box);
  if (!face) return;
  const wide = Math.min(1.5, (face === "n" || face === "s" ? box.hx : box.hz) * 2 - 0.6);
  panel(solid, box, face, PORCH_TRIM, 0, 0.95, wide, 1.9);
  const [ox, oz] = OUT[face];
  // The two leaves, a shade off the walls, with the gap between them left white.
  for (const side of [-1, 1]) {
    const along = side * (wide / 4);
    const x = oz !== 0 ? box.x + along : box.x + ox * (box.hx + 0.08);
    const z = oz !== 0 ? box.z + oz * (box.hz + 0.08) : box.z + along;
    solid.box(color, x, 0.93, z, oz !== 0 ? wide / 2 - 0.12 : 0.06, 1.7, oz !== 0 ? 0.06 : wide / 2 - 0.12);
  }
}

/** A round bush under a cap of snow. */
function bush(solid: Mesher, box: WorldBox): void {
  const h = box.hy * 2;
  solid.add(SNOW_CLUMP, box.color ?? "#44603f", box.x, box.y - box.hy + h * 0.5, box.z, box.hx * 1.12, h * 0.58, box.hz * 1.12);
  solid.add(SNOW_CLUMP, SNOW_COLOR, box.x, box.y - box.hy + h * 0.92, box.z, box.hx * 0.9, h * 0.22, box.hz * 0.9);
}

function fence(solid: Mesher, winter: Mesher, box: WorldBox): void {
  if(box.id.startsWith("chestnut-")){
    const along=box.hx>box.hz, length=2*Math.max(box.hx,box.hz);
    const count=Math.ceil(length/0.17), step=length/count, pick=seeded(box.id);
    const boards=["#75665c","#69594d","#807064","#605249"];
    for(let i=0;i<count;i++){
      const u=(i+0.5)*step-length/2,h=box.hy*2-pick()*0.05;
      solid.box(boards[Math.floor(pick()*4)]!,box.x+(along?u:0),h/2,box.z+(along?0:u),
        along?step-0.006:0.14,h,along?0.14:step-0.006);
    }
    return;
  }
  solid.box(box.color ?? "#8a6a4a", box.x, box.y, box.z, box.hx * 2, box.hy * 2, box.hz * 2);
  const alongX=box.hx>box.hz,half=Math.max(box.hx,box.hz),spans=Math.ceil(half*2/2.45);
  for(let i=0;i<=spans;i++){
    const u=(2*i/spans-1)*half;
    winter.box(box.color??"#826247",box.x+(alongX?u:0),box.y,box.z+(alongX?0:u),0.18,box.hy*2,0.18);
  }
}

// ----------------------------------------------------------------- sections

interface Flat {
  alley?: Rect;
  frontWalk?: "x" | "z";
  rect: Rect;
  y: number;
  color: string;
}

interface StreetSign {
  x: number;
  z: number;
  /** Name of the street that runs along X here, and of the one along Z. */
  alongX: string;
  alongZ: string;
}

interface UtilityPole {
  box: WorldBox;
  alongX: boolean;
  next?: WorldBox;
}

const CABLE = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);

function utilityPole(solid: Mesher, { box, alongX, next }: UtilityPole) {
  const { x, z } = box;
  const top = box.hy * 2 + 1.5;
  solid.add(STEM, "#654733", x, top / 2, z, 0.14, top, 0.14);
  solid.box("#79573b", x, top - 0.38, z, alongX ? 0.14 : 1.9, 0.14, alongX ? 1.9 : 0.14);
  for (const side of [-0.78, 0.78]) {
    const dx = alongX ? 0 : side, dz = alongX ? side : 0;
    solid.add(DISC, "#425655", x + dx, top - 0.22, z + dz, 0.07, 0.2, 0.07);
    if (!next) continue;
    const start = new THREE.Vector3(x + dx, top - 0.16, z + dz);
    const end = new THREE.Vector3(next.x + dx, next.hy * 2 + 1.34, next.z + dz);
    const sag = start.distanceTo(end) * 0.012;
    let prev = start;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const point = start.clone().lerp(end, t);
      point.y -= 4 * sag * t * (1 - t);
      limb(solid, CABLE, "#282a2c", prev, point, 0.016);
      prev = point;
    }
  }
}

interface SectionData extends Rect {
  poles: UtilityPole[];
  signs: StreetSign[];
  key: string;
  flats: Flat[];
  streets: StreetPiece[];
  /** Centre-line dashes: x, z, and whether the road runs along X. */
  dashes: [number, number, boolean][];
  lines: [number, number, number, number][];
  rails: [number, number, number, number][];
  boxes: WorldBox[];
  decor: WorldBox[];
}

const sectionOf = (v: number) => Math.floor(v / SECTION);
const isSpecial = (b: WorldBox) => b.variant === "snowpile" || (b.variant?.startsWith("hockey-net") ?? false) || Boolean(b.label);

// A shovel leaves a cleaner swath with narrow ragged ridges along the blade.
// Batch these into the pavement, with the streaks pointing toward each heap.
function shovelMarks(flats: Mesher, b: WorldBox) {
  const random = seeded(b.id);
  const axis = b.id.split("-")[2]![0];
  const angle = axis === "n" ? 0 : axis === "s" ? Math.PI : axis === "e" ? -Math.PI / 2 : Math.PI / 2;
  const alongX = axis === "n" || axis === "s";
  const span = alongX ? b.hx : b.hz, depth = alongX ? b.hz : b.hx;
  for (let offset = -span + 0.3; offset < span; offset += 0.48 + random()*0.15) {
    const yaw = angle + (random()-0.5)*0.24;
    const length = 1.1 + random()*2.9;
    const x = b.x + offset*Math.cos(angle), z = b.z - offset*Math.sin(angle);
    const streak = (side: number, start: number, width: number, size: number, color: string, y: number) => {
      const d = depth + start + size/2;
      flats.add(UNIT_PLANE, color, x + d*Math.sin(yaw) + side*Math.cos(yaw), y,
        z + d*Math.cos(yaw) - side*Math.sin(yaw), width, 1, size, 0, yaw, 0);
    };
    streak(0, 0, 0.46, length, random() < 0.5 ? "#51565e" : "#555a62", 0.045);
    for (let k = 0; k < 5; k++) {
      const side = k === 0 ? -0.23 : random()*0.45 - 0.22;
      streak(side, random()*length*0.4, k === 0 ? 0.035 : 0.012, length*(0.18+random()*0.42),
        k === 0 ? "#a8b1bc" : "#767e87", 0.048 + k*0.0004);
    }
    if (random() < 0.55) streak(0, length, 0.31, 0.035, "#858f9a", 0.052);
  }
}

function cutIntoSections(world: WorldManifest): SectionData[] {
  const map = new Map<string, SectionData>();
  const at = (x: number, z: number): SectionData => {
    const ix = sectionOf(x);
    const iz = sectionOf(z);
    const key = `${ix},${iz}`;
    let s = map.get(key);
    if (!s) {
      s = { key, minX: ix * SECTION, maxX: (ix + 1) * SECTION, minZ: iz * SECTION, maxZ: (iz + 1) * SECTION, flats: [], streets: [], dashes: [], lines: [], rails: [], boxes: [], decor: [], poles: [], signs: [] };
      map.set(key, s);
    }
    return s;
  };
  // A long street is cut where it crosses from one section into the next.
  const flat = (r: Rect, y: number, color: string, openings?: Rect[], frontWalk?: "x" | "z", alley?: Rect) => {
    for (let ix = sectionOf(r.minX); ix <= sectionOf(r.maxX - 1e-6); ix++) {
      for (let iz = sectionOf(r.minZ); iz <= sectionOf(r.maxZ - 1e-6); iz++) {
        const s = at(ix * SECTION + 1, iz * SECTION + 1);
        const rect = { minX: Math.max(r.minX, s.minX), maxX: Math.min(r.maxX, s.maxX), minZ: Math.max(r.minZ, s.minZ), maxZ: Math.min(r.maxZ, s.maxZ) };
        if (rect.maxX <= rect.minX || rect.maxZ <= rect.minZ) continue;
        if (openings) s.streets.push({ road: r, rect, openings });
        else s.flats.push({ rect, y, color, frontWalk, alley });
      }
    }
  };
  // Break up curb ridges around cleared cars and at the bumper being shoveled.
  const cuts = world.boxes.filter(b => b.variant?.includes("-clear-") || b.variant?.includes("-dig-")).map(b => ({
    minX: b.x-b.hx-0.5, maxX: b.x+b.hx+0.5, minZ: b.z-b.hz-0.5, maxZ: b.z+b.hz+0.5,
  }));
  const crossings = [...world.roads, ...(world.paved ?? []).filter(r => !r.frontWalk), ...cuts];
  for (const r of world.sidewalks) flat(r, 0.025, "#b4bac1");
  // Later paved areas sit a hair higher, so a pool can lie on its deck.
  for (const [i, r] of (world.paved ?? []).entries()) flat(r, 0.03 + (i % 40) * 0.0003, r.color ?? "#4b4f55", undefined, r.frontWalk, r.alley ? r : undefined);

  for (const road of world.roads) {
    const w = road.maxX - road.minX;
    const d = road.maxZ - road.minZ;
    const street = Math.max(w, d) >= 14 && Math.max(w, d) >= Math.min(w, d) * 2;
    const openings = street ? crossings.filter(r => r !== road &&
      r.minX <= road.maxX + 1 && r.maxX >= road.minX - 1 &&
      r.minZ <= road.maxZ + 1 && r.maxZ >= road.minZ - 1) : undefined;
    flat(road, 0.015, ROAD_SNOW, openings);
  }
  // No centre lines: they are under the snow.
  // Street-name signs on two opposite corners of every crossing of named streets.
  const axis = (r: Rect) => (r.maxX - r.minX >= (r.maxZ - r.minZ) * 2 ? "x" : r.maxZ - r.minZ >= (r.maxX - r.minX) * 2 ? "z" : null);
  const named = world.roads.filter((r) => r.name && axis(r));
  const placed: { x: number; z: number }[] = [];
  for (const a of named) {
    if (axis(a) !== "x") continue;
    for (const c of named) {
      if (axis(c) !== "z" || c.name === a.name) continue;
      if (c.minX > a.maxX + 0.5 || c.maxX < a.minX - 0.5 || a.minZ > c.maxZ + 0.5 || a.maxZ < c.minZ - 0.5) continue;
      // Streets come in several pieces; one crossing must not get two sets of signs.
      const cx = (c.minX + c.maxX) / 2;
      const cz = (a.minZ + a.maxZ) / 2;
      if (placed.some((p) => Math.hypot(p.x - cx, p.z - cz) < 14)) continue;
      placed.push({ x: cx, z: cz });
      for (const [x, z] of [[c.maxX + 0.9, a.minZ - 0.9], [c.minX - 0.9, a.maxZ + 0.9]] as const) {
        at(x, z).signs.push({ x, z, alongX: a.name!, alongZ: c.name! });
      }
    }
  }
  for (const line of world.lines ?? []) at((line[0] + line[2]) / 2, (line[1] + line[3]) / 2).lines.push(line);
  for (const rail of world.rails ?? []) at((rail[0] + rail[2]) / 2, (rail[1] + rail[3]) / 2).rails.push(rail);
  for (const b of world.decor ?? []) at(b.x, b.z).decor.push(b);
  // Only span lamps aligned on the same curb. Keep lot lights and floodlights separate.
  const rows = new Map<string, WorldBox[]>();
  for (const b of world.boxes) {
    if (!/^lamp-[nsew]$/.test(b.variant ?? "")) continue;
    const alongX = b.variant === "lamp-n" || b.variant === "lamp-s";
    const key = b.variant + ":" + (alongX ? b.z : b.x);
    const row = rows.get(key) ?? [];
    row.push(b);
    rows.set(key, row);
  }
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x || a.z - b.z);
    row.forEach((box, index) => {
      const alongX = box.variant === "lamp-n" || box.variant === "lamp-s";
      const pole: UtilityPole = { box, alongX };
      const next = row[index + 1];
      if (next && Math.hypot(next.x - box.x, next.z - box.z) <= 94) pole.next = next;
      at(box.x, box.z).poles.push(pole);
    });
  }
  for (const b of world.boxes) if (!isLamp(b)) at(b.x, b.z).boxes.push(b);
  findOpenSides(world.boxes);
  return [...map.values()];
}

const probe = new THREE.Vector3();
const AXES = ["x", "y", "z"] as const;

/** Whether a snowball that struck a wall at this point went through the pane. */
function struck(pane: Pane, x: number, y: number, z: number): boolean {
  probe.set(x, y, z).applyMatrix4(pane.inverse);
  for (let k = 0; k < 3; k++) {
    const axis = AXES[k]!;
    // The ball stops at the wall, and a bay window stands well out from it; in the pane's own plane it must be on the glass.
    const reach = (k === pane.thin ? 0.95 : 0.14) / Math.abs(pane.scale[axis]);
    if (probe[axis] < pane.min[axis] - reach || probe[axis] > pane.max[axis] + reach) return false;
  }
  return true;
}

const paneMatrix = new THREE.Matrix4();
const piece = new THREE.Matrix4();
const pieceQuat = new THREE.Quaternion();
/** Glass left in the corners of a broken sash: where across and up the pane (half-units), how big, and which way up. */
const LEFT_IN: [number, number, number, number, number][] = [
  [-0.3, -0.31, 0.4, 0.38, 0],
  [0.31, -0.37, 0.38, 0.26, 0],
  [0.33, 0.33, 0.34, 0.34, Math.PI],
  [-0.38, 0.38, 0.24, 0.24, Math.PI],
];

/** The broken panes of a section: a dark hole over each, with jagged glass left in the corners. */
function brokenGeometry(panes: Pane[], broken: Iterable<number>): THREE.BufferGeometry | null {
  const out = new Mesher();
  for (const i of broken) {
    const pane = panes[i]!;
    const grow = new THREE.Vector3(1.01, 1.01, 1.01).setComponent(pane.thin, 1.7);
    out.place(pane.shape, BROKEN, paneMatrix.copy(pane.matrix).scale(grow));
    if (pane.shape !== UNIT_BOX || pane.thin === 1) continue;
    for (const [across, up, w, h, turn] of LEFT_IN) {
      // The gable shape is a triangle in X and Y, run along Z: turned to lie in the plane of the pane.
      const alongX = pane.thin === 2;
      pieceQuat.setFromEuler(euler.set(alongX ? 0 : 0, alongX ? 0 : Math.PI / 2, 0)).multiply(quat.setFromEuler(euler.set(0, 0, turn)));
      piece.compose(pos.set(alongX ? across : 0, up, alongX ? 0 : across), pieceQuat, scl.set(w, h, 2.1));
      out.place(GABLE, SHARD, paneMatrix.copy(pane.matrix).multiply(piece));
    }
  }
  return out.build();
}

/** String a home's Christmas lights, if it put any up. */
function trimHouse(bulbs: Bulbs, box: WorldBox): void {
  const variant = box.variant ?? "";
  const face = facingOf(box);
  if (!face || !/^(porched|porchedup|rowup|front)-/.test(variant) || box.address === DUTCH_COLONIAL || box.address === GOTHIC_BRICK) return;
  const trim = christmasTrim(box.id);
  if (!trim) return;
  const fv = FAIRVIEW.get(box.id);
  const strip = THIRD_ROW.includes(box.id);
  const width = face === "n" || face === "s" ? box.hx : box.hz;
  houseLights(bulbs, box, strip ? { ...trim, roof: true } : trim, {
    face,
    h: box.hy * 2 + (fv === undefined ? 0 : 0.9 - 0.3 * Math.floor((fv % 8) / 2)),
    roof: strip ? "strip" : variant.startsWith("row") ? "flat" : "pitched",
    rise: 2.2,
    up: /up-[nsew]$/.test(variant) ? RAISE : 0,
    open: openSides.get(box.id) ?? [],
    window: strip ? null : fv !== undefined ? [1.86,1.55] : [Math.min(1.5, width * 0.5), 1.3],
  });
}

function trimPorch(bulbs: Bulbs, box: WorldBox): void {
  const home = box.id.replace(/-porch$/, "");
  // These two kinds of porch have no roof of the usual sort to hang a string from.
  if (box.address === DUTCH_COLONIAL || THIRD_ROW.includes(home)) return;
  const trim = christmasTrim(home);
  if (trim) porchLights(bulbs, box, facingOf(box) ?? "s", trim);
}

interface Built {
  interior: THREE.BufferGeometry | null;
  glazing: THREE.BufferGeometry | null;
  winter: THREE.BufferGeometry | null;
  flues: THREE.Vector3[];
  entries: Map<string, Entry>;
  panes: Pane[];
  bulbs: THREE.BufferGeometry | null;
  lit: THREE.BufferGeometry | null;
  pools: THREE.BufferGeometry | null;
  alleys: THREE.BufferGeometry | null;
  streets: THREE.BufferGeometry | null;
  flats: THREE.BufferGeometry | null;
  brick: THREE.BufferGeometry | null;
  siding: THREE.BufferGeometry | null;
  stone: THREE.BufferGeometry | null;
  solid: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  numbers: THREE.BufferGeometry | null;
  text: THREE.BufferGeometry | null;
  wire: THREE.BufferGeometry | null;
}

function buildSection(data: SectionData): Built {
  const interior = new Mesher(null,true), glazing = new Mesher(null);
  const walls = { brick: new Mesher(), stone: new Mesher(), siding: new Mesher() };
  const flats = new Mesher();
  const alleys = new Mesher();
  const streets = new Mesher();
  for (const piece of data.streets) {
    streets.append(roadSurface(piece));
    for (const bank of curbBanks(piece)) flats.append(bank);
  }
  const solid = new Mesher();
  const winter = new Mesher();
  const glow = new Mesher(null);
  const text = new Lettering();
  const numbers = new Lettering();
  const wire = new Wire();
  const bulbs = new Bulbs();
  const lit = new Mesher();
  const pools = new Mesher();
  for (const pole of data.poles) utilityPole(solid, pole);
  for (const s of data.signs) streetSign(solid, text, s);
  for (const f of data.flats) {
    if (f.alley) { alleys.append(alleyMesh(f.alley,f.rect)); continue; }
    flats.flat(f.color, f.rect, f.y);
    if (!f.frontWalk) continue;
    const {minX,maxX,minZ,maxZ} = f.rect;
    const dx = maxX-minX, dz = maxZ-minZ, alongX = f.frontWalk==="x";
    shovelEdges(winter,alongX,(minX+maxX)/2,f.y,(minZ+maxZ)/2,alongX ? dx : dz,alongX ? dz : dx);
  }
  for (const [x, z, alongX] of data.dashes) flats.add(UNIT_PLANE, "#d8c46a", x, 0.04, z, alongX ? 3 : 0.18, 1, alongX ? 0.18 : 3);
  for (const [x1, z1, x2, z2] of data.lines) {
    flats.add(UNIT_PLANE, "#e8e8e2", (x1 + x2) / 2, 0.045, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1), 1, 0.12, 0, Math.atan2(-(z2 - z1), x2 - x1), 0);
  }
  // Railway track: a bed of snowy stone, wooden ties, and the two rails standing clear of the snow.
  for (const [x1, z1, x2, z2] of data.rails) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.01) continue;
    const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
    const turn = Math.atan2(-uz, ux);
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    solid.add(UNIT_BOX, "#b9bcc0", cx, 0.09, cz, len + 0.05, 0.18, 3, 0, turn, 0);
    for (let d = 0.4; d < len; d += 1.3) solid.add(UNIT_BOX, "#4b3d33", x1 + ux * d, 0.2, z1 + uz * d, 0.24, 0.06, 2.5, 0, turn, 0);
    for (const side of [-0.72, 0.72]) solid.add(UNIT_BOX, "#34373c", cx - uz * side, 0.28, cz + ux * side, len + 0.05, 0.14, 0.08, 0, turn, 0);
  }
  const bedtimeFor = (id: string) => homeLights(seeded(id + "/bedtime"));
  for (const b of data.decor) {
    const residential = b.variant?.startsWith("tom-") || b.variant === "twin-e";
    solid.home = glow.home = residential ? b.id : undefined;
    glow.bedtime = residential ? bedtimeFor(b.id) : null;
    if (b.variant?.startsWith("tom-")) {
      tomsHouse(solid, glow, numbers, b, walls.stone);
      tomsLights(bulbs, b);
    } else if (b.variant === "deli-e") {
      deli(solid, glow, text, b);
      deliLights(bulbs, b);
    } else if (b.variant === "sons-n") {
      sonsOfItaly(solid, glow, text, b);
    } else if (b.variant === "twin-e") {
      twin(solid, glow, numbers, b);
      twinLights(bulbs, b);
    } else if (b.variant === "poolhouse-w") poolHouse(solid, glow, text, b, numbers);
    else if (b.variant === "snackstand-s") snackStand(solid, text, b);
    else if (b.variant === "poolgarage-s") poolGarage(solid, text, b);
    else if (b.variant === "one-way") oneWay(solid, text, b);
    else if (b.variant === "bush-arch") bushArch(solid, b);
    else if (!b.label) solid.box(b.color ?? "#888888", b.x, b.y, b.z, b.hx * 2, b.hy * 2, b.hz * 2);
  }
  for (const b of data.boxes) {
    // Roofs, windows, trim and small props use local ground coordinates.
    const base=b.y-b.hy;
    const houseBase=b.kind==="house" ? base : 0;
    walls.brick.elevation=walls.siding.elevation=glow.elevation=numbers.elevation=bulbs.elevation=houseBase;
    solid.elevation=b.variant?.startsWith("backyard-") || b.variant==="trashcan" || b.variant==="bare" ? base : houseBase;
    if(houseBase>0.001) solid.box("#807872",b.x,-houseBase/2,b.z,2*b.hx,houseBase,2*b.hz);
    solid.home = glow.home = b.kind === "house" ? b.id : undefined;
    // Banked yards are part of the snow field; the pieces of Tom's house are drawn as one.
    if (b.variant === "school-wing") { schoolWing(solid,walls.brick,numbers,b); continue; }
    if (b.variant === "parish-sign") {
      solid.box("#a32821",b.x,1.36,b.z,0.41,1.95,5.5);
      solid.box(SNOW_COLOR,b.x,2.36,b.z,0.48,0.09,5.58);
      solid.box("#8e5041",b.x,0.23,b.z,0.45,0.46,5.52);
      continue;
    }
    if (b.variant === "parish") { parishBuilding(solid,walls.brick,numbers,b); continue; }
    if (b.variant === "timber-hoop") { schoolyardHoop(solid); continue; }
    if(b.variant?.startsWith("backyard-")) {backyard(solid,wire,b);continue;}
    if (b.variant === "backboard") continue;
    if (b.id.startsWith("pool-lot-") || b.id.startsWith("stans-lot-")) shovelMarks(flats, b);
    if(b.id.startsWith("sixth-step-")) continue;
    if(b.id==="b0179-porch") {
      for(const {out,depth,top} of cornerSteps){
        const {x,z}=cornerPoint(out);
        solid.add(UNIT_BOX,"#827b73",x,top/2,z,1.7,top,depth,0,-Math.PI/4);
        solid.add(UNIT_BOX,"#b5afa6",x,top-0.025,z,1.74,0.055,depth+0.025,0,-Math.PI/4);
        for(const side of [-1,1]){
          const edge=cornerPoint(out,side*0.8);
          solid.add(UNIT_BOX,SNOW_COLOR,edge.x,top+0.025,edge.z,0.14,0.055,depth,0,-Math.PI/4);
        }
      }
    }
    if (fourthStair(b)) shoveledSteps(solid,b);
    else if (b.variant==="stair" && /^b\d+-(step|stair)\d+$/.test(b.id)) {
      const alongX = b.hx<b.hz;
      shovelEdges(winter,alongX,b.x,b.y+b.hy,b.z,2*Math.min(b.hx,b.hz),2*Math.max(b.hx,b.hz));
    }
    if (b.id === "b0418-porch") samFront(solid, glow, numbers, interior, glazing);
    if (b.variant === "sam-part" || b.id === "b0418-porch" || b.id === "b0419-porch") continue;
    if (isSpecial(b) || b.variant === "yard" || b.variant === "tom-part" || b.variant === "deli-part" || b.variant === "sons-part" || b.variant === "twin-part" || b.variant === "poolhouse-part" || b.variant === "poolgrounds-part") continue;
    if (b.kind === "house") {
      glow.bedtime = bedtimeFor(b.id);
      house(solid, glow, numbers, b, walls);
      if (b.id !== "b0418" && b.id !== "b0419") trimHouse(bulbs, b);
    } else if (b.variant?.startsWith("xmas-deer")) lightDeer(solid, bulbs, pools, b);
    else if (b.variant?.startsWith("xmas-santa")) plasticSanta(lit, pools, b);
    else if (b.kind === "building") {
      glow.bedtime = null;
      building(solid, glow, numbers, b);
    }
    else if (b.kind === "fence" && b.variant === "chainlink") chainLink(solid, wire, b);
    else if (b.kind === "fence") fence(solid, winter, b);
    else if (b.kind === "tree" && b.variant === "bare") bareTree(solid, b);
    else if (b.kind === "tree") pine(solid, b);
    else if (b.variant === "snow-fort") {
      const across = b.hx > b.hz;
      const rows = across ? 3 : 2;
      const half = Math.max(b.hx,b.hz);
      for (let row=0; row<rows; row++) {
        const count = (across ? 5 : 3) + row%2;
        const width = half*2/count;
        for (let n=0; n<count; n++) {
          const offset = -half+(n+0.5)*width;
          const x = b.x+(across?offset:0), z = b.z+(across?0:offset);
          solid.box((n+row)%2 ? "#d8e6f2" : "#e5eef6",x,0.155+row*0.31,z,
            across?width-0.013:0.5,0.304,across?0.51:width-0.013);
          if (row===rows-1) solid.add(SNOW_CLUMP,SNOW_COLOR,x,b.hy*2,z,
            across?width*0.57:0.28,0.065,across?0.28:width*0.57);
        }
      }
    }
    else if (b.variant === "trashcan") trashCan(solid, b);
    else if (b.variant?.startsWith("play-")) playground(solid, wire, b);
    else if (b.variant?.startsWith("porch-")) {
      porch(solid, winter, numbers, b);
      if (b.id !== "b0268-porch") trimPorch(bulbs, b);
    }
    else if (b.variant?.startsWith("shed-")) shed(solid, b);
    else if (b.variant === "bush") bush(solid, b);
    else if (b.variant === "hedge") hedge(solid, b);
    else if (b.id.startsWith("garden-shrub")) winterShrub(solid,b);
    else if (b.variant === "bigbush" || b.variant === "hidebush") bigBush(solid, b);
    else if (b.id.startsWith("mailbox-")) {
      solid.box("#67513c", b.x, 0.45, b.z, 0.12, 0.9, 0.12);
      solid.box("#34485a", b.x, 0.99, b.z, 0.42, 0.27, 0.27);
      solid.add(SNOW_CLUMP, SNOW_COLOR, b.x, 1.13, b.z, 0.24, 0.07, 0.16);
      solid.box("#a82727", b.x, 1.14, b.z + 0.15, 0.03, 0.27, 0.03);
      solid.box("#be342d", b.x + 0.05, 1.25, b.z + 0.15, 0.12, 0.07, 0.03);
    }
    else if (b.variant?.startsWith("parked-")) parkedCar(solid, b);
    else solid.box(b.color ?? "#888888", b.x, b.y, b.z, b.hx * 2, b.hy * 2, b.hz * 2);
  }
  const addresses = numbers.build();
  addresses?.computeVertexNormals();
  return { interior:interior.build(), glazing:glazing.build(), winter:winter.build(), flues:solid.flues, entries: solid.entries, numbers: addresses, panes: [...solid.panes, ...glow.panes, ...glazing.panes], bulbs: bulbs.build(), lit: lit.build(), pools: pools.build(), alleys: alleys.build(), streets: streets.build(), flats: flats.build(), brick: walls.brick.build(), stone: walls.stone.build(), siding: walls.siding.build(), solid: solid.build(), glow: glow.build(), text: text.build(), wire: wire.build() };
}

interface Materials {
  interior: THREE.MeshBasicMaterial;
  glazing: THREE.MeshStandardMaterial;
  alleys: THREE.MeshStandardMaterial;
  streets: THREE.MeshStandardMaterial;
  flat: THREE.Material;
  brick: THREE.MeshStandardMaterial;
  siding: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  solid: THREE.Material;
  glow: THREE.MeshStandardMaterial;
  wake: THREE.MeshBasicMaterial;
  numbers: THREE.MeshStandardMaterial;
  text: THREE.MeshBasicMaterial;
  wire: THREE.MeshStandardMaterial;
}

/** How long after a hit a window breaking is still news: older ones were broken before this section was drawn. */
const FRESH_TICKS = 45;

// Family homes stay quiet until their own parents have models.
const familyAddresses = new Set(Object.values(HOME_OF).map(h => h.address));

function Section({ data, materials, lights, game }: { data: SectionData; materials: Materials; lights: LightMaterials; game: Game }) {
  const built = useMemo(() => buildSection(data), [data]);
  const holes = useRef<THREE.Mesh>(null);
  const seen = useRef(-1);
  const broken = useRef(new Set<number>());
  const nextListen = useRef(0);
  const strikes = useRef(new Map<string,{tick:number; time:number; level:number}>());
  const responses = useRef(new Map<string, Reaction & { pane: number; light?: THREE.Mesh }>());
  const [residents, setResidents] = useState<Reaction[]>([]);
  const rooms = useRef<THREE.Group>(null);
  const familyHomes = useMemo(() => new Set([...data.boxes, ...data.decor]
    .filter(b => b.address && familyAddresses.has(b.address)).map(b => b.id)), [data]);
  const gailHome = useMemo(() => [...data.boxes, ...data.decor].find(b =>
    b.address === HOME_OF.sean!.address && built.entries.has(b.id))?.id, [data, built]);
  const pending = useRef(new Map<string, "knock" | "hit">());
  useEffect(() => {
    for (const [home, door] of built.entries) {
      if (familyHomes.has(home) && home !== gailHome) continue;
      game.doors.set(home, {...door,
        knock: () => pending.current.set(home, "knock"),
        hit: ({x,y,z}) => {
          // Glass has its own investigation sequence driven by replicated wall hits.
          if (home===gailHome || built.panes.some((pane,i)=>pane.home===home &&
            !broken.current.has(i) && struck(pane,x,y,z))) return;
          pending.current.set(home, "hit");
        },
      });
    }
    return () => { for (const home of built.entries.keys()) game.doors.delete(home); };
  }, [game, built, familyHomes, gailHome]);
  const winterMesh = useRef<THREE.Mesh>(null);
  const porchLamp = useRef<THREE.Mesh>(null);
  const nextWeather=useRef(0);
  const nextDoorCheck = useRef(0);
  const nextVisit = useRef(9+seeded(data.key+"/visit")()*12);
  const lampUntil = useRef(0);
  useFrame(({clock}) => {
    const time = clock.elapsedTime;
    let changed = false;
    if(time>=nextWeather.current){
      nextWeather.current=time+0.15;
      updateEaves(game,built.solid,time);
      updateEaves(game,built.winter,time);
      const g=built.flats;
      const depth=Math.floor(settledSnow(game.serverTick(performance.now()))*60)/60;
      if(g?.userData.walks && g.userData.depth!==depth){
        g.userData.depth=depth;
        const colors=g.attributes.color!, c=new THREE.Color();
        for(const {start,count,base} of g.userData.walks){
          c.copy(base).lerp(colorOf(SNOW_COLOR),depth*0.95);
          for(let i=start;i<start+count;i++) colors.setXYZ(i,c.r,c.g,c.b);
        }
        colors.needsUpdate=true;
      }
    }
    if (winterMesh.current) winterMesh.current.visible = distanceTo(data,game.selfPos.x,game.selfPos.z)<48;
    if (porchLamp.current && time >= nextDoorCheck.current) {
      nextDoorCheck.current = time + 0.2;
      const lamp = porchLamp.current;
      lamp.visible = time < lampUntil.current && daylight.night > 0.5;
      const p = game.selfPos;
      if (daylight.night > 0.5 && distanceTo(data,p.x,p.z) < 18) {
        let best = 25;
        for (const door of built.entries.values()) {
          const d = (door.x-p.x)**2 + (door.z-p.z)**2;
          if (d >= best) continue;
          best = d;
          lampUntil.current = time+5;
          lamp.visible = true;
          lamp.position.set(door.x,door.y+2.24,door.z);
        }
      }
    }
    // Brief, quiet visits. Player interactions always take priority.
    if (time >= nextVisit.current && distanceTo(data,game.selfPos.x,game.selfPos.z)<24) {
      const hour = daylight.minutes/60;
      const peak = hour>=12 && hour<16;
      nextVisit.current = time+(peak ? 19 : 42)+Math.random()*15;
      if (hour>=9 && hour<20 && daylight.weather.flakes<0.87 && !responses.current.size) {
        const options = [...built.entries].filter(([id,door])=>{
          const distance = Math.hypot(door.x-game.selfPos.x,door.z-game.selfPos.z);
          return !familyHomes.has(id) && !pending.current.has(id) && distance>6 && distance<24;
        });
        const choice = options[Math.floor(Math.random()*options.length)];
        if (choice) {
          const [home,door] = choice;
          responses.current.set(home,{home,door,ambient:true,level:0,start:time,delay:0.1,pane:-1});
          changed=true;
        }
      }
    }
    for (const [home, action] of pending.current) {
      const previous = responses.current.get(home);
      const hit = action === "hit";
      if (previous && time-previous.start < 9 && (!hit || !previous.greeting)) continue;
      if (hit && !porchChance(daylight.minutes)) continue;
      if (!hit) sfx.knock();
      previous?.light?.removeFromParent();
      const late = daylight.minutes >= 1260 || daylight.minutes < 480;
      const character = game.self?.character;
      const family = character === "sean" || character === "patrick";
      const question = home === gailHome && !family ? "You: Can Sean and Pat come out to play?" : undefined;
      const greeting = home === gailHome
        ? (family ? "Gail: Come on in for some hot cocoa!" : "Gail: They’re already out running around the neighborhood. Good luck finding them!")
        : late ? "It's late! You kids should be home!" : "Snow day! Have fun out there!";
      responses.current.set(home, {home, parent:home === gailHome ? "gail" : undefined, door:built.entries.get(home), pane:-1, level:1,
        question, greeting:hit ? undefined : greeting, delay:hit ? 0.45 : late ? 2.4 : 1.1, start:time});
      changed = true;
    }
    pending.current.clear();
    for (const [id, response] of responses.current) {
      const age = time - response.start;
      if (age >= 12 || (!response.door && broken.current.has(response.pane))) {
        response.light?.removeFromParent();
        changed = true;
        responses.current.delete(id);
      } else if (response.light) response.light.visible = age >= 0 && daylight.night >= 0.8;
    }
    if (changed) setResidents([...responses.current.values()]);
    if (daylight.tvNight && time >= nextListen.current) {
      nextListen.current = time+3;
      const {x,z} = game.selfPos;
      if (distanceTo(data,x,z)<25) {
        const pane = built.panes.find((p,i)=>p.tvEnd>daylight.bedtime && p.cutoff<=daylight.bedtime
          && Math.hypot(p.x-x,p.z-z)<10 && !broken.current.has(i));
        if (pane) sfx.television(pane.x-x,pane.z-z,game.input.yaw);
      }
    }
    if (!built.panes.length || seen.current === game.wallHitsVersion || !holes.current) return;
    seen.current = game.wallHitsVersion;
    const now = game.serverTick(performance.now());
    const next = new Set<number>();
    const fresh = new Map<Pane, number>();
    for (const hit of game.wallHits) {
      // A house belongs to the section its middle is in, and can reach a little way out of it.
      if (hit.x < data.minX - 30 || hit.x > data.maxX + 30 || hit.z < data.minZ - 30 || hit.z > data.maxZ + 30) continue;
      for (const [i, pane] of built.panes.entries()) {
        if (Math.abs(pane.x - hit.x) > 4 || Math.abs(pane.z - hit.z) > 4 || !struck(pane, hit.x, hit.y, hit.z)) continue;
        if (!next.has(i) && !broken.current.has(i) && now - hit.tick < FRESH_TICKS) {
          game.shatter(pane.x, pane.y, pane.z);
          if (pane.home && Math.hypot(game.selfPos.x-pane.x, game.selfPos.z-pane.z) < 48) fresh.set(pane, hit.tick);
        }
        next.add(i);
      }
    }
    // A resident switches on a nearby room after hearing the glass break.
    // Use the same facade and house ID so the response never crosses a party wall.
    for (const [hit, hitTick] of fresh) {
      if (!hit.home || familyHomes.has(hit.home) || !rooms.current) continue;
      const existing = responses.current.get(hit.home);
      const previous = strikes.current.get(hit.home);
      if (previous?.tick === hitTick) continue;
      const level = previous && time-previous.time<90 ? Math.min(3,previous.level+1) : 1;
      strikes.current.set(hit.home,{tick:hitTick,time,level});
      // Keep the same actor on the porch if another pane breaks mid-warning.
      if (existing?.door && !existing.ambient && !existing.greeting && time < existing.start+existing.delay+4.8) {
        existing.level = level;
        if (next.has(existing.pane)) {
          existing.light?.removeFromParent();
          existing.light = undefined;
        }
        continue;
      }
      const house = data.boxes.find(b => b.id === hit.home) ?? data.decor.find(b => b.id === hit.home);
      if (!house) continue;
      const roll = seeded(hit.home + "/" + hitTick);
      const door = roll() < porchChance(daylight.minutes)*level ? built.entries.get(hit.home) : undefined;
      let best = -1, distance = Infinity;
      built.panes.forEach((pane, i) => {
        if (pane.home !== hit.home || next.has(i) || pane.thin !== hit.thin || pane.thin === 1) return;
        if (Math.abs(pane[AXES[hit.thin]!] - hit[AXES[hit.thin]!]) > 1.5) return;
        const d = Math.hypot(pane.x-hit.x, pane.y-hit.y, pane.z-hit.z);
        if (d < distance) { best = i; distance = d; }
      });
      const room = built.panes[best];
      if (!room && !door) continue;
      existing?.light?.removeFromParent();
      const reaction: Reaction & { pane: number; light?: THREE.Mesh } = {
        home: hit.home, level, delay: level===1 ? 3.45 : 2.25, start: time + (level===1 ? 0.65 : 0.25), pane: best, door,
      };
      if (room) {
        const normal = room.thin === 0 ? Math.sign(room.x-house.x) : 0;
        const depth = room.thin === 2 ? Math.sign(room.z-house.z) : 0;
        const size = room.max.clone().sub(room.min).multiply(room.scale);
        const out = (room.thin === 0 ? size.x : size.z)/2 + 0.012;
        reaction.window = {
          x: room.x + normal*out, y: room.y, z: room.z + depth*out,
          yaw: Math.atan2(normal, depth), width: room.thin === 0 ? size.z : size.x, height: size.y,
        };
        if (daylight.night >= 0.8 && room.cutoff <= daylight.bedtime) {
          const light = new THREE.Mesh(room.shape, materials.wake);
          light.matrixAutoUpdate = false;
          light.matrix.copy(room.matrix);
          light.visible = false;
          rooms.current.add(light);
          reaction.light = light;
        }
      }
      responses.current.set(hit.home, reaction);
      changed = true;
    }
    if (changed) setResidents([...responses.current.values()]);
    if (next.size === broken.current.size && [...next].every((i) => broken.current.has(i))) return;
    broken.current = next;
    const old = holes.current.geometry;
    holes.current.geometry = brokenGeometry(built.panes, next) ?? new THREE.BufferGeometry();
    old.dispose();
  });
  useEffect(
    () => () => {
      holes.current?.geometry.dispose();
      built.interior?.dispose();
      built.glazing?.dispose();
      built.alleys?.dispose();
      built.streets?.dispose();
      built.flats?.dispose();
      built.brick?.dispose();
      built.siding?.dispose();
      built.stone?.dispose();
      built.solid?.dispose();
      built.winter?.dispose();
      built.glow?.dispose();
      built.numbers?.dispose();
      built.text?.dispose();
      built.wire?.dispose();
      built.bulbs?.dispose();
      built.lit?.dispose();
      built.pools?.dispose();
    },
    [built],
  );
  return (
    <group>
      {built.entries.size > 0 && <mesh ref={porchLamp} visible={false}>
        <sphereGeometry args={[0.085,8,6]}/>
        <meshBasicMaterial color="#ffe098" toneMapped={false}/>
      </mesh>}
      {built.interior && <mesh geometry={built.interior} material={materials.interior} />}
      {built.glazing && <mesh geometry={built.glazing} material={materials.glazing} />}
      {built.alleys && <mesh geometry={built.alleys} material={materials.alleys} receiveShadow />}
      {built.streets && <mesh geometry={built.streets} material={materials.streets} receiveShadow />}
      {built.flats && <mesh geometry={built.flats} material={materials.flat} receiveShadow />}
      {built.brick && <mesh geometry={built.brick} material={materials.brick} castShadow receiveShadow />}
      {built.siding && <mesh geometry={built.siding} material={materials.siding} castShadow receiveShadow />}
      {built.stone && <mesh geometry={built.stone} material={materials.stone} castShadow receiveShadow />}
      {built.winter && <mesh ref={winterMesh} geometry={built.winter} material={materials.solid} receiveShadow />}
      {built.solid && <mesh geometry={built.solid} material={materials.solid} castShadow receiveShadow />}
      {built.glow && <mesh geometry={built.glow} material={materials.glow} />}
      {residents.map(r => <Homeowner key={r.home + r.start} game={game} reaction={r} />)}
      {built.flues.length>0 && <ChimneySmoke sources={built.flues} game={game}/>}
      {data.boxes.map(b => b.variant==="parish-sign" ? <ParishSign key={b.id} box={b}/> : null)}
      <group ref={rooms} dispose={null} />
      <mesh ref={holes} material={materials.solid} />
      {built.numbers && <mesh geometry={built.numbers} material={materials.numbers} receiveShadow />}
      {built.text && <mesh geometry={built.text} material={materials.text} />}
      {built.wire && <mesh geometry={built.wire} material={materials.wire} renderOrder={2} />}
      {built.lit && <mesh geometry={built.lit} material={lights.lit} castShadow />}
      {built.pools && <mesh geometry={built.pools} material={lights.pool} renderOrder={1} />}
      {built.bulbs && <points geometry={built.bulbs} material={lights.bulb} />}
      {built.bulbs && <points geometry={built.bulbs} material={lights.halo} renderOrder={3} />}
      {[...data.boxes, ...data.decor].filter(isSpecial).map((box) => {
        if (box.variant === "snowpile") return <SnowPile key={box.id} box={box} />;
        if (box.variant?.startsWith("hockey-net")) return <HockeyNet key={box.id} box={box} />;
        return <Prop key={box.id} box={box} />;
      })}
    </group>
  );
}

function distanceTo(r: Rect, x: number, z: number): number {
  return Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
}

/**
 * Static scenery, drawn from the world manifest with placeholder geometry.
 * Sections are built as the player comes near and dropped once they are far behind.
 */
export function World({ game }: { game: Game }) {
  const world = game.world;
  const sections = useMemo(() => cutIntoSections(world), [world]);
  const [active, setActive] = useState<SectionData[]>([]);
  const activeKeys = useRef("");
  const nextCheck = useRef(0);

  const viewer = useMemo(() => new THREE.Vector3(), []);
  const materials = useMemo<Materials>(
    () => {
      const atlas = makeGlyphAtlas();
      const glow = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: "#ffcf66", emissiveIntensity: 0.5, roughness: 0.6 });
      const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
      const atlasGlass = makeWindowAtlas(seeded("window frost"));
      solid.addEventListener("dispose",()=>atlasGlass.dispose());
      solid.onBeforeCompile = shader => windowGlass(shader,atlasGlass,false,GLASS,viewer);
      glow.onBeforeCompile = shader => {
        windowGlass(shader,atlasGlass,true,GLASS,viewer);
        shader.uniforms.uBedtime = { get value() { return daylight.bedtime; } };
        shader.uniforms.uTvTime = { get value() { return daylight.tvNight ? performance.now() / 1000 : -1; } };
        shader.vertexShader = `
          attribute vec2 bedtime;
          uniform float uBedtime, uTvTime;
          varying vec2 vWindowLight;
        ` + shader.vertexShader.replace("#include <begin_vertex>", `
          #include <begin_vertex>
          vWindowLight = vec2(step(uBedtime + 0.5, bedtime.x), 0.);
          if (uTvTime >= 0. && uBedtime >= bedtime.x && uBedtime < bedtime.y) {
            // Gentle changes in screen brightness, out of phase across houses.
            float t = uTvTime + bedtime.x * 7.3;
            float level = 0.15 + 0.04 * sin(t * 2.3) + 0.025 * sin(t * 5.7) + 0.03 * sin(t * 0.83);
            vWindowLight = vec2(0., level);
          }
        `);
        shader.fragmentShader = "varying vec2 vWindowLight;\n" +
          shader.fragmentShader.replace("#include <emissivemap_fragment>", `
            #include <emissivemap_fragment>
            totalEmissiveRadiance = totalEmissiveRadiance * vWindowLight.x + vec3(0.18, 0.48, 1.) * vWindowLight.y;
          `);
      };
      return {
        interior: porchMaterial(),
        glazing: Object.assign(new THREE.MeshStandardMaterial({vertexColors:true,transparent:true,depthWrite:false}),{
          onBeforeCompile(shader: Parameters<THREE.MeshStandardMaterial["onBeforeCompile"]>[0]) {
            windowGlass(shader,atlasGlass,false,GLASS,viewer,true);
          },
        }),
        alleys: alleyMaterial(),
        streets: roadMaterial(() => game.world.plowRoute?.length ? game.serverTick(performance.now()) : 0),
        flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
        brick: wallMaterial(true, seeded("brick")),
        stone: fieldstoneMaterial(seeded("fieldstone")),
        siding: wallMaterial(false, seeded("siding")),
        solid,
        glow,
        wake: new THREE.MeshBasicMaterial({ color: "#ffd488", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
        wire: new THREE.MeshStandardMaterial({ map: makeChainLinkTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 }),
        numbers: new THREE.MeshStandardMaterial({ map: atlas, color: "#d6c9ac", roughness: 1, alphaTest: 0.35 }),
        text: new THREE.MeshBasicMaterial({ map: atlas, transparent: true, alphaTest: 0.35 }),
      };
    },
    [game],
  );
  const lights = useMemo(() => lightMaterials(), []);
  useEffect(() => () => lights.dispose(), [lights]);
  useEffect(
    () => () => {
      materials.alleys.map?.dispose();
      materials.streets.map?.dispose();
      materials.streets.roughnessMap?.dispose();
      materials.brick.map?.dispose();
      materials.siding.map?.dispose();
      materials.stone.map?.dispose();
      materials.stone.bumpMap?.dispose();
      materials.text.map?.dispose();
      materials.wire.map?.dispose();
      Object.values(materials).forEach((m) => m.dispose());
    },
    [materials],
  );

  useFrame(({ clock }) => {
    const eye = game.selfPos;
    viewer.set(eye.x, eye.y + 1.55, eye.z);
    // Lit windows: a soft glow by day, bright after dark.
    materials.glow.emissiveIntensity = 0.45 + 0.1 * daylight.night;
    lights.set(daylight.night);
    if (clock.elapsedTime < nextCheck.current) return;
    nextCheck.current = clock.elapsedTime + 0.3;
    const p = game.selfPos;
    const held = new Set(activeKeys.current.split("|"));
    const next = sections.filter((s) => distanceTo(s, p.x, p.z) < (held.has(s.key) ? KEEP_RADIUS : LOAD_RADIUS));
    const keys = next.map((s) => s.key).join("|");
    if (keys === activeKeys.current) return;
    activeKeys.current = keys;
    setActive(next);
  });

  const b = world.bounds;
  const pad = 120;
  return (
    <group>
      <mesh position={[(b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[b.maxX - b.minX + pad * 2, b.maxZ - b.minZ + pad * 2]} />
        <meshStandardMaterial color={SNOW_COLOR} roughness={1} />
      </mesh>
      <SnowGround game={game} />
      {active.map((s) => (
        <Section key={s.key} data={s} materials={materials} lights={lights} game={game} />
      ))}
    </group>
  );
}

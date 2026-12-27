import { wallGeometry } from "./houseWalls";
import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { TOM_HOUSE, houseFrame, type Facing } from "@lansdale/world";

/** What the section builder's mesh collectors offer; see Mesher and Lettering in World.tsx. */
interface Shapes {
  add(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx?: number, ry?: number, rz?: number): void;
  box(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
}
interface Writer {
  write(text: string, x: number, y: number, z: number, height: number, face: Facing): void;
}

const STONES = ["#b39a78", "#84705a", "#a88c6c", "#8d7a68", "#b7a58c"];
const SIDING = "#e6e3dc";
const CLAP = "#d2cfc6";
const TRIM = "#fbfaf7";
const SILL = "#c9c5bc";
const SHINGLE = "#565a61";
const SNOW = "#f7fafd";
const GLASS = "#9fb6c9";
const IRON = "#23262b";
const BRICK = "#8a5a44";
const PLATE = "#1d2530";
const GREEN = "#2f6b57";
const SHRUB = "#44603f";
/** Rise over run of the two gables. */
const PITCH = 0.93;

const BALL = new THREE.SphereGeometry(1, 8, 6);

type Point = [number, number];

/** A flat outline (convex, in metres) pushed one unit deep along Z, centred on Z = 0. */
export function prism(outline: Point[]): THREE.BufferGeometry {
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = outline[i]!;
    const [x1, y1] = outline[(i + 1) % n]!;
    area += x0 * y1 - x1 * y0;
  }
  const ring = area < 0 ? [...outline].reverse() : outline;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    const base = position.length / 3;
    for (const [x, y] of ring) {
      position.push(x, y, side / 2);
      normal.push(0, 0, side);
    }
    for (let i = 1; i < n - 1; i++) index.push(base, base + (side > 0 ? i : i + 1), base + (side > 0 ? i + 1 : i));
  }
  for (let i = 0; i < n; i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[(i + 1) % n]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const base = position.length / 3;
    position.push(ax, ay, 0.5, ax, ay, -0.5, bx, by, -0.5, bx, by, 0.5);
    for (let k = 0; k < 4; k++) normal.push((by - ay) / len, -(bx - ax) / len, 0);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setIndex(index);
  return g;
}

export function seeded(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The four sides of the house: the street side, the back, and the ends as seen from the street. */
type Wall = "front" | "back" | "left" | "right";

/**
 * Tom's house, drawn whole from its outline. Positions are in the house's own frame (see
 * TOM_HOUSE): `u` along the front from the left, `v` back from the front wall, `y` up.
 */
export function tomsHouse(solid: Shapes, glow: Shapes, text: Writer, box: WorldBox, stone: Shapes): void {
  const face = (/-(n|s|e|w)$/.exec(box.variant ?? "")?.[1] ?? "s") as Facing;
  const f = houseFrame({ minX: box.x - box.hx, maxX: box.x + box.hx, minZ: box.z - box.hz, maxZ: box.z + box.hz }, face);
  const T = TOM_HOUSE;
  const U = T.rearEnd + T.garageWidth;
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
    // The snow stops a little short of the eave and the rakes, so the roof's edge shows.
    const len = Math.hypot(ridge[0] - eave[0], ridge[1] - eave[1]);
    const edge: Point = [eave[0] + ((ridge[0] - eave[0]) * 0.1) / len, eave[1] + ((ridge[1] - eave[1]) * 0.1) / len];
    run(SNOW, [lift(edge, 0.12), lift(ridge, 0.12), lift(ridge, 0.32), lift(edge, 0.32)], from + 0.08, to - 0.08);
  };
  /** A box on a wall: `a` runs along it, `at` is where the wall stands, `out0..out1` how far it stands off. */
  const onWall = (m: Shapes, color: string, wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, out0: number, out1: number) => {
    const s = wall === "front" || wall === "left" ? -1 : 1;
    const lo = Math.min(at + s * out0, at + s * out1);
    const hi = Math.max(at + s * out0, at + s * out1);
    if (wall === "front" || wall === "back") bx(m, color, a0, a1, y0, y1, lo, hi);
    else bx(m, color, lo, hi, y0, y1, a0, a1);
  };
  /** A window in a white frame with a sill. `panes` side by side share the frame. */
  const win = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number, lit: number, panes = 1) => {
    onWall(solid, TRIM, wall, a0 - 0.1, a1 + 0.1, y0 - 0.1, y1 + 0.1, at, 0, 0.05);
    onWall(solid, SILL, wall, a0 - 0.16, a1 + 0.16, y0 - 0.17, y0 - 0.1, at, 0, 0.11);
    const glass = rnd() < lit ? glow : solid;
    const each = (a1 - a0 - (panes - 1) * 0.12) / panes;
    for (let i = 0; i < panes; i++) onWall(glass, GLASS, wall, a0 + i * (each + 0.12), a0 + i * (each + 0.12) + each, y0, y1, at, 0.05, 0.08);
  };
  function fieldstone(u0:number,u1:number,top:number,v0:number,v1:number){
    const [x,z]=f.at((u0+u1)/2,(v0+v1)/2);
    const [width,depth]=f.size(u1-u0,v1-v0);
    const shell=wallGeometry(width,top,depth);
    stone.add(shell,"#ffffff",x,top/2,z,1,1,1);
    shell.dispose();
  }
  /** The shadow lines of clapboard siding. */
  const clap = (wall: Wall, a0: number, a1: number, y0: number, y1: number, at: number) => {
    for (let y = y0 + 0.3; y < y1 - 0.05; y += 0.3) onWall(solid, CLAP, wall, a0, a1, y, y + 0.025, at, 0, 0.015);
  };
  const clapGable = (wall: Wall, centre: number, half: number, peak: number, at: number) => {
    for (let y = T.eave; y < peak - 0.3; y += 0.3) {
      const w = half * (1 - (y - T.eave) / (peak - T.eave)) - 0.06;
      onWall(solid, CLAP, wall, centre - w, centre + w, y, y + 0.025, at, 0, 0.015);
    }
  };
  /** A straight run of iron railing between two points (along u or along v), standing on `base`. */
  const iron = (u0: number, v0: number, u1: number, v1: number, base: number, top: number) => {
    const len = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(1, Math.round(len / 0.28));
    for (const y of [base + top - 0.06, base + 0.12]) {
      bx(solid, IRON, Math.min(u0, u1) - 0.02, Math.max(u0, u1) + 0.02, y, y + 0.04, Math.min(v0, v1) - 0.02, Math.max(v0, v1) + 0.02);
    }
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      const v = v0 + ((v1 - v0) * i) / n;
      const post = i === 0 || i === n;
      const t = post ? 0.03 : 0.013;
      bx(solid, IRON, u - t, u + t, base, base + top + (post ? 0.08 : 0), v - t, v + t);
    }
  };
  const shrub = (u: number, v: number, size: number) => {
    const [x, z] = f.at(u, v);
    solid.add(BALL, SHRUB, x, size * 0.8, z, size, size * 0.85, size);
    solid.add(BALL, SNOW, x, size * 1.45, z, size * 0.82, size * 0.35, size * 0.82);
  };

  // ---- the front gable: stone below, siding above, and the stone bay window
  const g0 = T.wingEnd;
  const g1 = T.gableEnd;
  const gc = (g0 + g1) / 2;
  const half = (g1 - g0) / 2;
  const peak = T.eave + half * PITCH;
  const over = 0.35;
  fieldstone(g0, g1, T.stone, 0, V);
  bx(solid, SIDING, g0, g1, T.stone, T.eave, 0, V);
  alongV(SIDING, [[g0, T.eave], [g1, T.eave], [gc, peak]], 0, V);
  roof("v", [g0 - over, T.eave - over * PITCH], [gc, peak], -0.3, V + 0.3);
  roof("v", [g1 + over, T.eave - over * PITCH], [gc, peak], -0.3, V + 0.3);
  clap("front", g0, g1, T.stone, T.eave, 0);
  clapGable("front", gc, half, peak, 0);
  win("front", gc - 0.95, gc + 0.95, 3.75, 5.15, 0, 0.4, 2);

  const bay = T.bayOut;
  const b0 = gc - T.bayHalf;
  const b1 = gc + T.bayHalf;
  fieldstone(b0, b1, T.bayTop, -bay, 0);
  roof("u", [-bay - 0.3, 2.82], [0, 3.5], b0 - 0.25, b1 + 0.25);
  // Three windows: the wide one, and a narrow one at each corner.
  const bayLit = rnd() < 0.8 ? 1 : 0;
  win("front", gc - 0.8, gc + 0.8, 1.0, 2.4, -bay, bayLit);
  for (const s of [-1, 1]) win("front", gc + s * 1.3 - 0.22, gc + s * 1.3 + 0.22, 1.0, 2.4, -bay, bayLit);
  win("left", -bay + 0.18, -0.14, 1.0, 2.4, b0, bayLit);
  win("right", -bay + 0.18, -0.14, 1.0, 2.4, b1, bayLit);

  // ---- the second gable, set back over the covered patio
  const r1 = T.rearEnd;
  const rHalf = r1 - g1;
  const rPeak = T.eave + rHalf * PITCH;
  const rf = T.rearFront;
  fieldstone(g1, r1, T.stone, rf, V);
  bx(solid, SIDING, g1, r1, T.stone, T.eave, rf, V);
  alongV(SIDING, [[g1 - rHalf, T.eave], [r1, T.eave], [g1, rPeak]], rf, V);
  roof("v", [g1 - rHalf - over, T.eave - over * PITCH], [g1, rPeak], rf - 0.3, V + 0.3);
  roof("v", [r1 + over, T.eave - over * PITCH], [g1, rPeak], rf - 0.3, V + 0.3);
  clap("front", g1, r1, 3.7, T.eave, rf);
  clapGable("front", g1, rHalf, rPeak, rf);
  clap("right", rf, V, T.garageTop + 0.3, T.eave, r1);
  win("front", (g1 + r1) / 2 - 0.9, (g1 + r1) / 2 + 0.9, 3.85, 5.15, rf, 0.4, 2);
  // The louvred vent under the peak.
  onWall(solid, SILL, "front", g1 + 0.25, g1 + 0.65, rPeak - 1.5, rPeak - 0.95, rf, 0, 0.04);
  // The patio's lean-to roof on one post, with the side door under it.
  roof("u", [-0.35, T.patio + 2.5], [rf, 3.3], g1, r1 + 0.3);
  bx(solid, TRIM, g1, r1, T.patio + 2.33, T.patio + 2.5, 0, 0.16);
  bx(solid, TRIM, r1 - 0.2, r1 - 0.04, T.patio, T.patio + 2.33, 0, 0.16);
  alongV(TRIM, [[r1 - 0.2, T.patio + 1.75], [r1 - 0.2, T.patio + 1.92], [r1 - 0.62, T.patio + 2.34], [r1 - 0.79, T.patio + 2.34]], 0.03, 0.13);
  onWall(solid, TRIM, "front", g1 + 0.45, g1 + 1.55, T.patio, 2.3, rf, 0, 0.05);
  onWall(solid, "#dfe3e6", "front", g1 + 0.55, g1 + 1.45, T.patio, 2.2, rf, 0.05, 0.08);
  onWall(rnd() < 0.5 ? glow : solid, GLASS, "front", g1 + 0.68, g1 + 1.32, 1.3, 2.05, rf, 0.08, 0.1);
  win("front", g1 + 1.95, g1 + 2.6, 1.2, 2.2, rf, 0.5);

  // ---- the low wing and its porch, both under one long roof that comes down from the ridge
  const pd = T.porchDeep;
  const eave: Point = [-0.35, T.deck + 2.35];
  const ridge: Point = [6.4, 5.2];
  const backEave: Point = [V + 0.3, 3.2];
  const slope = (ridge[1] - eave[1]) / (ridge[0] - eave[0]);
  const backSlope = (ridge[1] - backEave[1]) / (backEave[0] - ridge[0]);
  fieldstone(0, g0, T.stone, pd, V);
  alongU(SIDING, [[pd, T.stone], [V, T.stone], [V, backEave[1] + backSlope * 0.3 - 0.03], [ridge[0], ridge[1] - 0.03], [pd, eave[1] + slope * (pd - eave[0]) - 0.03]], 0, g0);
  roof("u", eave, ridge, -0.3, g0);
  roof("u", backEave, ridge, -0.3, g0);
  win("left", 5.6, 6.9, 1.2, 2.45, 0, 0.5);
  win("left", 6.0, 6.8, 3.4, 4.3, 0, 0.3);

  // Posts with knee braces, the beam they carry, and iron rail on all but the bay with the steps.
  const beam = T.deck + 2.3;
  const posts = [0.1, g0 / 2, g0 - 0.1];
  bx(solid, TRIM, 0, g0, beam, beam + 0.17, 0.02, 0.18);
  for (const u of posts) bx(solid, TRIM, u - 0.08, u + 0.08, T.deck, beam, 0.02, 0.18);
  const brace = (u: number, dir: number) =>
    alongV(TRIM, [[u + dir * 0.08, beam - 0.6], [u + dir * 0.08, beam - 0.43], [u + dir * 0.5, beam], [u + dir * 0.67, beam]], 0.05, 0.15);
  brace(posts[0]!, 1);
  brace(posts[1]!, -1);
  brace(posts[1]!, 1);
  brace(posts[2]!, -1);
  iron(posts[1]! + 0.1, 0.1, posts[2]! - 0.1, 0.1, T.deck, 0.9);
  iron(0.1, 0.2, 0.1, pd - 0.05, T.deck, 0.9);
  // A stone step up to the open bay.
  bx(solid, "#a8a399", 0.5, posts[1]! - 0.4, 0, T.deck / 2, -0.45, 0);

  // The arched front door, white, in the stone wall behind the porch.
  const dc = 3.35;
  onWall(solid, TRIM, "front", dc - 0.62, dc + 0.62, T.deck, 2.25, pd, 0, 0.06);
  const arch: Point[] = [];
  for (let i = 0; i <= 10; i++) arch.push([dc + Math.cos((Math.PI * i) / 10) * 0.62, 2.25 + Math.sin((Math.PI * i) / 10) * 0.62]);
  alongV(TRIM, arch, pd - 0.06, pd);
  onWall(solid, "#dfe3e6", "front", dc - 0.46, dc + 0.46, T.deck, 2.2, pd, 0.06, 0.09);
  onWall(rnd() < 0.6 ? glow : solid, GLASS, "front", dc - 0.3, dc + 0.3, 1.45, 2.05, pd, 0.09, 0.11);
  onWall(solid, "#b08d3c", "front", dc + 0.3, dc + 0.38, 1.25, 1.33, pd, 0.09, 0.14);
  // Two green porch chairs, facing the street.
  for (const u of [0.9, 1.75]) {
    bx(solid, GREEN, u, u + 0.55, T.deck, T.deck + 0.42, pd - 0.75, pd - 0.2);
    bx(solid, GREEN, u, u + 0.55, T.deck + 0.42, T.deck + 0.9, pd - 0.3, pd - 0.2);
  }
  // The house number, hung from the beam over the steps.
  const label = (box.address ?? T.address).split(" ")[0]!;
  const plateY = beam - 0.15;
  const plateW = label.length * 0.22 * 0.62 + 0.12;
  const pc = (posts[0]! + posts[1]!) / 2;
  bx(solid, PLATE, pc - plateW / 2, pc + plateW / 2, plateY - 0.15, plateY + 0.15, 0.06, 0.14);
  const [px, pz] = f.at(pc, 0.05);
  text.write(label, px, plateY, pz, 0.22, face);

  // ---- the chimney, up through the long roof, with its iron T
  const c0 = 3.85;
  const c1 = 4.75;
  const chimneyTop = 9;
  bx(solid, BRICK, c0, c1, T.wingTop, chimneyTop, 3, 3.9);
  bx(solid, "#6f4a3a", c0 - 0.08, c1 + 0.08, chimneyTop, chimneyTop + 0.14, 2.92, 3.98);
  bx(solid, SNOW, c0 - 0.03, c1 + 0.03, chimneyTop + 0.14, chimneyTop + 0.26, 2.97, 3.93);
  const tc = (c0 + c1) / 2;
  onWall(solid, "#d9d9d4", "front", tc - 0.27, tc + 0.27, 7.5, 7.62, 3, 0, 0.05);
  onWall(solid, "#d9d9d4", "front", tc - 0.06, tc + 0.06, 6.85, 7.5, 3, 0, 0.05);
  for (let i = 0; i < 10; i++) {
    const y = 4.3 + rnd() * 4.3;
    const a = c0 + rnd() * 0.55;
    onWall(solid, STONES[Math.floor(rnd() * STONES.length)]!, "front", a, a + 0.3, y, y + 0.18, 3, 0, 0.02);
  }

  // Twin garage doors below the covered second-floor deck.
  const gf=T.garageFront, gb=V-T.garageBack, deck=T.garageTop;
  const mid=(r1+U)/2;
  bx(solid,SIDING,r1,U,0,deck-0.12,gf,gb);
  clap("front",r1,U,0,deck-0.12,gf);
  clap("right",gf,gb,0,deck-0.12,U);
  for(const side of [-1,1]){
    const c=mid+side*1.4;
    const door=(color:string,a:number,b:number,y:number,h:number,out:number)=>
      onWall(solid,color,"front",c+a,c+b,y,y+h,gf,0.02,out);
    door(TRIM,-1.4,1.4,0,2.29,0.09);
    door("#938f85",-1.34,1.34,0,2.2,0.103);
    for(let row=0;row<4;row++){
      const y=0.035+row*0.535;
      door("#e6e3dc",-1.32,1.32,y,0.52,0.12);
      for(let i=0;i<4;i++){
        const a=-1.27+i*0.65;
        door("#bcb9af",a,a+0.59,y+0.059,0.4,0.134);
        door("#f1efe7",a+0.03,a+0.56,y+0.085,0.35,0.15);
      }
    }
  }
  bx(solid,SILL,r1,U+0.05,deck-0.14,deck,gf-0.08,gb+0.05);
  bx(solid,TRIM,r1,U+0.03,deck-0.17,deck-0.1,gf-0.1,gf);
  const landing=gf+T.stairCount*T.tread, outer=U+T.stairWidth;
  // Slim black pipe railing with an opening onto the stair landing.
  function pipe(a:number,b:number,c:number,d:number){
    for(const h of [0.46,0.96])
      bx(solid,IRON,a-0.02,c+0.02,deck+h,deck+h+0.037,b-0.02,d+0.02);
    const n=Math.ceil((c-a+d-b)/2.2);
    for(let i=0;i<=n;i++){
      const u=a+(c-a)*i/n,v=b+(d-b)*i/n;
      bx(solid,IRON,u-0.023,u+0.023,deck,deck+1.02,v-0.023,v+0.023);
    }
  }
  pipe(r1,gf,U,gf);
  pipe(r1,gb,U,gb);
  pipe(U,gf,U,landing);
  pipe(U,landing+T.stairWidth,U,gb);
  pipe(U,landing+T.stairWidth,outer,landing+T.stairWidth);
  pipe(outer,landing,outer,landing+T.stairWidth);
  for(let i=0;i<T.stairCount;i++){
    const v=gf+i*T.tread, y=deck*(i+1)/T.stairCount;
    bx(solid,IRON,U,outer,y-0.055,y,v,v+T.tread);
    bx(solid,SNOW,outer-0.15,outer,y,y+0.035,v,v+T.tread);
    if(i%3===0) bx(solid,IRON,outer-0.025,outer+0.025,y,y+0.98,v,v+0.04);
  }
  bx(solid,IRON,U,outer,deck-0.08,deck,landing,landing+T.stairWidth);
  for(const u of [U+0.05,outer-0.05]){
    alongU(IRON,[[gf,0.08],[landing,deck-0.12],[landing,deck],[gf,0.2]],u-0.035,u+0.035);
    bx(solid,IRON,u-0.03,u+0.03,0,deck,landing+1,landing+1.06);
  }
  alongU(IRON,[[gf,1.13],[landing,deck+0.96],[landing,deck+1.01],[gf,1.18]],outer-0.025,outer+0.025);

  // Low shed roof, set back from the open strip along the front rail.
  const post=U-0.5, start=gf+0.86;
  roof("v",[U-0.18,5.13],[r1,5.52],start-0.25,gb+0.15);
  bx(solid,TRIM,post-0.1,post+0.1,5.01,5.17,start-0.22,gb+0.1);
  for(const v of [start,(start+gb)/2,gb-0.15])
    bx(solid,TRIM,post-0.065,post+0.065,deck,5.04,v-0.065,v+0.065);
  alongV(TRIM,[[r1,5.36],[U-0.18,4.97],[U-0.18,5.17],[r1,5.56]],start-0.28,start-0.18);
  bx(solid,TRIM,U-0.21,U-0.09,5.09,5.24,start-0.25,gb+0.15);
  const doorV=gf+2.25;
  onWall(solid,TRIM,"right",doorV-0.54,doorV+0.54,deck,deck+2.17,r1,0,0.08);
  onWall(solid,GLASS,"right",doorV-0.44,doorV+0.44,deck+0.83,deck+2.08,r1,0.08,0.12);
  for(const side of [-1,1]){
    const u=mid+side*1.16,v=gf+2.1;
    const cane="#a98762";
    bx(solid,cane,u-0.36,u+0.36,deck+0.33,deck+0.46,v-0.38,v+0.38);
    bx(solid,"#d6c7ab",u-0.32,u+0.32,deck+0.46,deck+0.54,v-0.32,v+0.32);
    for(const leg of [-0.32,0.32]){
      bx(solid,cane,u-0.36,u+0.36,deck+0.61,deck+0.68,v+leg-0.04,v+leg+0.04);
      for(const x of [-0.31,0.31]) bx(solid,cane,u+x-0.035,u+x+0.035,deck,deck+0.62,v+leg-0.035,v+leg+0.035);
    }
    for(let i=-4;i<=4;i++)
      bx(solid,cane,u+side*0.33-0.035,u+side*0.33+0.035,deck+0.42,deck+1,v+i*0.08-0.035,v+i*0.08+0.035);
  }
  bx(solid,"#876448",mid-0.42,mid+0.42,deck+0.44,deck+0.51,gf+1.75,gf+2.45);
  bx(solid,IRON,mid-0.05,mid+0.05,deck,deck+0.44,gf+2.05,gf+2.15);

  // ---- the back: kitchen door, and windows on both floors
  onWall(solid, "#4a3a31", "back", gc - 0.5, gc + 0.5, 0, 2.1, V, 0, 0.05);
  bx(solid, "#a8a399", gc - 0.7, gc + 0.7, 0, 0.16, V, V + 0.7);
  win("back", gc + 1.1, gc + 2.2, 1.2, 2.45, V, 0.6);
  win("back", gc - 0.85, gc + 0.85, 3.8, 5.1, V, 0.3, 2);
  win("back", g1 + 0.8, r1 - 0.8, 1.2, 2.45, V, 0.5);
  win("back", g1 + 0.8, r1 - 0.8, 3.8, 5.1, V, 0.3);
  win("back", 1.9, 3.3, 1.2, 2.45, V, 0.5);
  clap("back", g0, r1, T.stone, T.eave, V);

  // ---- the iron fence round the front patio, and the shrubs along it
  const fo = -T.fenceOut;
  iron(T.gate, fo, r1, fo, 0, T.fenceTop);
  iron(r1, fo, r1, gf, 0, T.fenceTop);
  iron(g1 - 0.1, fo, g1 - 0.1, 0, 0, T.fenceTop);
  for (let u = T.gate + 0.7; u < r1; u += 1.25) shrub(u, fo - 0.6, 0.36 + rnd() * 0.1);
  shrub(posts[1]! + 0.5, -0.65, 0.5);
  shrub(g0 - 0.5, -0.6, 0.42);
}

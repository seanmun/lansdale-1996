import { fourthStair } from "@lansdale/world";
import { daylight } from "./Sky";
import { viewDistance } from "./renderQuality";
import { smooth, noise } from "./snowNoise";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { fairviewField, pileHeight, sledRuns, type WorldBox, type Rect, type WorldManifest } from "@lansdale/shared";
import type { Game } from "../game/Game";

/**
 * The snow on the ground: a height field that lies a hand deep over everything
 * that has not been cleared, drifts a little, heaps up along shovelled edges and
 * follows the banked front yards. It is drawn only; the simulation's ground stays
 * flat, so players wade through it.
 */

/** Depth of undisturbed snow, meters. */
const DEPTH = 0.16;
/** Height of the heap thrown up beside a cleared edge, and how far from the edge it peaks. */
const HEAP = 0.09;
const HEAP_AT = 0.7;
/** How far outside a banked yard the ground has come back down. */
const YARD_SLOPE = 0.8;

const LOW = new THREE.Color("#dbe4ef");
const HIGH = new THREE.Color("#fcfdff");

// ------------------------------------------------------------ what is where

const BUCKET = 8;
/** Rectangles are filed under every bucket within this distance, so a point query needs one bucket. */
const MARGIN = 2;
const EMPTY: readonly never[] = [];

class RectGrid<T extends Rect> {
  private cells = new Map<number, T[]>();
  private key = (ix: number, iz: number) => (ix + 8192) * 16384 + (iz + 8192);

  add(r: T): void {
    for (let ix = Math.floor((r.minX - MARGIN) / BUCKET); ix <= Math.floor((r.maxX + MARGIN) / BUCKET); ix++) {
      for (let iz = Math.floor((r.minZ - MARGIN) / BUCKET); iz <= Math.floor((r.maxZ + MARGIN) / BUCKET); iz++) {
        const k = this.key(ix, iz);
        const list = this.cells.get(k);
        if (list) list.push(r);
        else this.cells.set(k, [r]);
      }
    }
  }

  at(x: number, z: number): readonly T[] {
    return this.cells.get(this.key(Math.floor(x / BUCKET), Math.floor(z / BUCKET))) ?? EMPTY;
  }
}

interface Yard extends Rect {
  top: number;
}

interface Terrain {
  field?: WorldBox;
  /** Roads, sidewalks and lots: bare ground. */
  cleared: RectGrid<Rect>;
  /** Porches and stairs: no snow on them, but the ground under them keeps its height. */
  swept: RectGrid<Rect>;
  yards: RectGrid<Yard>;
}

const cache = new WeakMap<WorldManifest, Terrain>();

function terrainOf(world: WorldManifest): Terrain {
  let t = cache.get(world);
  if (t) return t;
  t = { cleared: new RectGrid(), swept: new RectGrid(), yards: new RectGrid() };
  for (const r of [...world.roads, ...world.sidewalks, ...(world.paved ?? [])]) t.cleared.add(r);
  for (const b of world.boxes) {
    const rect = { minX: b.x - b.hx, maxX: b.x + b.hx, minZ: b.z - b.hz, maxZ: b.z + b.hz };
    if (b.id===fairviewField.id) t.field=b;
    else if (b.variant === "yard" && !b.id.includes("-yard-")) t.yards.add({ ...rect, top: b.y + b.hy });
    // Raised yards must not project through the exposed concrete of the Fourth Street flight.
    else if (fourthStair(b)) t.cleared.add(rect);
    else if (b.variant === "stair" || b.variant?.startsWith("porch-")) t.swept.add(rect);
  }
  cache.set(world, t);
  return t;
}

/** Distance to the nearest rectangle: negative inside one (by how deep), capped at MARGIN outside. */
function signed(list: readonly Rect[], x: number, z: number): number {
  let out = MARGIN;
  let deep = -1;
  for (const r of list) {
    const dx = Math.max(r.minX - x, x - r.maxX);
    const dz = Math.max(r.minZ - z, z - r.maxZ);
    if (dx <= 0 && dz <= 0) deep = Math.max(deep, -Math.max(dx, dz));
    else if (deep < 0) out = Math.min(out, Math.hypot(Math.max(dx, 0), Math.max(dz, 0)));
  }
  return deep >= 0 ? -deep : out;
}

interface Sample {
  y: number;
  /** 0 in a hollow to 1 on a crest, for shading. */
  lift: number;
  /** Deep inside cleared ground: nothing to draw. */
  bare: boolean;
}

function sample(t: Terrain, x: number, z: number, cell: number, out: Sample): void {
  const ground = signed(t.cleared.at(x, z), x, z);
  const edge = Math.min(ground, signed(t.swept.at(x, z), x, z));
  const field=t.field;
  const onBlock=field && Math.abs(x-field.x)<=field.hx && Math.abs(z-field.z)<=field.hz;
  let base=onBlock ? pileHeight(field,x,z) : 0;
  for (const yard of t.yards.at(x, z)) {
    const d = Math.hypot(Math.max(yard.minX - x, 0, x - yard.maxX), Math.max(yard.minZ - z, 0, z - yard.maxZ));
    if (d < YARD_SLOPE) base = Math.max(base, yard.top * (1 - d / YARD_SLOPE));
  }
  // Half a meter of rise per meter from the edge, carried on below the ground inside it,
  // so the snow line falls exactly on the edge whatever the size of the grid.
  let y = base * smooth(ground / 0.4) + Math.max(-cell * 0.5, Math.min(DEPTH, edge * 0.5));
  let lift = 0.5;
  if (edge > 0) {
    const open = smooth(edge / 1.2);
    const drift = (noise(x / 6, z / 6) - 0.5) * 0.13 + (noise(x / 1.7 + 40, z / 1.7 + 40) - 0.5) * 0.05;
    // Uneven shovel throws leave a scalloped lip and pockets of deeper powder.
    const load=onBlock ? noise(x*0.81,z*0.81)-0.5 : 0;
    const heap = HEAP*(1+load*1.4)*Math.exp(-(((edge-HEAP_AT-load*0.42)/0.45)**2));
    y += heap + drift * open;
    lift = Math.max(0, Math.min(1, 0.5 + (drift * open) / 0.12 + heap / HEAP / 2 - (1 - smooth(edge / 0.5)) * 0.5));
    if(onBlock){
      const ripple=(noise(x*0.64+z*0.21,z*1.65)-0.5)*open;
      y+=ripple*0.032;
      lift+=ripple*0.23;
      // Broad packed paths under the sleds. The two narrow runner marks
      // are laid down separately on each ride and fade with the weather.
      for(const run of sledRuns){
        if(run.id!==field.id) continue;
        const along=(x-run.x)*run.dx+(z-run.z)*run.dz;
        const across=Math.abs((x-run.x)*run.dz-(z-run.z)*run.dx);
        if(across>1.15 || along< -1.6 || along>run.length+0.6) continue;
        const worn=(1-smooth((across-0.3)/0.85))*smooth((along+1.6)/1.2)
          *smooth((run.length+0.6-along)/0.9)*smooth(edge/0.45);
        y+=(base+0.065-y)*worn;
        lift+=(0.14-lift)*worn;
      }
      lift=Math.min(1,Math.max(0,lift));
    }
  }
  out.y = y;
  out.lift = lift;
  out.bare = edge <= -cell;
}

// ------------------------------------------------------------------ meshing

/** The snow over one rectangle of the world, on a grid of about `cell` meters. */
export function buildSnow(world: WorldManifest, area: Rect, cell: number): THREE.BufferGeometry | null {
  const b = world.bounds;
  const minX = Math.max(area.minX, b.minX);
  const maxX = Math.min(area.maxX, b.maxX);
  const minZ = Math.max(area.minZ, b.minZ);
  const maxZ = Math.min(area.maxZ, b.maxZ);
  if (maxX - minX < 1 || maxZ - minZ < 1) return null;
  const t = terrainOf(world);
  const nx = Math.max(1, Math.round((maxX - minX) / cell));
  const nz = Math.max(1, Math.round((maxZ - minZ) / cell));
  const cx = (maxX - minX) / nx;
  const cz = (maxZ - minZ) / nz;

  // One ring of extra samples, so normals match across the seam between two pieces.
  const w = nx + 3;
  const h = nz + 3;
  const ys = new Float32Array(w * h);
  const lifts = new Float32Array(w * h);
  const bare = new Uint8Array(w * h);
  const s: Sample = { y: 0, lift: 0, bare: false };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      sample(t, minX + (i - 1) * cx, minZ + (j - 1) * cz, cell, s);
      ys[j * w + i] = s.y;
      lifts[j * w + i] = s.lift;
      bare[j * w + i] = s.bare ? 1 : 0;
    }
  }

  const count = (nx + 1) * (nz + 1);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const tint = new THREE.Color();
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = (j + 1) * w + i + 1;
      const v = j * (nx + 1) + i;
      const x = minX + i * cx;
      const z = minZ + j * cz;
      position[v * 3] = x;
      position[v * 3 + 1] = ys[k]!;
      position[v * 3 + 2] = z;
      const sx = (ys[k + 1]! - ys[k - 1]!) / (2 * cx);
      const sz = (ys[k + w]! - ys[k - w]!) / (2 * cz);
      const len = Math.hypot(sx, 1, sz);
      normal[v * 3] = -sx / len;
      normal[v * 3 + 1] = 1 / len;
      normal[v * 3 + 2] = -sz / len;
      tint.copy(LOW).lerp(HIGH, lifts[k]!);
      color[v * 3] = tint.r;
      color[v * 3 + 1] = tint.g;
      color[v * 3 + 2] = tint.b;
      uv[v * 2] = x / 3;
      uv[v * 2 + 1] = z / 3;
    }
  }

  const index: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j + 1) * w + i + 1;
      if (bare[k] && bare[k + 1] && bare[k + w] && bare[k + w + 1]) continue;
      const a = j * (nx + 1) + i;
      const c = a + nx + 1;
      index.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  if (!index.length) return null;

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  return g;
}

// ----------------------------------------------------------------- material

/** A repeating normal map of wind-packed grain: broad ripples with a fine crust on top. */
function makeGrainTexture(): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  const octaves: [number, number][] = [
    [6, 1],
    [14, 0.5],
    [34, 0.26],
    [80, 0.12],
  ];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let v = 0;
      for (const [f, amp] of octaves) v += noise((i / size) * f, (j / size) * f, f) * amp;
      height[j * size + i] = v;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const at = (i: number, j: number) => height[((j + size) % size) * size + ((i + size) % size)]!;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) * 9;
      const dy = (at(i, j + 1) - at(i, j - 1)) * 9;
      const len = Math.hypot(dx, dy, 1);
      const k = (j * size + i) * 4;
      data[k] = Math.round((-dx / len) * 127.5 + 127.5);
      data[k + 1] = Math.round((-dy / len) * 127.5 + 127.5);
      data[k + 2] = Math.round((1 / len) * 127.5 + 127.5);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function makeSnowMaterial(): THREE.MeshStandardMaterial {
  const snow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, normalMap: makeGrainTexture(), normalScale: new THREE.Vector2(0.42, 0.42) });
  snow.onBeforeCompile = shader => {
    shader.uniforms.sunOnSnow = { get value() {
      return Math.max(0, Math.min(1, daylight.elevation/9))*(1-daylight.weather.haze);
    }};
    // Fixed crystal locations catch the light as the viewer moves. Fade before
    // the grains become subpixel, especially in stereo.
    shader.vertexShader = "varying vec3 vDrift;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      vDrift = position;
    `);
    shader.fragmentShader = "varying vec3 vDrift; uniform float sunOnSnow;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 eye = cameraPosition-vDrift;
      float nearSnow = 1.-smoothstep(3.,11.,length(eye));
      if (nearSnow*sunOnSnow>0.001) {
        vec2 cell = vDrift.xz*9.;
        vec3 seed = fract(floor(cell).xyx*vec3(.1031,.11369,.13787));
        seed += dot(seed,seed.yzx+19.19);
        vec2 jitter = fract((seed.xx+seed.yz)*seed.zy);
        float shine = smoothstep(.86,1.,cos(dot(normalize(eye),vec3(14.,9.,11.))+jitter.x*31.));
        float fleck = 1.-smoothstep(.018,.108,length(fract(cell)-(.15+.7*jitter)));
        outgoingLight += vec3(.82,.91,1.)*sunOnSnow*nearSnow*shine*fleck*smoothstep(.45,.95,outgoingLight.r);
      }
      #include <opaque_fragment>
    `);
  };
  return snow;
}

/** The snow is meshed in square tiles: finely around the player, coarsely out to where the fog hides it. */
const TILE = 48;

// Sample the same triangle as the nearby snow mesh, including its slope.
export function printSurface(world: WorldManifest, x: number, z: number, normal?: THREE.Vector3) {
  const terrain = terrainOf(world);
  const s: Sample = {y:0,lift:0,bare:false};
  const cell = 0.5;
  const x0 = Math.floor(x/cell)*cell, z0 = Math.floor(z/cell)*cell;
  const far = x-x0+z-z0>cell;
  const dx = far ? -cell : cell;
  const a = far ? x0+cell : x0, b = far ? z0+cell : z0;
  sample(terrain,a,b,cell,s);
  const y=s.y;
  sample(terrain,a+dx,b,cell,s);
  const sx=(s.y-y)/dx;
  sample(terrain,a,b+dx,cell,s);
  const sz=(s.y-y)/dx;
  normal?.set(-sx,1,-sz).normalize();
  return y+sx*(x-a)+sz*(z-b);
}
export function runnerSurface(world:WorldManifest,slope:WorldBox,x:number,z:number){
  const floor=pileHeight(slope,x,z);
  return slope.id===fairviewField.id ? Math.max(floor,printSurface(world,x,z)) : floor;
}
const FINE_RADIUS = 40;
const FINE_KEEP = 56;
const LOAD_RADIUS = viewDistance + 30;
const KEEP_RADIUS = LOAD_RADIUS + 35;

interface Tile extends Rect {
  key: string;
}

function SnowTile({ world, area, fine, material }: { world: WorldManifest; area: Rect; fine: boolean; material: THREE.Material }) {
  const geometry = useMemo(() => buildSnow(world, area, fine ? 0.5 : 2), [world, area, fine]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry ? <mesh geometry={geometry} material={material} receiveShadow /> : null;
}

export function SnowGround({ game }: { game: Game }) {
  const world = game.world;
  const tiles = useMemo(() => {
    const b = world.bounds;
    const out: Tile[] = [];
    for (let ix = Math.floor(b.minX / TILE); ix * TILE < b.maxX; ix++) {
      for (let iz = Math.floor(b.minZ / TILE); iz * TILE < b.maxZ; iz++) {
        out.push({ key: `${ix},${iz}`, minX: ix * TILE, maxX: (ix + 1) * TILE, minZ: iz * TILE, maxZ: (iz + 1) * TILE });
      }
    }
    return out;
  }, [world]);
  const material = useMemo(makeSnowMaterial, []);
  useEffect(
    () => () => {
      material.normalMap?.dispose();
      material.dispose();
    },
    [material],
  );
  const [active, setActive] = useState<{ tile: Tile; fine: boolean }[]>([]);
  const held = useRef(new Map<string, boolean>());
  const nextCheck = useRef(0);

  useFrame(({ clock }) => {
    if (clock.elapsedTime < nextCheck.current) return;
    nextCheck.current = clock.elapsedTime + 0.3;
    const p = game.selfPos;
    const next: { tile: Tile; fine: boolean }[] = [];
    for (const tile of tiles) {
      const d = Math.hypot(Math.max(tile.minX - p.x, 0, p.x - tile.maxX), Math.max(tile.minZ - p.z, 0, p.z - tile.maxZ));
      const was = held.current.get(tile.key);
      if (d >= (was === undefined ? LOAD_RADIUS : KEEP_RADIUS)) continue;
      next.push({ tile, fine: d < (was ? FINE_KEEP : FINE_RADIUS) });
    }
    if (next.length === held.current.size && next.every((n) => held.current.get(n.tile.key) === n.fine)) return;
    held.current = new Map(next.map((n) => [n.tile.key, n.fine]));
    setActive(next);
  });

  return (
    <group>
      {active.map(({ tile, fine }) => (
        <SnowTile key={tile.key} world={world} area={tile} fine={fine} material={material} />
      ))}
    </group>
  );
}

import { truckBody } from "./vehicleBody";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { refill, trailBands, type PlowTrack, isPlowed, CarMode, INTERP_DELAY_MS, PLOW, plowStarts, routeLengths } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import { dotTexture } from "./Effects";
import { hash, noise, smooth } from "./snowNoise";

const SNOW = new THREE.Color(0xffffff);

// One 16 m tile shared by the fleet. The white margin also supplies the windrow.
function bladeTexture() {
  const w = 192, h = 768;
  const pixels = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const v = j / h;
    for (let i = 0; i < w; i++) {
      const x = (i / (w - 1) - 0.5) * PLOW.blade;
      const grit = hash(i, j) - 0.5;
      const crust = noise(i / 7, v * 86, 86);
      const patch = noise(i / 22, v * 12, 12);
      const scrape = noise(i / 2, v * 5, 5);
      const edge = smooth((1.5 - Math.abs(x)) / 0.32);
      const rut = smooth((0.21 - Math.abs(Math.abs(x) - 0.86) + 0.09 * (crust - 0.5)) / 0.12);
      const slush = smooth((patch + crust * 0.38 + scrape * 0.26 - 0.6) * 2);
      const shade = 222 + grit * 17 - 53 * slush - rut * (30 + 24 * crust) - 21 * scrape;
      const p = (j * w + i) * 4;
      pixels[p] = 255 + edge * (shade - 255);
      pixels[p+1] = 255 + edge * (shade - 248);
      pixels[p+2] = 255 + edge * (shade - 241);
      pixels[p+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, w, h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
const RIDGE = new THREE.Color("#dce6f1");
const TRUCK = "#e3a51c";
/** The longest stretch one quad of cleared road covers, so the fade at the tail is gradual. */
const PIECE = 1.5;
const MAX_QUADS = Math.ceil(PLOW.trail / PIECE) + 120;
const SPRAY = 240;

// Soft, uneven billows. Bake overlapping lobes once, then share the
// particle positions with the denser spray instead of simulating twice.
function powderTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  for (let i=0; i<25; i++) {
    const a = i*2.4;
    const r = 22*Math.sqrt(i/25);
    const x = 48+r*Math.cos(a), y = 48+r*Math.sin(a);
    const g = ctx.createRadialGradient(x,y,0,x,y,25-i%9);
    g.addColorStop(0,"rgba(255,255,255,0.56)");
    g.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0,0,96,96);
  }
  return new THREE.CanvasTexture(canvas);
}


interface RouteInfo {
  route: { x: number; z: number }[];
  at: number[];
  total: number;
  starts: number[];
}

/**
 * The lane a plow has cleared: compacted snow from the truck back along its route, fading into the
 * snow again at the far end. Rebuilt from how far the plow has driven, so every client agrees.
 */
function writeTrail(geometry: THREE.BufferGeometry, info: RouteInfo, start: number, track: PlowTrack): void {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  const col = geometry.getAttribute("color") as THREE.BufferAttribute;
  const { route, at, total } = info;
  const {odo} = track;
  const {dry,length} = trailBands(track);
  const head = (at[start]! + odo) % total;
  // The stretch of route the head is on.
  let seg = 0;
  for (let lo = 0, hi = at.length - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (at[mid]! <= head) (seg = mid), (lo = mid + 1);
    else hi = mid - 1;
  }
  const half = PLOW.blade / 2;
  let quads = 0;
  let behind = 0; // meters back from the truck
  let from = head - at[seg]!; // meters along this stretch, counting down
  // Fixed positions along each street keep the windrow still as the truck advances.
  const row = (i: number, x: number, z: number, dx: number, dz: number, d: number) => {
    const clear = 1 - refill(d, dry, length);
    const lump = noise(x / 2, z / 2);
    const width = 0.32 + 0.48 * lump;
    const crest = (0.08 + 0.21 * lump + 0.07 * noise(x, z)) * clear;
    const point = (k: number, across: number, height: number, c: THREE.Color, light: number) => {
      pos.setXYZ(i+k, x-dz*across, 0.021+height, z+dx*across);
      // Anchor the scrape marks to the road as the truck moves.
      uv.setXY(i+k, k === 0 ? 0 : 1, (x*dx + z*dz) / 16);
      col.setXYZW(i+k, c.r*light, c.g*light, c.b*light, clear * (k < 2 ? 0.8 : 1));
    };
    point(0, -half, 0, SNOW, 1);
    point(1, half-0.12, 0, SNOW, 1);
    point(2, half, 0, RIDGE, 0.54);
    point(3, half+width*0.4, crest, RIDGE, 1);
    point(4, half+width, 0, RIDGE, 0.82);
  };
  while (behind < length && quads < MAX_QUADS) {
    const a = route[seg]!;
    const b = route[(seg + 1) % route.length]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len > 1e-6 && from > 0) {
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const step = Math.min(from % PIECE || PIECE, from, length - behind);
      // Run on a little past each corner, so the turns have no notches.
      const t1 = from + (from === len || behind === 0 ? half * 0.6 : 0);
      const t0 = from - step - (from - step <= 1e-6 ? half * 0.6 : 0);
      const i = quads * 10;
      row(i, a.x+dx*t0, a.z+dz*t0, dx, dz, behind+step);
      row(i+5, a.x+dx*t1, a.z+dz*t1, dx, dz, behind);
      quads++;
      behind += step;
      from -= step;
    }
    if (from <= 1e-6) {
      seg = (seg + route.length - 1) % route.length;
      const p = route[seg]!;
      const q = route[(seg + 1) % route.length]!;
      from = Math.hypot(q.x - p.x, q.z - p.z);
    }
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  col.needsUpdate = true;
  geometry.setDrawRange(0, quads * 24);
}

function makeTrailGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 30), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 20), 2).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 40), 4).setUsage(THREE.DynamicDrawUsage));
  const normal = new Float32Array(MAX_QUADS * 30);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  const index: number[] = [];
  for (let q = 0; q < MAX_QUADS; q++) {
    for (let k = 0; k < 4; k++) {
      const i = q * 10 + k;
      index.push(i, i+1, i+5, i+5, i+1, i+6);
    }
  }
  g.setIndex(index);
  g.setDrawRange(0, 0);
  return g;
}

/** The truck: cab, dump bed full of salt, an angled blade and an amber beacon. Its front points down local -Z. */
function Truck({ beacon, brake }: { beacon: React.RefObject<THREE.MeshStandardMaterial | null>; brake: React.RefObject<THREE.MeshStandardMaterial | null> }) {
  const w = PLOW.halfWidth * 2;
  const geometry = useMemo(() => truckBody("plow", PLOW.halfWidth, PLOW.halfLength, TRUCK, PLOW.blade), []);
  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.62} metalness={0.12} />
      </mesh>
      <mesh position={[0, 3.03, -1.3]}>
        <boxGeometry args={[0.7, 0.18, 0.22]} />
        <meshStandardMaterial ref={beacon} color="#8a5a08" emissive="#ffab1a" emissiveIntensity={2} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * 0.85, 1.55, -2.94]}>
          <boxGeometry args={[0.34, 0.2, 0.04]} />
          <meshStandardMaterial color="#fff6cf" emissive="#ffe9a0" emissiveIntensity={1.8} />
        </mesh>
      ))}
      <mesh position={[0, 1.2, 3.31]}>
        <boxGeometry args={[w - 0.4, 0.16, 0.04]} />
        <meshStandardMaterial ref={brake} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.2} />
      </mesh>
    </>
  );
}

/** One plow: the truck, the lane it has cleared, and the snow coming off the blade. */
function Plow({ game, index, info, bladeMap }: { bladeMap: THREE.Texture; game: Game; index: number; info: RouteInfo }) {
  const root = useRef<THREE.Group>(null!);
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  const brake = useRef<THREE.MeshStandardMaterial>(null);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const trail = useMemo(makeTrailGeometry, []);
  const lastTrail = useRef<PlowTrack>({ odo: -1 });
  const spray = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const position = new Float32Array(SPRAY * 3);
    for (let i = 1; i < position.length; i += 3) position[i] = -100;
    g.setAttribute("position", new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    const mist = new THREE.BufferGeometry();
    mist.setAttribute("position",g.getAttribute("position"));
    mist.setIndex(Array.from({length:SPRAY/3},(_,i)=>i*3+1));
    return { mist, geometry: g, velocity: new Float32Array(SPRAY * 3), life: new Float32Array(SPRAY), next: 0, owed: 0 };
  }, []);
  const dot = useMemo(dotTexture, []);
  const powderMap = useMemo(powderTexture, []);

  useFrame((_, delta) => {
    const plow = game.plows[index];
    const ok = !!plow && plow.buffer.sample(performance.now() - INTERP_DELAY_MS, pose.current);
    root.current.visible = ok;
    if (!plow || !ok) {
      lastTrail.current.odo = -1;
      trail.setDrawRange(0, 0);
      return;
    }
    const { x, z, yaw } = pose.current;
    root.current.position.set(x, 0, z);
    root.current.rotation.y = yaw;
    const now = performance.now() / 1000;
    if (beacon.current) beacon.current.emissiveIntensity = (now * 1.6 + index * 0.37) % 1 < 0.5 ? 3.2 : 0.15;
    if (brake.current) brake.current.emissiveIntensity = plow.mode === CarMode.Driving ? 0.2 : 2.5;
    const last = lastTrail.current;
    if (last.odo !== plow.odo || last.dryUntil !== plow.dryUntil || last.coveredUntil !== plow.coveredUntil) {
      writeTrail(trail, info, info.starts[index]!, plow);
      last.odo = plow.odo;
      last.dryUntil = plow.dryUntil;
      last.coveredUntil = plow.coveredUntil;
    }

    // Snow off the kerb end of the blade: thrown ahead and to the right, then it falls.
    const dt = Math.min(delta, 0.05);
    const pos = spray.geometry.getAttribute("position") as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Local axes in the world: forward is (-sin, -cos), right is (cos, -sin).
    const power = Math.min(1, plow.speed / PLOW.cruiseSpeed);
    const nearby = Math.hypot(game.selfPos.x-x,game.selfPos.z-z) < 65;
    const loaded = nearby && power > 0 && !isPlowed(game.world,game.plows,x-sin*4,z-cos*4);
    spray.owed += nearby ? power * (loaded ? 210 : 24) * dt : 0;
    while (spray.owed >= 1) {
      spray.owed -= 1;
      const i = spray.next;
      spray.next = (spray.next + 1) % SPRAY;
      const powder = i % 3 !== 0;
      const along = powder ? 1.45 + Math.random()*0.36 : Math.random()*1.8 - 0.35; // meters right of the centre, along the blade
      const ahead = 3.5 - along * 0.36;
      p[i * 3] = x + cos * along - sin * ahead;
      p[i * 3 + 1] = 0.14 + Math.random() * 0.46;
      p[i * 3 + 2] = z - sin * along - cos * ahead;
      const out = (powder ? 1.8 + Math.random()*2 : 3.3 + Math.random()*2.4) * power;
      const fwd = (1 + Math.random() * 1.6) * power + plow.speed * 0.5;
      spray.velocity[i * 3] = cos * out - sin * fwd + (Math.random() - 0.5) * 0.8;
      spray.velocity[i * 3 + 1] = power * (powder ? 1.3 + Math.random()*3.1 : 0.5 + Math.random()*1.8);
      spray.velocity[i * 3 + 2] = -sin * out - cos * fwd + (Math.random() - 0.5) * 0.8;
      spray.life[i] = 0.7 + Math.random() * 0.5;
    }
    for (let i = 0; i < SPRAY; i++) {
      if (spray.life[i]! <= 0) continue;
      spray.life[i]! -= dt;
      if (i % 3) {
        const drag = Math.exp(-1.6 * dt);
        spray.velocity[i*3]! *= drag;
        spray.velocity[i*3+2]! *= drag;
      }
      spray.velocity[i * 3 + 1]! -= (i%3 ? 7 : 10) * dt;
      p[i * 3]! += spray.velocity[i * 3]! * dt;
      p[i * 3 + 1]! += spray.velocity[i * 3 + 1]! * dt;
      p[i * 3 + 2]! += spray.velocity[i * 3 + 2]! * dt;
      if (spray.life[i]! <= 0 || p[i * 3 + 1]! < 0.05) {
        spray.life[i] = 0;
        p[i * 3 + 1] = -100;
      }
    }
    pos.needsUpdate = true;
  });

  return (
    <>
      <mesh geometry={trail} frustumCulled={false} receiveShadow>
        <meshStandardMaterial map={bladeMap} vertexColors transparent roughness={0.95} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <group ref={root} visible={false}>
        <Truck beacon={beacon} brake={brake} />
      </group>
      <points geometry={spray.geometry} frustumCulled={false}>
        <pointsMaterial map={dot} color="#ffffff" size={0.11} sizeAttenuation transparent opacity={0.65} depthWrite={false} />
      </points>
      <points geometry={spray.mist} frustumCulled={false}>
        <pointsMaterial map={powderMap} color="#e1ebf5" size={1.38} transparent opacity={0.26} depthWrite={false}/>
      </points>
    </>
  );
}

/** The town's snow plows. Worlds without a plow route have none. */
export function Plows({ game }: { game: Game }) {
  const bladeMap = useMemo(bladeTexture, []);
  const world = game.world;
  const info = useMemo<RouteInfo | null>(() => {
    const route = world.plowRoute;
    if (!route || route.length < 2) return null;
    return { route, ...routeLengths(route), starts: plowStarts(world) };
  }, [world]);
  if (!info) return null;
  return (
    <>
      {info.starts.map((_, i) => (
        <Plow bladeMap={bladeMap} key={i} game={game} index={i} info={info} />
      ))}
    </>
  );
}

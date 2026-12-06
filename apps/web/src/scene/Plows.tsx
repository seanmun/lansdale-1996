import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarMode, INTERP_DELAY_MS, PLOW, plowStarts, routeLengths } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import { dotTexture } from "./Effects";
import { ROAD_SNOW } from "./World";

const ASPHALT = new THREE.Color("#50555c");
const SNOWED = new THREE.Color(ROAD_SNOW);
const TRUCK = "#e3a51c";
const TRUCK_DARK = "#b9851a";
const STEEL = "#2b2e33";
const BLADE = "#f2c626";

/** The longest stretch one quad of cleared road covers, so the fade at the tail is gradual. */
const PIECE = 18;
/** The last of the trail fades back to snow over this many meters. */
const FADE = 160;
const MAX_QUADS = Math.ceil(PLOW.trail / PIECE) + 120;
const SPRAY = 150;
const tint = new THREE.Color();

interface RouteInfo {
  route: { x: number; z: number }[];
  at: number[];
  total: number;
  starts: number[];
}

/**
 * The lane a plow has cleared: dark road from the truck back along its route, fading into the
 * snow again at the far end. Rebuilt from how far the plow has driven, so every client agrees.
 */
function writeTrail(geometry: THREE.BufferGeometry, info: RouteInfo, start: number, odo: number): void {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const col = geometry.getAttribute("color") as THREE.BufferAttribute;
  const { route, at, total } = info;
  const length = Math.min(PLOW.trail, odo);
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
  const shade = (d: number) => tint.copy(ASPHALT).lerp(SNOWED, 1 - Math.min(1, Math.max(0, (PLOW.trail - d) / FADE)));
  while (behind < length && quads < MAX_QUADS) {
    const a = route[seg]!;
    const b = route[(seg + 1) % route.length]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len > 1e-6 && from > 0) {
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      const step = Math.min(from, PIECE, length - behind);
      // Run on a little past each corner, so the turns have no notches.
      const t1 = from + (from === len || behind === 0 ? half * 0.6 : 0);
      const t0 = from - step - (from - step <= 1e-6 ? half * 0.6 : 0);
      const i = quads * 4;
      for (const [k, t, side] of [[0, t0, -1], [1, t0, 1], [2, t1, -1], [3, t1, 1]] as const) {
        pos.setXYZ(i + k, a.x + dx * t - dz * half * side, 0.021, a.z + dz * t + dx * half * side);
        const c = shade(behind + (k < 2 ? step : 0));
        col.setXYZ(i + k, c.r, c.g, c.b);
      }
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
  col.needsUpdate = true;
  geometry.setDrawRange(0, quads * 6);
}

function makeTrailGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 12), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 12), 3).setUsage(THREE.DynamicDrawUsage));
  const normal = new Float32Array(MAX_QUADS * 12);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  const index: number[] = [];
  for (let q = 0; q < MAX_QUADS; q++) index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3);
  g.setIndex(index);
  g.setDrawRange(0, 0);
  return g;
}

/** The truck: cab, dump bed full of salt, an angled blade and an amber beacon. Its front points down local -Z. */
function Truck({ beacon, brake }: { beacon: React.RefObject<THREE.MeshStandardMaterial | null>; brake: React.RefObject<THREE.MeshStandardMaterial | null> }) {
  const w = PLOW.halfWidth * 2;
  return (
    <>
      <mesh position={[0, 0.78, 0.2]} castShadow>
        <boxGeometry args={[w - 0.5, 0.36, 6.3]} />
        <meshStandardMaterial color={STEEL} roughness={0.8} />
      </mesh>
      {/* Hood and cab. */}
      <mesh position={[0, 1.42, -2.45]} castShadow>
        <boxGeometry args={[w - 0.3, 0.95, 0.95]} />
        <meshStandardMaterial color={TRUCK} roughness={0.55} />
      </mesh>
      <mesh position={[0, 1.9, -1.3]} castShadow>
        <boxGeometry args={[w - 0.1, 1.9, 1.4]} />
        <meshStandardMaterial color={TRUCK} roughness={0.55} />
      </mesh>
      <mesh position={[0, 2.3, -2.02]}>
        <boxGeometry args={[w - 0.4, 0.75, 0.05]} />
        <meshStandardMaterial color="#27323f" roughness={0.3} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (PLOW.halfWidth - 0.04), 2.3, -1.3]}>
          <boxGeometry args={[0.05, 0.7, 0.95]} />
          <meshStandardMaterial color="#27323f" roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 2.89, -1.3]}>
        <boxGeometry args={[w - 0.06, 0.1, 1.44]} />
        <meshStandardMaterial color="#f4f8fc" roughness={1} />
      </mesh>
      <mesh position={[0, 3.03, -1.3]}>
        <boxGeometry args={[0.7, 0.18, 0.22]} />
        <meshStandardMaterial ref={beacon} color="#8a5a08" emissive="#ffab1a" emissiveIntensity={2} />
      </mesh>
      {/* Dump bed, loaded with salt. */}
      <mesh position={[0, 1.75, 1.45]} castShadow>
        <boxGeometry args={[w, 1.5, 3.7]} />
        <meshStandardMaterial color={TRUCK_DARK} roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.56, 1.45]}>
        <boxGeometry args={[w - 0.3, 0.22, 3.4]} />
        <meshStandardMaterial color="#e9edf1" roughness={1} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-2.3, 1.1, 2.3].map((z) => (
          <mesh key={`${sx}${z}`} position={[sx * (PLOW.halfWidth - 0.2), 0.5, z]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.5, 0.5, 0.38, 14]} />
            <meshStandardMaterial color="#17181c" roughness={0.9} />
          </mesh>
        )),
      )}
      {/* The blade, angled to throw the snow to the kerb. */}
      <mesh position={[0, 0.6, -3.05]}>
        <boxGeometry args={[0.9, 0.3, 0.7]} />
        <meshStandardMaterial color={STEEL} roughness={0.8} />
      </mesh>
      <mesh position={[0.05, 0.58, -3.5]} rotation-y={-0.36} castShadow>
        <boxGeometry args={[PLOW.blade + 0.5, 1.05, 0.16]} />
        <meshStandardMaterial color={BLADE} roughness={0.5} metalness={0.2} />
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
function Plow({ game, index, info }: { game: Game; index: number; info: RouteInfo }) {
  const root = useRef<THREE.Group>(null!);
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  const brake = useRef<THREE.MeshStandardMaterial>(null);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const trail = useMemo(makeTrailGeometry, []);
  const spray = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const position = new Float32Array(SPRAY * 3);
    for (let i = 1; i < position.length; i += 3) position[i] = -100;
    g.setAttribute("position", new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
    return { geometry: g, velocity: new Float32Array(SPRAY * 3), life: new Float32Array(SPRAY), next: 0, owed: 0 };
  }, []);
  const dot = useMemo(dotTexture, []);

  useFrame((_, delta) => {
    const plow = game.plows[index];
    const ok = !!plow && plow.buffer.sample(performance.now() - INTERP_DELAY_MS, pose.current);
    root.current.visible = ok;
    if (!plow || !ok) {
      trail.setDrawRange(0, 0);
      return;
    }
    const { x, z, yaw } = pose.current;
    root.current.position.set(x, 0, z);
    root.current.rotation.y = yaw;
    const now = performance.now() / 1000;
    if (beacon.current) beacon.current.emissiveIntensity = (now * 1.6 + index * 0.37) % 1 < 0.5 ? 3.2 : 0.15;
    if (brake.current) brake.current.emissiveIntensity = plow.mode === CarMode.Driving ? 0.2 : 2.5;
    writeTrail(trail, info, info.starts[index]!, plow.odo);

    // Snow off the kerb end of the blade: thrown ahead and to the right, then it falls.
    const dt = Math.min(delta, 0.05);
    const pos = spray.geometry.getAttribute("position") as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Local axes in the world: forward is (-sin, -cos), right is (cos, -sin).
    const power = Math.min(1, plow.speed / PLOW.cruiseSpeed);
    spray.owed += power * 110 * dt;
    while (spray.owed >= 1) {
      spray.owed -= 1;
      const i = spray.next;
      spray.next = (spray.next + 1) % SPRAY;
      const along = 0.4 + Math.random() * 1.5; // meters right of the centre, along the blade
      const ahead = 3.5 - along * 0.36;
      p[i * 3] = x + cos * along - sin * ahead;
      p[i * 3 + 1] = 0.25 + Math.random() * 0.7;
      p[i * 3 + 2] = z - sin * along - cos * ahead;
      const out = (2.2 + Math.random() * 2.6) * power;
      const fwd = (1 + Math.random() * 1.6) * power + plow.speed * 0.5;
      spray.velocity[i * 3] = cos * out - sin * fwd + (Math.random() - 0.5) * 0.8;
      spray.velocity[i * 3 + 1] = 1.6 + Math.random() * 2.4;
      spray.velocity[i * 3 + 2] = -sin * out - cos * fwd + (Math.random() - 0.5) * 0.8;
      spray.life[i] = 0.7 + Math.random() * 0.5;
    }
    for (let i = 0; i < SPRAY; i++) {
      if (spray.life[i]! <= 0) continue;
      spray.life[i]! -= dt;
      spray.velocity[i * 3 + 1]! -= 9 * dt;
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
        <meshStandardMaterial vertexColors roughness={0.95} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <group ref={root} visible={false}>
        <Truck beacon={beacon} brake={brake} />
      </group>
      <points geometry={spray.geometry} frustumCulled={false}>
        <pointsMaterial map={dot} color="#ffffff" size={0.55} sizeAttenuation transparent opacity={0.9} depthWrite={false} />
      </points>
    </>
  );
}

/** The town's snow plows. Worlds without a plow route have none. */
export function Plows({ game }: { game: Game }) {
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
        <Plow key={i} game={game} index={i} info={info} />
      ))}
    </>
  );
}

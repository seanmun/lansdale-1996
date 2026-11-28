import { useMemo } from "react";
import * as THREE from "three";
import type { Rect, WorldBox, WorldManifest } from "@lansdale/shared";
import { isLamp } from "./Lamps";

const SNOW_COLOR = "#f7fafd";

function Flat({ rect, y, color }: { rect: Rect; y: number; color: string }) {
  const w = rect.maxX - rect.minX;
  const d = rect.maxZ - rect.minZ;
  return (
    <mesh position={[(rect.minX + rect.maxX) / 2, y, (rect.minZ + rect.maxZ) / 2]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  );
}

/** Four-sided roof, pre-rotated so it can be stretched over a rectangular house. */
function useRoofGeometry() {
  return useMemo(() => {
    const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    g.rotateY(Math.PI / 4);
    return g;
  }, []);
}

function House({ box }: { box: WorldBox }) {
  const roof = useRoofGeometry();
  // The front door faces the street (z = 0).
  const front = box.z > 0 ? -1 : 1;
  const faceZ = front * (box.hz + 0.03);
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh position={[0, box.hy, 0]} castShadow receiveShadow>
        <boxGeometry args={[box.hx * 2, box.hy * 2, box.hz * 2]} />
        <meshStandardMaterial color={box.color ?? "#a9744f"} roughness={0.9} />
      </mesh>
      <mesh geometry={roof} position={[0, box.hy * 2 + 1.1, 0]} scale={[box.hx * 2 + 1, 2.2, box.hz * 2 + 1]} castShadow>
        <meshStandardMaterial color={SNOW_COLOR} roughness={1} />
      </mesh>
      <mesh position={[box.hx * 0.55, box.hy * 2 + 1.6, 0]} castShadow>
        <boxGeometry args={[0.8, 2, 0.8]} />
        <meshStandardMaterial color="#7a4a3a" />
      </mesh>
      <mesh position={[0, 1.05, faceZ]}>
        <boxGeometry args={[1.1, 2.1, 0.08]} />
        <meshStandardMaterial color="#3d2b22" />
      </mesh>
      {[-0.6, 0.6].map((side) => (
        <mesh key={side} position={[side * box.hx, 1.9, faceZ]}>
          <boxGeometry args={[1.5, 1.3, 0.08]} />
          <meshStandardMaterial color="#ffe9a8" emissive="#ffcf66" emissiveIntensity={0.6} />
        </mesh>
      ))}
      {[-0.6, 0.6].map((side) => (
        <mesh key={side} position={[side * box.hx, 4.4, faceZ]}>
          <boxGeometry args={[1.3, 1.2, 0.08]} />
          <meshStandardMaterial color="#9fb6c9" />
        </mesh>
      ))}
    </group>
  );
}

function Fence({ box }: { box: WorldBox }) {
  return (
    <group position={[box.x, box.y, box.z]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[box.hx * 2, box.hy * 2, box.hz * 2]} />
        <meshStandardMaterial color={box.color ?? "#8a6a4a"} roughness={0.9} />
      </mesh>
      <mesh position={[0, box.hy + 0.04, 0]}>
        <boxGeometry args={[box.hx * 2 + 0.06, 0.08, box.hz * 2 + 0.06]} />
        <meshStandardMaterial color={SNOW_COLOR} />
      </mesh>
    </group>
  );
}

/** Leafless winter tree: trunk, a few limbs and snow caught in the crown. */
function BareTree({ box }: { box: WorldBox }) {
  const top = box.hy * 2;
  const limbs: [number, number, number][] = [
    [0.9, 0.5, 0.7],
    [-0.8, 0.9, -0.5],
    [0.3, 1.3, -0.9],
    [-0.5, 0.2, 0.9],
  ];
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh position={[0, box.hy, 0]} castShadow>
        <boxGeometry args={[box.hx * 2, top, box.hz * 2]} />
        <meshStandardMaterial color="#4f4138" roughness={1} />
      </mesh>
      {limbs.map(([x, y, z], i) => (
        <group key={i} position={[x * 0.5, top + y * 0.5, z * 0.5]}>
          <mesh rotation={[z * 0.6, 0, -x * 0.6]} castShadow>
            <cylinderGeometry args={[0.07, 0.13, 2.4, 6]} />
            <meshStandardMaterial color="#4f4138" roughness={1} />
          </mesh>
          <mesh position={[x * 0.8, 1.1, z * 0.8]} scale={[1, 0.45, 1]} castShadow>
            <sphereGeometry args={[0.95, 10, 8]} />
            <meshStandardMaterial color={SNOW_COLOR} roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function makeSignTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 96px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 132, 470);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lettering on the two faces of a box that look along Z. */
function Label({ box }: { box: WorldBox }) {
  const texture = useMemo(() => makeSignTexture(box.label ?? ""), [box.label]);
  return (
    <>
      {[1, -1].map((side) => (
        <mesh key={side} position={[0, 0, side * (box.hz + 0.01)]} rotation-y={side === 1 ? 0 : Math.PI}>
          <planeGeometry args={[box.hx * 2, box.hy * 2]} />
          <meshBasicMaterial map={texture} transparent />
        </mesh>
      ))}
    </>
  );
}

/** Flat-roofed building with snow on top. */
function Building({ box }: { box: WorldBox }) {
  return (
    <group position={[box.x, box.y, box.z]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[box.hx * 2, box.hy * 2, box.hz * 2]} />
        <meshStandardMaterial color={box.color ?? "#7b3f33"} roughness={0.95} />
      </mesh>
      <mesh position={[0, box.hy + 0.12, 0]}>
        <boxGeometry args={[box.hx * 2 - 0.5, 0.24, box.hz * 2 - 0.5]} />
        <meshStandardMaterial color={SNOW_COLOR} roughness={1} />
      </mesh>
    </group>
  );
}

function Tree({ box }: { box: WorldBox }) {
  const top = box.hy * 2;
  if (box.variant === "bare") return <BareTree box={box} />;
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh position={[0, box.hy, 0]} castShadow>
        <boxGeometry args={[box.hx * 2, top, box.hz * 2]} />
        <meshStandardMaterial color="#5b4636" roughness={1} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <group key={i} position={[0, top - 1.4 + i * 1.25, 0]}>
          <mesh castShadow>
            <coneGeometry args={[1.9 - i * 0.45, 1.9, 9]} />
            <meshStandardMaterial color="#2f5d3a" roughness={1} />
          </mesh>
          <mesh position={[0, 0.5, 0]} scale={[0.72, 0.5, 0.72]}>
            <coneGeometry args={[1.9 - i * 0.45, 1.9, 9]} />
            <meshStandardMaterial color={SNOW_COLOR} roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Deterministic 0..1 values from a box id, so every client draws the same heap. */
function seeded(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A heap of plowed snow: a broad mound with chunky lumps, a little grey from the road. */
function SnowPile({ box }: { box: WorldBox }) {
  const top = box.hy * 2;
  const lumps = useMemo(() => {
    const rnd = seeded(box.id);
    return Array.from({ length: 11 }, () => {
      // Scatter chunks over the mound's surface so they break up its outline.
      const u = (rnd() - 0.5) * 1.7;
      const v = (rnd() - 0.5) * 1.7;
      const inside = Math.max(0, 1 - (u * u + v * v) / 1.2);
      return {
        x: u * box.hx,
        z: v * box.hz,
        y: top * Math.sqrt(inside) * 0.92,
        r: (0.28 + rnd() * 0.34) * Math.min(box.hx, box.hz),
        squash: 0.6 + rnd() * 0.5,
        turn: rnd() * 6.28,
        dirty: rnd() < 0.3,
      };
    });
  }, [box, top]);
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh scale={[box.hx * 1.25, top, box.hz * 1.25]} castShadow receiveShadow>
        <sphereGeometry args={[1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#f7fafd" roughness={1} />
      </mesh>
      {lumps.map((l, i) => (
        <mesh key={i} position={[l.x, l.y, l.z]} rotation={[l.turn, l.turn * 1.7, 0]} scale={[l.r, l.r * l.squash, l.r]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={l.dirty ? "#dfe4ea" : "#f7fafd"} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** Street hockey goal: red pipe frame with a white net. */
function HockeyNet({ box }: { box: WorldBox }) {
  const w = box.hx * 2;
  const h = box.hy * 2;
  const d = box.hz * 2;
  // The mouth faces +Z for "hockey-net-s", -Z for "hockey-net-n".
  const face = box.variant === "hockey-net-n" ? -1 : 1;
  const pipe = <meshStandardMaterial color="#c8322b" roughness={0.5} />;
  const mesh = <meshStandardMaterial color="#f4f6f8" transparent opacity={0.55} side={THREE.DoubleSide} roughness={1} />;
  return (
    <group position={[box.x, 0, box.z]} scale={[1, 1, face]}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (w / 2), h / 2, d / 2]} castShadow>
          <cylinderGeometry args={[0.035, 0.035, h, 8]} />
          {pipe}
        </mesh>
      ))}
      <mesh position={[0, h, d / 2]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.035, 0.035, w, 8]} />
        {pipe}
      </mesh>
      <mesh position={[0, 0.035, -d / 2]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.035, 0.035, w, 8]} />
        {pipe}
      </mesh>
      {/* Net: a sloped back and two sides. */}
      <mesh position={[0, h / 2, 0]} rotation-x={Math.atan2(d, h)}>
        <planeGeometry args={[w, Math.hypot(h, d)]} />
        {mesh}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (w / 2), h / 2, 0]} rotation-y={Math.PI / 2} scale={[1, 1, 1]}>
          <planeGeometry args={[d, h]} />
          {mesh}
        </mesh>
      ))}
    </group>
  );
}

function Prop({ box }: { box: WorldBox }) {
  return (
    <mesh position={[box.x, box.y, box.z]} castShadow receiveShadow>
      <boxGeometry args={[box.hx * 2, box.hy * 2, box.hz * 2]} />
      <meshStandardMaterial color={box.color ?? "#888888"} roughness={0.95} />
      {box.label && <Label box={box} />}
    </mesh>
  );
}

/** Centre-line dashes along a road's long axis, left out where another road crosses. */
function LaneDashes({ road, others }: { road: Rect; others: Rect[] }) {
  const alongX = road.maxX - road.minX >= road.maxZ - road.minZ;
  const from = alongX ? road.minX : road.minZ;
  const to = alongX ? road.maxX : road.maxZ;
  const mid = alongX ? (road.minZ + road.maxZ) / 2 : (road.minX + road.maxX) / 2;
  const dashes: [number, number][] = [];
  for (let d = from + 5; d < to - 3; d += 7) {
    const x = alongX ? d : mid;
    const z = alongX ? mid : d;
    const crossing = others.some((o) => x > o.minX - 2 && x < o.maxX + 2 && z > o.minZ - 2 && z < o.maxZ + 2);
    if (!crossing) dashes.push([x, z]);
  }
  return (
    <>
      {dashes.map(([x, z]) => (
        <mesh key={`${x},${z}`} position={[x, 0.04, z]} rotation={[-Math.PI / 2, 0, alongX ? 0 : Math.PI / 2]}>
          <planeGeometry args={[3, 0.18]} />
          <meshStandardMaterial color="#d8c46a" />
        </mesh>
      ))}
    </>
  );
}

function GroundLine({ line }: { line: [number, number, number, number] }) {
  const [x1, z1, x2, z2] = line;
  const length = Math.hypot(x2 - x1, z2 - z1);
  return (
    <mesh position={[(x1 + x2) / 2, 0.045, (z1 + z2) / 2]} rotation={[-Math.PI / 2, 0, Math.atan2(-(z2 - z1), x2 - x1)]}>
      <planeGeometry args={[length, 0.12]} />
      <meshStandardMaterial color="#e8e8e2" />
    </mesh>
  );
}

/** Static scenery, drawn entirely from the world manifest with placeholder geometry. */
export function World({ world }: { world: WorldManifest }) {
  const b = world.bounds;
  const pad = 80;
  return (
    <group>
      <Flat rect={{ minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minZ - pad, maxZ: b.maxZ + pad }} y={0} color={SNOW_COLOR} />
      {world.roads.map((r, i) => (
        <Flat key={i} rect={r} y={0.015 + i * 0.001} color="#565b62" />
      ))}
      {world.roads.map((r, i) => (
        <LaneDashes key={i} road={r} others={world.roads.filter((o) => o !== r)} />
      ))}
      {world.sidewalks.map((r, i) => (
        <Flat key={i} rect={r} y={0.025} color="#b4bac1" />
      ))}
      {(world.paved ?? []).map((r, i) => (
        <Flat key={i} rect={r} y={0.03 + i * 0.001} color={r.color ?? "#4b4f55"} />
      ))}
      {(world.lines ?? []).map((line, i) => (
        <GroundLine key={i} line={line} />
      ))}
      {(world.decor ?? []).map((box) => (
        <Prop key={box.id} box={box} />
      ))}
      {world.boxes.map((box) => {
        if (box.kind === "house") return <House key={box.id} box={box} />;
        if (box.kind === "building") return <Building key={box.id} box={box} />;
        if (box.kind === "fence") return <Fence key={box.id} box={box} />;
        if (box.kind === "tree") return <Tree key={box.id} box={box} />;
        if (box.variant === "snowpile") return <SnowPile key={box.id} box={box} />;
        if (box.variant?.startsWith("hockey-net")) return <HockeyNet key={box.id} box={box} />;
        if (isLamp(box)) return null; // drawn by <Lamps>
        return <Prop key={box.id} box={box} />;
      })}
    </group>
  );
}

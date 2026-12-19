import { useMemo } from "react";
import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";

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
export function SnowPile({ box }: { box: WorldBox }) {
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
export function HockeyNet({ box }: { box: WorldBox }) {
  // The mouth faces +Z for "hockey-net-s", -Z for "hockey-net-n", +X for "hockey-net-e" and -X for "hockey-net-w".
  const sideways = box.variant === "hockey-net-e" || box.variant === "hockey-net-w";
  const w = (sideways ? box.hz : box.hx) * 2;
  const h = box.hy * 2;
  const d = (sideways ? box.hx : box.hz) * 2;
  const face = box.variant === "hockey-net-n" || box.variant === "hockey-net-w" ? -1 : 1;
  const pipe = <meshStandardMaterial color="#c8322b" roughness={0.5} />;
  const mesh = <meshStandardMaterial color="#f4f6f8" transparent opacity={0.55} side={THREE.DoubleSide} roughness={1} />;
  return (
    <group position={[box.x, 0, box.z]} rotation-y={sideways ? Math.PI / 2 : 0} scale={[1, 1, face]}>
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

export function Prop({ box }: { box: WorldBox }) {
  return (
    <mesh position={[box.x, box.y, box.z]} castShadow receiveShadow>
      <boxGeometry args={[box.hx * 2, box.hy * 2, box.hz * 2]} />
      <meshStandardMaterial color={box.color ?? "#888888"} roughness={0.95} />
      {box.label && <Label box={box} />}
    </mesh>
  );
}

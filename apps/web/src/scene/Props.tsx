import { grainRoughness, pileGeometry } from "./snowPile";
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

export function SnowPile({ box }: { box: WorldBox }) {
  const geometry = useMemo(() => pileGeometry(box), [box]);
  return (
    <mesh position={[box.x, 0, box.z]} geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughnessMap={grainRoughness} roughness={1} />
    </mesh>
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

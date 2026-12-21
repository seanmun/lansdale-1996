import { vehicleBody } from "./vehicleBody";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAR, CarMode, INTERP_DELAY_MS } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";

/** Sedan. Its front points down local -Z, like the players. */
export function Car({ game }: { game: Game }) {
  const root = useRef<THREE.Group>(null!);
  const brake = useRef<THREE.MeshStandardMaterial>(null!);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const w = CAR.halfWidth * 2;
  const len = CAR.halfLength * 2;

  const body = useMemo(() => vehicleBody("sedan", w, len, CAR.halfHeight * 2, "#8c2f39"), [w, len]);

  useFrame(() => {
    const ok = game.carBuffer.sample(performance.now() - INTERP_DELAY_MS, pose.current);
    root.current.visible = ok;
    if (!ok) return;
    root.current.position.set(pose.current.x, 0, pose.current.z);
    root.current.rotation.y = pose.current.yaw;
    brake.current.emissiveIntensity = game.carMode === CarMode.Driving ? 0.2 : 2.5;
  });

  return (
    <group ref={root} visible={false}>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.52} metalness={0.12} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * 0.6, 0.62, -CAR.halfLength - 0.01]}>
          <boxGeometry args={[0.34, 0.18, 0.04]} />
          <meshStandardMaterial color="#fff6cf" emissive="#ffe9a0" emissiveIntensity={1.5} />
        </mesh>
      ))}
      <mesh position={[0, 0.66, CAR.halfLength + 0.01]}>
        <boxGeometry args={[w - 0.3, 0.14, 0.04]} />
        <meshStandardMaterial ref={brake} color="#7a1010" emissive="#ff2a1a" emissiveIntensity={0.2} />
      </mesh>
    </group>
  );
}

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAR, CarMode, INTERP_DELAY_MS } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";

/** Placeholder sedan. Its front points down local -Z, like the players. */
export function Car({ game }: { game: Game }) {
  const root = useRef<THREE.Group>(null!);
  const brake = useRef<THREE.MeshStandardMaterial>(null!);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const w = CAR.halfWidth * 2;
  const len = CAR.halfLength * 2;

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
      <mesh position={[0, 0.58, 0]} castShadow>
        <boxGeometry args={[w, 0.62, len]} />
        <meshStandardMaterial color="#8c2f39" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.12, 0.25]} castShadow>
        <boxGeometry args={[w - 0.2, 0.5, len * 0.5]} />
        <meshStandardMaterial color="#27323f" roughness={0.3} />
      </mesh>
      <mesh position={[0, 1.4, 0.25]}>
        <boxGeometry args={[w - 0.16, 0.08, len * 0.5 + 0.06]} />
        <meshStandardMaterial color="#f4f8fc" roughness={1} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (CAR.halfWidth - 0.05), 0.32, sz * (CAR.halfLength - 0.75)]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.32, 0.32, 0.24, 14]} />
            <meshStandardMaterial color="#17181c" roughness={0.9} />
          </mesh>
        )),
      )}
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

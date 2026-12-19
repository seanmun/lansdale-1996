import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { FightPhase, HOCKEY } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { useHud } from "../game/store";

const LINE = "#ff7a1a";
const BALL_DRAWN = HOCKEY.ballRadius * 1.35;

/** Street hockey, while a game is on: the ball and the face-off spot. */
export function Rink({ game }: { game: Game }) {
  const on = useHud((s) => s.hockey && s.fightPhase !== FightPhase.Idle);
  const rink = useHud((s) => s.rink);
  const ball = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const at = useRef({ x: 0, z: 0 });
  const spin = useRef(0);

  useFrame(() => {
    const mesh = ball.current;
    if (!mesh) return;
    const { x, z } = at.current;
    mesh.visible = game.ballPos(performance.now(), at.current);
    if (halo.current) {
      halo.current.visible = mesh.visible;
      halo.current.position.set(at.current.x, 0.04, at.current.z);
    }
    if (!mesh.visible) return;
    // Roll it by however far it moved.
    spin.current += Math.hypot(at.current.x - x, at.current.z - z) / HOCKEY.ballRadius;
    mesh.position.set(at.current.x, BALL_DRAWN, at.current.z);
    mesh.rotation.set(spin.current, 0, spin.current * 0.6);
  });

  const ground = game.world.hockey?.[rink];
  if (!on || !ground) return null;
  const paint = <meshBasicMaterial color={LINE} transparent opacity={0.75} />;
  return (
    <>
      <mesh position={[ground.centre.x, 0.03, ground.centre.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.3, 20]} />
        {paint}
      </mesh>
      {/* A ring on the ground under the ball, to find it by from the far end. */}
      <mesh ref={halo} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.3, 0.38, 24]} />
        <meshBasicMaterial color="#ffd23f" transparent opacity={0.8} />
      </mesh>
      <mesh ref={ball} castShadow>
        {/* Drawn a little bigger than it is, and bright, so it can be followed across the lot after dark. */}
        <icosahedronGeometry args={[BALL_DRAWN, 1]} />
        <meshStandardMaterial color="#ff6a13" emissive="#ff5a00" emissiveIntensity={0.9} roughness={0.6} flatShading />
      </mesh>
    </>
  );
}

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { PigMode } from "@lansdale/shared";
import type { Game } from "../game/Game";

const PINK = "#f1a9b6";
const DARK = "#d98a9a";
const WATER = "#182c3a";
const ICE = "#eef6fa";

/** Broken ice round the hole: where each slab lies, how it is turned and how far it is tipped. */
function slabs(): { x: number; z: number; turn: number; tip: number; size: number }[] {
  const out = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.3;
    const r = 1.25 + (i % 3) * 0.22;
    out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, turn: a + (i % 4) * 0.5, tip: 0.18 + (i % 3) * 0.14, size: 0.55 + (i % 4) * 0.16 });
  }
  return out;
}

/**
 * The ceramic pig by the pool fence, glazed pink. It sits where the room says it is: in its corner,
 * between the kids carrying it, in the air, or at the bottom of the pool with a hole in the ice above it.
 */
export function Pig({ game }: { game: Game }) {
  // Only the town has a pig.
  return game.world.pig ? <PigBody game={game} /> : null;
}

function PigBody({ game }: { game: Game }) {
  const root = useRef<THREE.Group>(null!);
  const hole = useRef<THREE.Group>(null!);
  const pos = useRef({ x: 0, y: 0, z: 0 });
  const tumble = useRef(0);
  const ice = useMemo(slabs, []);
  useFrame((_, dt) => {
    const pig = game.pig;
    const sunk = pig.mode === PigMode.Sunk;
    hole.current.visible = sunk;
    if (sunk) hole.current.position.set(pig.holeX, 0, pig.holeZ);
    const known = !sunk && game.pigPos(performance.now(), pos.current);
    root.current.visible = known;
    if (!known) return;
    // Thrown, it goes end over end; otherwise it stands square.
    tumble.current = pig.mode === PigMode.Flying ? tumble.current + dt * 7 : 0;
    root.current.position.set(pos.current.x, pos.current.y, pos.current.z);
    root.current.rotation.set(tumble.current, 0.6, 0);
  });
  const glaze = <meshStandardMaterial color={PINK} roughness={0.22} metalness={0.05} />;
  const shade = <meshStandardMaterial color={DARK} roughness={0.3} />;
  return (
    <>
      <group ref={root} visible={false}>
        <mesh position={[0, 0.5, 0]} scale={[0.36, 0.34, 0.54]} castShadow>
          <sphereGeometry args={[1, 18, 14]} />
          {glaze}
        </mesh>
        <mesh position={[0, 0.58, 0.52]} castShadow>
          <sphereGeometry args={[0.25, 16, 12]} />
          {glaze}
        </mesh>
        <mesh position={[0, 0.54, 0.77]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.1, 0.11, 0.12, 12]} />
          {shade}
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * 0.16, 0.82, 0.48]} rotation={[0.5, 0, s * -0.5]}>
              <coneGeometry args={[0.09, 0.2, 4]} />
              {shade}
            </mesh>
            <mesh position={[s * 0.1, 0.66, 0.74]}>
              <sphereGeometry args={[0.03, 8, 6]} />
              <meshStandardMaterial color="#1b1416" roughness={0.2} />
            </mesh>
            {[-0.3, 0.3].map((z) => (
              <mesh key={z} position={[s * 0.19, 0.13, z]}>
                <cylinderGeometry args={[0.085, 0.075, 0.26, 10]} />
                {glaze}
              </mesh>
            ))}
          </group>
        ))}
        <mesh position={[0, 0.62, -0.55]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.07, 0.022, 6, 12]} />
          {shade}
        </mesh>
      </group>
      <group ref={hole} visible={false}>
        <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0.3]}>
          <circleGeometry args={[1.35, 9]} />
          <meshStandardMaterial color={WATER} roughness={0.15} metalness={0.3} />
        </mesh>
        {ice.map((s, i) => (
          <mesh key={i} position={[s.x, 0.09, s.z]} rotation={[s.tip, s.turn, s.tip * 0.6]}>
            <boxGeometry args={[s.size, 0.07, s.size * 0.7]} />
            <meshStandardMaterial color={ICE} roughness={0.2} />
          </mesh>
        ))}
      </group>
    </>
  );
}

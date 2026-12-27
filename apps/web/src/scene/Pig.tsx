import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PigMode } from "@lansdale/shared";
import type { Game } from "../game/Game";

const PINK = "#e8b8b6";
const DARK = "#c68e8c";
const WATER = "#182c3a";
const ICE = "#eef6fa";

const BLACK = "#19161d";

// Paint directly on the curved glaze so the spots follow the rump and back.
function spottedGlaze() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = PINK;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = BLACK;
  for (const [x, y, size] of [[474, 93, 1], [293, 103, 0.88], [384, 48, 1.3], [100, 24, 0.48]] as const) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.bezierCurveTo(-14, -27, 14, -25, 16, -16);
    ctx.bezierCurveTo(22, 6, 9, 31, 2, 24);
    ctx.bezierCurveTo(-11, 13, -24, -5, -18, -14);
    ctx.fill();
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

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
    root.current.rotation.set(tumble.current, -0.6, 0);
  });
  const spots = useMemo(spottedGlaze, []);
  useEffect(() => () => spots.dispose(), [spots]);
  const glaze = <meshStandardMaterial color={PINK} roughness={0.36} />;
  const paint = <meshStandardMaterial color={BLACK} roughness={0.42} />;
  return (
    <>
      <group ref={root} visible={false}>
        <mesh position={[0, 0.52, -0.09]} scale={[0.29, 0.3, 0.61]} castShadow>
          <sphereGeometry args={[1, 40, 24]} />
          <meshStandardMaterial map={spots} roughness={0.36} />
        </mesh>
        <mesh position={[0, 0.44, 0.4]} scale={[0.236, 0.222, 0.31]} rotation={[0.32, 0, 0]} castShadow>
          <sphereGeometry args={[1, 24, 16]} />
          {glaze}
        </mesh>
        <group position={[0, 0.32, 0.672]} rotation={[1.95, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.083, 0.14, 0.19, 20]} />
            {glaze}
          </mesh>
          <mesh position={[0, 0.099, 0]} scale={[1.1, 1, 0.86]}>
            <cylinderGeometry args={[0.083, 0.086, 0.018, 20]} />
            {paint}
          </mesh>
        </group>
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * 0.171, 0.59, 0.48]} rotation={[0.46, 0, -s * 0.81]} scale={[1, 1, 0.48]}>
              <coneGeometry args={[0.114, 0.204, 4]} />
              <meshStandardMaterial color={DARK} />
            </mesh>
            <group position={[s * 0.139, 0.448, 0.624]} rotation={[0, s * 0.76, 0]}>
              <mesh scale={[0.049, 0.027, 0.014]}>
                <sphereGeometry args={[1, 16, 10]} />
                {paint}
              </mesh>
              <mesh position={[0, 0, 0.01]} scale={[0.034, 0.017, 0.008]}>
                <sphereGeometry args={[1, 12, 8]} />
                <meshStandardMaterial color="#eee6d8" />
              </mesh>
              <mesh position={[-s * 0.009, 0, 0.016]}>
                <sphereGeometry args={[0.014, 12, 8]} />
                {paint}
              </mesh>
            </group>
            {[-0.44, 0.21].map((z) => (
              <group key={z} position={[s * 0.158, 0, z]}>
                <mesh position={[0, 0.34, 0]} scale={[0.118, 0.21, 0.15]} castShadow>
                  <sphereGeometry args={[1, 16, 12]} />
                  {glaze}
                </mesh>
                <mesh position={[0, 0.13, 0]} castShadow>
                  <cylinderGeometry args={[0.086, 0.056, 0.26, 14]} />
                  {glaze}
                </mesh>
                {z > 0 && <mesh position={[0, 0.155, 0]}>
                  <cylinderGeometry args={[0.084, 0.07, 0.11, 14]} />
                  {paint}
                </mesh>}
                <mesh position={[0, 0.033, 0.016]} scale={[0.066, 0.043, 0.085]}>
                  <sphereGeometry args={[1, 12, 8]} />
                  {glaze}
                </mesh>
              </group>
            ))}
          </group>
        ))}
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

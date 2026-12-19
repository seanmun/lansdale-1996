import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FightPhase, HOCKEY, type HockeyGround } from "@lansdale/shared";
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
      halo.current.position.set(at.current.x, 0.07, at.current.z);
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
      <mesh position={[ground.centre.x, 0.065, ground.centre.z]} rotation-x={-Math.PI / 2}>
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

/** Pixels per meter of the snow painted on a rink. */
const PX = 36;

/**
 * What is left on a rink the kids cleared themselves: a dusting of snow, thicker toward the edges, with the
 * tracks of a shovel pushed through it out to the sides. Painted the same every time, from the rink's position.
 */
function snowTexture(ground: HockeyGround): THREE.CanvasTexture {
  const r = ground.rink;
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * PX);
  canvas.height = Math.round(d * PX);
  const ctx = canvas.getContext("2d")!;
  let seed = (Math.round(r.minX * 31 + r.minZ * 17) >>> 0) + 7;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const W = canvas.width;
  const H = canvas.height;
  const snow = (a: number) => `rgba(244, 248, 252, ${a})`;

  // A thin film everywhere, drifts of it here and there, and more along the edges where nobody plays.
  ctx.fillStyle = snow(0.1);
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const size = (0.5 + rand() * 1.6) * PX;
    const g = ctx.createRadialGradient(x, y, 0, x, y, size);
    g.addColorStop(0, snow(0.14 + rand() * 0.2));
    g.addColorStop(1, snow(0));
    ctx.fillStyle = g;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }
  const edge = 2.2 * PX;
  for (const [x0, y0, x1, y1] of [[0, 0, edge, 0], [W, 0, W - edge, 0], [0, 0, 0, edge], [0, H, 0, H - edge]] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, snow(0.7));
    g.addColorStop(0.45, snow(0.22));
    g.addColorStop(1, snow(0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Shovel tracks: each a blade wide, scraped nearly clean, with a ridge spilled off either side and a little heap where it stopped.
  for (let i = 0; i < 46; i++) {
    const blade = (0.45 + rand() * 0.12) * PX;
    const length = (2 + rand() * 4.5) * PX;
    // Mostly pushed across the rink toward a side, a few down its length.
    const turn = (rand() < 0.75 ? Math.PI / 2 : 0) + (rand() - 0.5) * 0.5 + (rand() < 0.5 ? Math.PI : 0);
    ctx.save();
    ctx.translate(rand() * W, rand() * H);
    ctx.rotate(turn);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = `rgba(0, 0, 0, ${0.55 + rand() * 0.35})`;
    ctx.fillRect(0, -blade / 2, length, blade);
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = snow(0.5);
    ctx.lineWidth = 0.05 * PX;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, (side * blade) / 2);
      // The ridge wanders a little, as a shovel does.
      ctx.quadraticCurveTo(length / 2, (side * blade) / 2 + (rand() - 0.5) * 0.12 * PX, length, (side * blade) / 2);
      ctx.stroke();
    }
    ctx.fillStyle = snow(0.6);
    ctx.beginPath();
    ctx.ellipse(length, 0, 0.14 * PX, blade * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function SnowOn({ ground }: { ground: HockeyGround }) {
  const tex = useMemo(() => snowTexture(ground), [ground]);
  useEffect(() => () => tex.dispose(), [tex]);
  const r = ground.rink;
  // Just over the painted lines of the lot, so the snow lies on them too.
  return (
    <mesh position={[(r.minX + r.maxX) / 2, 0.055, (r.minZ + r.maxZ) / 2]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[r.maxX - r.minX, r.maxZ - r.minZ]} />
      <meshStandardMaterial map={tex} transparent depthWrite={false} roughness={1} />
    </mesh>
  );
}

/** The snow and shovel marks on every rink in town, game or no game. */
export function RinkSnow({ game }: { game: Game }) {
  return (
    <>
      {(game.world.hockey ?? []).map((ground) => (
        <SnowOn key={ground.label} ground={ground} />
      ))}
    </>
  );
}

import { useEffect, useRef } from "react";
import type { WorldBox } from "@lansdale/shared";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { Game } from "../game/Game";
import { useHud } from "../game/store";
import { Avatar } from "./Avatar";
import { Car } from "./Car";
import { AimArc, Bursts, Snowballs, Snowfall } from "./Effects";
import { World } from "./World";

const SKY = "#cdd8e4";
const CAMERA_DISTANCE = 5.2;
const SHOULDER = 0.45;
const CAMERA_PAD = 0.2;

/** How far the camera can sit from the orbit point along a direction before entering a box. */
function clearDistance(
  boxes: readonly WorldBox[],
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  max: number,
): number {
  let best = max;
  for (const b of boxes) {
    // Slab test against the box grown by a small margin.
    let t0 = 0;
    let t1 = best;
    const axes: [number, number, number, number][] = [
      [ox, dx, b.x, b.hx + CAMERA_PAD],
      [oy, dy, b.y, b.hy + CAMERA_PAD],
      [oz, dz, b.z, b.hz + CAMERA_PAD],
    ];
    let hit = true;
    for (const [o, d, c, h] of axes) {
      if (Math.abs(d) < 1e-9) {
        if (o < c - h || o > c + h) hit = false;
      } else {
        const a = (c - h - o) / d;
        const e = (c + h - o) / d;
        t0 = Math.max(t0, Math.min(a, e));
        t1 = Math.min(t1, Math.max(a, e));
        if (t0 > t1) hit = false;
      }
      if (!hit) break;
    }
    if (hit) best = Math.min(best, t0);
  }
  return Math.max(0.6, best - 0.1);
}

/** Steps the game once per frame and places the third-person camera behind the player. */
function Driver({ game }: { game: Game }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    game.input.attach(gl.domElement);
    camera.rotation.order = "YXZ";
    return () => game.input.detach();
  }, [game, gl, camera]);

  const dist = useRef(CAMERA_DISTANCE);

  useFrame((_, dt) => {
    game.frame(Math.min(dt, 0.25));
    const { yaw, pitch } = game.input;
    const cp = Math.cos(pitch);
    // Unit vector from the player toward the camera.
    const bx = Math.sin(yaw) * cp;
    const by = -Math.sin(pitch);
    const bz = Math.cos(yaw) * cp;
    const p = game.selfPos;
    // Orbit a point just above the right shoulder, so the avatar does not cover the crosshair.
    const tx = p.x + Math.cos(yaw) * SHOULDER;
    const ty = p.y + 1.75;
    const tz = p.z - Math.sin(yaw) * SHOULDER;
    // Pull in quickly when a wall is in the way; ease back out when it clears.
    const clear = clearDistance(game.world.boxes, p.x, ty, p.z, bx, by, bz, CAMERA_DISTANCE);
    dist.current = clear < dist.current ? clear : dist.current + (clear - dist.current) * (1 - Math.exp(-dt * 6));
    const d = dist.current;
    camera.position.set(tx + bx * d, Math.max(0.35, ty + by * d), tz + bz * d);
    camera.rotation.set(pitch, yaw, 0);
  });
  return null;
}

function Avatars({ game }: { game: Game }) {
  const roster = useHud((s) => s.roster);
  return (
    <>
      {roster.map((entry) => (
        <Avatar key={entry.id} game={game} entry={entry} />
      ))}
    </>
  );
}

export function GameCanvas({ game }: { game: Game }) {
  return (
    <Canvas shadows flat dpr={[1, 1.75]} camera={{ fov: 62, near: 0.1, far: 320 }}>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 45, 170]} />
      <hemisphereLight args={["#f4f8fd", "#a9b4c4", 1.9]} />
      <directionalLight
        position={[35, 50, 25]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-75}
        shadow-camera-right={75}
        shadow-camera-top={50}
        shadow-camera-bottom={-50}
        shadow-camera-far={160}
        shadow-bias={-0.0004}
      />
      {/* Driver is first so every other component reads this frame's positions. */}
      <Driver game={game} />
      <World world={game.world} />
      <Car game={game} />
      <Avatars game={game} />
      <Snowballs game={game} />
      <Bursts game={game} />
      <AimArc game={game} />
      <Snowfall />
    </Canvas>
  );
}

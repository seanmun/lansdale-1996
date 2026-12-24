import { SnowResponse } from "./SnowResponse";
import { RunnerTracks } from "./RunnerTracks";
import { Powder } from "./Powder";
import { Visitors } from "./Visitors";
import { VRButton, VRRig } from "./VR";
import type { WebGLRenderer } from "three";
import { light, viewDistance } from "./renderQuality";
import { useEffect, useRef, useState } from "react";
import { boxesIn, pileHeight, hideSpots, type WorldBox } from "@lansdale/shared";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { Game } from "../game/Game";
import { useHud } from "../game/store";
import { Avatar } from "./Avatar";
import { Car } from "./Car";
import { Plows } from "./Plows";
import { Traffic } from "./Traffic";
import { AimArc, Bursts, NearFlakes, Shards, Snowballs, Snowfall } from "./Effects";
import { DeliSign } from "./DeliSign";
import { Drivers } from "./Drivers";
import { Ice } from "./Ice";
import { Jail } from "./Jail";
import { Pig } from "./Pig";
import { Rink, RinkSnow } from "./Rink";
import { Lamps } from "./Lamps";
import { Look, lookLevel } from "./Look";
import { DayNight } from "./Sky";
import { World } from "./World";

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
    if (b.variant === "snowpile") {
      if (Math.abs(ox-b.x) > best + 2*b.hx || Math.abs(oz-b.z) > best + 2*b.hz) continue;
      for (let t = 0; t < best; t += 0.12) {
        const height = pileHeight(b, ox + dx*t, oz + dz*t);
        if (height > 0 && oy + dy*t < height + CAMERA_PAD) {
          best = t;
          break;
        }
      }
      continue;
    }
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

/** The opening shot holds on the kid and their house for this long, then takes this long to come round behind them. */
const INTRO_HOLD = 1.6;
const INTRO_SPIN = 1.8;

/** No opening shot for a game started at a chosen spot (?at=), or when asked (?nointro), or for anyone who has motion turned down. */
function skipIntro(): boolean {
  const params = new URLSearchParams(location.search);
  return params.has("at") || params.has("nointro") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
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

  const dist = useRef(game.input.distance);
  // The opening shot: the kid from the front with their own house behind them, then round to the street.
  const intro = useRef<{ t: number; yaw: number; x: number; z: number; hurry: boolean } | "off" | null>(skipIntro() ? "off" : null);

  useFrame((_, dt) => {
    if (gl.xr.isPresenting) { intro.current = "off"; return; }
    game.frame(Math.min(dt, 0.25));
    const { pitch } = game.input;
    let turned = 0;
    if (intro.current === null && (game.modelReady || game.modelFailed) && game.self) intro.current = { t: 0, yaw: game.input.yaw, x: game.selfPos.x, z: game.selfPos.z, hurry: false };
    const shot = intro.current;
    if (shot && shot !== "off") {
      // Anyone who is already running or looking about gets their camera back at once.
      if (!shot.hurry && (Math.abs(game.input.yaw - shot.yaw) > 0.02 || Math.hypot(game.selfPos.x - shot.x, game.selfPos.z - shot.z) > 0.15)) {
        shot.hurry = true;
        shot.t = Math.max(shot.t, INTRO_HOLD);
      }
      shot.t += dt * (shot.hurry ? 4 : 1);
      const k = Math.min(1, Math.max(0, (shot.t - INTRO_HOLD) / INTRO_SPIN));
      turned = Math.PI * (1 - k * k * (3 - 2 * k));
      if (k >= 1) intro.current = "off";
    }
    // Looking back: the same camera from the other side. Running and throwing still go the way they did.
    const yaw = game.input.yaw + (game.input.lookingBack ? Math.PI : 0) + turned;
    const cp = Math.cos(pitch);
    // Unit vector from the player toward the camera.
    const bx = Math.sin(yaw) * cp;
    const by = -Math.sin(pitch);
    const bz = Math.cos(yaw) * cp;
    const p = game.selfPos;
    // Orbit a point just above the right shoulder, so the avatar does not cover the crosshair.
    const tx = p.x + Math.cos(yaw) * SHOULDER;
    const ty = p.y + 1.6;
    const tz = p.z - Math.sin(yaw) * SHOULDER;
    // Pull in quickly when a wall is in the way; ease back out when it clears.
    // Only boxes the camera's line could reach.
    // What you are hiding in is not in the way.
    const hidingIn = game.self?.hide ? hideSpots(game.world)[game.self.hide - 1]?.box : undefined;
    const reach = game.input.distance + 1;
    const nearby = boxesIn(game.world, p.x - reach, p.x + reach, p.z - reach, p.z + reach).filter((b) => b !== hidingIn);
    const clear = clearDistance(nearby, p.x, ty, p.z, bx, by, bz, game.input.distance);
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

/** Calls `onShown` once the finished scene, with the player's own character in it, has been on screen. */
function Shown({ game, onShown }: { game: Game; onShown: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (!game.modelReady && !game.modelFailed) return;
    // The first frame with everything in it is the slow one; by the third it has been drawn.
    if (++frames.current === 3) onShown();
  });
  return null;
}

export function GameCanvas({ game, onShown }: { game: Game; onShown: () => void }) {
  const [renderer, setRenderer] = useState<WebGLRenderer>();
  const look = light ? "plain" : lookLevel();
  return (
    <>
    <Canvas onCreated={({ gl }) => setRenderer(gl)} shadows={!light} flat gl={{ antialias: !light }} dpr={[1, light ? 1 : 1.75]} camera={{ fov: 62, near: 0.1, far: viewDistance }}>
      <DayNight game={game} />
      {/* Driver is first so every other component reads this frame's positions. */}
      <Driver game={game} />
      <VRRig game={game} />
      <World game={game} />
      <Lamps game={game} />
      <Car game={game} />
      <Plows game={game} />
      <Traffic game={game} />
      <DeliSign game={game} />
      <Jail game={game} />
      <RinkSnow game={game} />
      <Rink game={game} />
      <Avatars game={game} />
      <Drivers game={game} />
      <Visitors game={game} />
      <Ice game={game} />
      <Pig game={game} />
      <Snowballs game={game} />
      <Bursts game={game} />
      <Shards game={game} />
      <AimArc game={game} />
      <Snowfall />
      <SnowResponse game={game} />
      <RunnerTracks game={game} />
      <Powder game={game} />
      {look !== "plain" && <NearFlakes />}
      {look !== "plain" && <Look level={look} />}
      <Shown game={game} onShown={onShown} />
    </Canvas>
    {renderer && <VRButton gl={renderer} />}
    </>
  );
}

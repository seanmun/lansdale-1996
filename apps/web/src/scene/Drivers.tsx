import { sfx } from "../game/audio";
import { Suspense, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { Anim, DRIVER, DriverMode, INTERP_DELAY_MS, SnowState, driverOut } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";

/** One grown-up for every driver, loaded the first time one gets out. Each vehicle's driver has his own colour of coat. */
const DRIVER_URL = "/models/driver.glb";
const COATS = ["#b3262b", "#2f5fa8", "#2f7a4d", "#c77a1e", "#5a4a8a", "#3d4650", "#8a5a2b", "#1f7f86", "#a83a6e", "#6b7a2a"];

function DriverBody({ game, index }: { game: Game; index: number }) {
  const root = useRef<THREE.Group>(null!);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const body = useRef<THREE.Group>(null!);
  const chaseStride = useRef(0);
  const scold = useRef(0);
  const lean = useRef(0);
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 1e9, sinceHit: 1e9, aiming: false });
  useFrame((_, dt) => {
    const d = game.drivers[index];
    const now = performance.now();
    const known = d !== undefined && driverOut(d) && d.buffer.sample(now - INTERP_DELAY_MS, pose.current);
    root.current.visible = known;
    if (!d || !known) { chaseStride.current = scold.current = lean.current = 0; return; }
    const p = pose.current;
    const moved = Math.hypot(p.x - root.current.position.x, p.z - root.current.position.z);
    if (d.mode !== DriverMode.Chasing || moved > 3) chaseStride.current = 0;
    else {
      chaseStride.current += moved;
      const stride = DRIVER.speed * 0.31;
      if (chaseStride.current >= stride) {
        chaseStride.current %= stride;
        const ear = game.selfPos;
        sfx.chaseStep(p.x - ear.x, p.y - ear.y, p.z - ear.z, game.input.yaw);
      }
    }
    // A snowball puts him on his back; a dive, on his face.
    const floored = d.mode === DriverMode.Floored;
    const flat = d.mode === DriverMode.Tackling || d.mode === DriverMode.Down;
    state.current.anim = d.mode === DriverMode.Scolding || d.mode === DriverMode.Down || floored ? Anim.Idle : Anim.Run;
    // The dive: he goes over forwards, fast, and gets up slower.
    lean.current += ((flat ? 1 : floored ? -1 : 0) - lean.current) * Math.min(1, dt * (flat || floored ? 14 : 5));
    scold.current = d.mode === DriverMode.Scolding ? scold.current + dt : 0;
    const beat = scold.current - 0.55;
    state.current.kick = beat > 0 && beat < 1.4 ? Math.sin(beat * Math.PI / 0.7) ** 4 : 0;
    state.current.dive = Math.max(0, lean.current);
    body.current.rotation.x = -lean.current * 1.45;
    body.current.position.z = lean.current * 0.66;
    body.current.position.y = Math.abs(lean.current) * 0.23 + Math.sin(Math.abs(lean.current) * Math.PI) * 0.23;
    state.current.sinceHit = (now - (game.hitAt.get(`driver-${index + 1}`) ?? -1e12)) / 1000;
    root.current.position.set(pose.current.x, pose.current.y, pose.current.z);
    root.current.rotation.y = pose.current.yaw;
  });
  return (
    <group ref={root} visible={false}>
      <group ref={body}>
        <Suspense fallback={null}>
          <CharacterModel character="" url={DRIVER_URL} state={state} faded={false} height={DRIVER.height} coat={COATS[index % COATS.length]} />
        </Suspense>
      </group>
    </group>
  );
}

/** The drivers who are out of their vehicles. Nothing is drawn, or loaded, for one in his seat. */
export function Drivers({ game }: { game: Game }) {
  const [out, setOut] = useState<number[]>([]);
  const key = useRef("");
  useFrame(() => {
    const now = game.drivers.flatMap((d, i) => (driverOut(d) ? [i] : []));
    if (now.join() === key.current) return;
    key.current = now.join();
    setOut(now);
  });
  return (
    <>
      {out.map((i) => (
        <DriverBody key={i} game={game} index={i} />
      ))}
    </>
  );
}

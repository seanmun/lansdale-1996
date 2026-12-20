import { Suspense, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { Anim, DRIVER, DriverMode, INTERP_DELAY_MS, SnowState, driverOut } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";

/** Until there is a grown-up model, the tallest kid stands in, washed a different colour for each vehicle. */
const STAND_IN = "jason";
const WASH = ["#c9a47e", "#9db3c9", "#b9c49a", "#c9a0a0", "#a9a3c9", "#c9c19a"];

function DriverBody({ game, index }: { game: Game; index: number }) {
  const root = useRef<THREE.Group>(null!);
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0 });
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 1e9, sinceHit: 1e9, aiming: false });
  useFrame(() => {
    const d = game.drivers[index];
    const now = performance.now();
    const known = d !== undefined && driverOut(d) && d.buffer.sample(now - INTERP_DELAY_MS, pose.current);
    root.current.visible = known;
    if (!d || !known) return;
    state.current.anim = d.mode === DriverMode.Scolding ? Anim.Idle : Anim.Run;
    state.current.sinceHit = (now - (game.hitAt.get(`driver-${index + 1}`) ?? -1e12)) / 1000;
    root.current.position.set(pose.current.x, pose.current.y, pose.current.z);
    root.current.rotation.y = pose.current.yaw;
  });
  return (
    <group ref={root} visible={false}>
      <Suspense fallback={null}>
        <CharacterModel character={STAND_IN} state={state} faded={false} height={DRIVER.height} tint={WASH[index % WASH.length]} />
      </Suspense>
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

import { sfx } from "../game/audio";
import { Suspense, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Anim, DRIVER, DriverMode, INTERP_DELAY_MS, SnowState, driverOut, trafficPlan } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { Pose } from "../game/interp";
import type { AvatarState } from "./Avatar";
import { riders, type AdultLook } from "./adults";
import { Adult } from "./Adult";

function DriverBody({ game, index, rider }: { rider?: AdultLook; game: Game; index: number }) {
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
    const seated = !!rider && (!d || !driverOut(d));
    state.current.riding = seated;
    if (seated) {
      const vehicle = game.traffic[index-1];
      const p = pose.current;
      root.current.visible = !!vehicle && vehicle.buffer.sample(now-INTERP_DELAY_MS,p);
      if (!root.current.visible) return;
      root.current.position.set(p.x,0,p.z);
      root.current.rotation.y = p.yaw;
      body.current.position.set(0,-0.21,0.38);
      body.current.rotation.z = body.current.rotation.x = lean.current = chaseStride.current = scold.current = 0;
      state.current.anim = Anim.Idle;
      state.current.dive = state.current.kick = 0;
      return;
    }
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
    const targetLean = flat ? 1 : floored ? -1 : 0;
    lean.current = THREE.MathUtils.damp(lean.current, targetLean, flat || floored ? 12 : 5, dt);
    scold.current = d.mode === DriverMode.Scolding ? scold.current + dt : 0;
    const beat = scold.current - 0.55;
    state.current.kick = beat > 0 && beat < 1.4 ? Math.sin(beat * Math.PI / 0.7) ** 4 : 0;
    state.current.dive = Math.max(0, lean.current);
    const arc = Math.sin(Math.abs(lean.current)*Math.PI);
    body.current.rotation.x = -lean.current * 1.45;
    body.current.rotation.z = arc * 0.22 * Math.sign(lean.current);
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
          <Adult look={rider} id={index} state={state} />
        </Suspense>
      </group>
    </group>
  );
}

/** Keep the same rider mounted across dismount, chase and return. Driver zero owns the car. */
export function Drivers({ game }: { game: Game }) {
  const suits = useMemo(()=>{
    let n = 0;
    return trafficPlan(game.world).map(v=>v.kind==="snowmobile" ? riders[n++%riders.length] : undefined);
  },[game.world]);
  const [out, setOut] = useState<number[]>([]);
  const key = useRef("");
  useFrame(() => {
    const now = game.drivers.flatMap((d, i) => driverOut(d) ? [i] : []);
    suits.forEach((suit,i)=>{
      if (suit && !now.includes(i+1)) now.push(i+1);
    });
    if (now.join() === key.current) return;
    key.current = now.join();
    setOut(now);
  });
  return (
    <>
      {out.map((i) => (
        <DriverBody key={i} game={game} index={i} rider={suits[i-1]} />
      ))}
    </>
  );
}

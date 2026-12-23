import { useFrame } from "@react-three/fiber";
import { Anim, DRIVER, SnowState, TICK_RATE, snowballAt } from "@lansdale/shared";
import { Suspense, useRef, useState } from "react";
import { Group, InstancedMesh, MathUtils, Object3D, Vector3 } from "three";
import type { Game } from "../game/Game";
import { shovelers } from "../game/visitors";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";

type Neighbor = typeof shovelers[number];
const length = 1.18;
const flakes = 16;

function Shoveler({ game, home }: { game: Game; home: Neighbor }) {
  const actor = useRef<Group>(null!), tool = useRef<Group>(null!);
  const load = useRef<Group>(null!);
  const spray = useRef<InstancedMesh>(null!);
  const [motion] = useState(() => ({
    grip: new Vector3(), shaft: new Vector3(), turn: 0, bend: 0,
    dir: new Vector3(), sample: new Vector3(), particle: new Object3D(),
    yaw: home.yaw, look: home.yaw, until: 0, pause: 0, phase: 0, lastBall: "",
  }));
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: Infinity,
    sinceHit: Infinity, aiming: false, shovel: motion });

  useFrame((_, dt) => {
    const now = performance.now(), tick = game.serverTick(now);
    const m = motion;
    const age = (now - (game.hitAt.get(home.id) ?? -Infinity))/1000;
    state.current.sinceHit = age;
    // A close pass makes the neighbor look back toward the thrower.
    for (const [id, ball] of game.snowballs) {
      if (id === m.lastBall) continue;
      snowballAt(ball, Math.max(0,(tick - ball.spawnTick)/TICK_RATE), m.sample);
      if (Math.hypot(m.sample.x-home.x, m.sample.y-1.3, m.sample.z-home.z) > 2.25) continue;
      m.lastBall = id;
      m.look = Math.atan2(home.x-ball.ox, home.z-ball.oz);
      m.until = now + 1600;
    }
    if (age < 0.2) {
      m.until = now + 2800;
      if (game.lastImpact?.by === game.selfId)
        m.look = Math.atan2(home.x-game.selfPos.x, home.z-game.selfPos.z);
    }
    const watching = now < m.until;
    m.pause = MathUtils.damp(m.pause, watching ? 1 : 0, 9, dt);
    const delta = (watching ? m.look : home.yaw) - m.yaw;
    m.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1-Math.exp(-6*dt));
    actor.current.rotation.y = m.yaw;
    if (watching) m.phase = 0;
    else m.phase = (m.phase + dt/home.period) % 1;

    const t = m.phase;
    const ease = (a: number, b: number) => MathUtils.smoothstep(t,a,b);
    const shovel = ease(0,0.22) - ease(0.37,0.54);
    const fling = ease(0.37,0.54) - ease(0.57,0.81);
    const push = ease(0.18,0.37) - ease(0.56,0.85);
    const recoil = Math.sin(Math.PI*Math.min(1,age/0.6));
    m.bend = 0.12 + 0.58*shovel - 0.15*fling - 0.12*m.pause - 0.2*recoil;
    m.turn = 0.45*fling;
    m.grip.set(-0.15 + 0.08*fling, 1.18 - 0.15*shovel + 0.09*fling, 0.2 + 0.14*push - 0.17*fling);
    m.dir.set(0.4 + 0.32*fling, -0.82 + 0.59*fling - 0.07*m.pause, 0);
    m.dir.z = Math.sqrt(1-m.dir.x*m.dir.x-m.dir.y*m.dir.y);
    m.shaft.copy(m.grip).addScaledVector(m.dir,0.33);
    tool.current.position.copy(m.grip);
    tool.current.rotation.set(Math.asin(-m.dir.y), Math.atan2(m.dir.x,m.dir.z), 0, "YXZ");

    load.current.visible = t > 0.2 && t < 0.49;
    load.current.scale.setScalar(ease(0.2,0.37));
    const flight = (t-0.49)*home.period;
    spray.current.visible = flight >= 0 && flight < 0.78;
    if (!spray.current.visible) return;
    for (let i=0;i<flakes;i++) {
      const y = 0.78 + (1.55+0.68*Math.sin(i))*flight - 4.9*flight*flight;
      m.particle.position.set(0.63 + (1.35 + 0.65*Math.cos(i*4))*flight, y, 0.94 + (0.6+Math.sin(i*3))*flight);
      m.particle.scale.setScalar(y > 0.12 ? 0.025 + (i%5)*0.013 : 0);
      m.particle.updateMatrix();
      spray.current.setMatrixAt(i,m.particle.matrix);
    }
    spray.current.instanceMatrix.needsUpdate = true;
  });

  return <group ref={actor} position={[home.x, home.y, home.z]} rotation-y={home.yaw}>
    <CharacterModel character="" url="/models/driver.glb" height={DRIVER.height} coat={home.coat} state={state} faded={false} />
    <group rotation-y={Math.PI}>
      <group ref={tool}>
        <mesh position-z={length/2} rotation-x={Math.PI/2} castShadow>
          <cylinderGeometry args={[0.021,0.023,length,8]} /><meshStandardMaterial color="#b27c49" />
        </mesh>
        <mesh rotation-z={Math.PI/2}>
          <cylinderGeometry args={[0.034,0.034,0.21,8]} /><meshStandardMaterial color="#202730" />
        </mesh>
        <group position-z={length} rotation-x={-0.85}>
          <group ref={load} position-y={0.05}>
            <mesh scale={[0.23,0.1,0.15]}><icosahedronGeometry args={[1,1]} /><meshStandardMaterial color="#e0eaf5" /></mesh>
          </group>
          <mesh castShadow><boxGeometry args={[0.54,0.045,0.36]} /><meshStandardMaterial color="#bc3330" /></mesh>
          <mesh position={[0,0.06,-0.16]}><boxGeometry args={[0.54,0.13,0.04]} /><meshStandardMaterial color="#92212a" /></mesh>
          <mesh position-z={0.18}><boxGeometry args={[0.55,0.04,0.045]} /><meshStandardMaterial color="#808995" /></mesh>
        </group>
      </group>
      <instancedMesh ref={spray} args={[undefined,undefined,flakes]} frustumCulled={false} visible={false}>
        <icosahedronGeometry args={[1,0]} /><meshStandardMaterial color="#edf5ff" />
      </instancedMesh>
    </group>
  </group>;
}

export function Shovelers({game, homes}: {game: Game; homes: Neighbor[]}) {
  const [active, setActive] = useState<Neighbor>();
  useFrame(() => {
    const near = homes.find(h => Math.hypot(game.selfPos.x-h.x, game.selfPos.z-h.z) < (h === active ? 44 : 38));
    if (near !== active) setActive(near);
  });
  return active ? <Suspense fallback={null}><Shoveler key={active.id} home={active} game={game} /></Suspense> : null;
}

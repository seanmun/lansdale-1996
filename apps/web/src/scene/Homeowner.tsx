import { CharacterModel } from "./CharacterModel";
import { Suspense, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Anim, SnowState } from "@lansdale/shared";
import { Group, MathUtils, Shape } from "three";
import type { Game } from "../game/Game";
import { sfx } from "../game/audio";
import type { AvatarState } from "./Avatar";
import { Adult } from "./Adult";

// Cutout at the glass surface, thin enough for the window's crossbar to remain in front.
const profile = new Shape();
profile.moveTo(-0.33, 0);
profile.bezierCurveTo(-0.32, 0.22, -0.29, 0.23, -0.1, 0.3);
profile.lineTo(-0.085, 0.36);
profile.quadraticCurveTo(-0.16, 0.42, -0.14, 0.52);
profile.bezierCurveTo(-0.17, 0.705, 0.16, 0.7, 0.14, 0.51);
profile.quadraticCurveTo(0.17, 0.46, 0.09, 0.36);
profile.lineTo(0.11, 0.29);
profile.bezierCurveTo(0.28, 0.24, 0.31, 0.21, 0.32, 0);
profile.closePath();

export type Entry = { x: number; y: number; z: number; yaw: number };
export type Reaction = {
  home: string;
  parent?: "gail";
  question?: string;
  greeting?: string;
  ambient?: boolean;
  level: number;
  delay: number;
  start: number;
  window?: Entry & { width: number; height: number };
  door?: Entry;
};

export function Homeowner({game, reaction}: {game: Game; reaction: Reaction}) {
  const watcher = useRef<Group>(null!), porch = useRef<Group>(null!);
  const hinge = useRef<Group>(null!), actor = useRef<Group>(null!);
  const curtains = useRef<Group>(null!);
  const phase = useRef(0);
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceHit: Infinity, sinceThrow: Infinity, aiming:false });
  const {window: pane, door} = reaction;
  useFrame(({clock}) => {
    const t = clock.elapsedTime - reaction.start;
    if (watcher.current) {
      const peekTime = door ? t*2.6/reaction.delay : t;
      const peek = MathUtils.smoothstep(peekTime, 0.1, 0.8) * (1 - MathUtils.smoothstep(peekTime, door ? 1.6 : 5, door ? 2.1 : 5.6));
      const lean = MathUtils.smoothstep(peek,0.45,1);
      watcher.current.visible = lean > 0;
      watcher.current.scale.y = 0.78 + 0.22 * lean;
      watcher.current.rotation.z = 0.11 * Math.sin(t * 1.8);
      curtains.current.visible = peek > 0;
      // Keep the outside edges pinned to the jamb while the fabric bunches.
      curtains.current.children.forEach((side,i)=>{
        const width=0.5-(i?0.24:0.34)*peek;
        side.scale.x=width;
        side.position.x=(i?1:-1)*(1-width)/2;
      });
      watcher.current.position.x = lean * (-0.055 + 0.094 * Math.sin(t * 2.65));
    }
    if (!door || !porch.current) return;
    // Hold the door open while the visitor asks, then let Gail finish before turning away.
    const elapsed = t - reaction.delay;
    const age = elapsed - (reaction.question ? MathUtils.clamp(elapsed-1.55,0,1.2) : 0);
    porch.current.visible = age >= 0 && age < 7;
    if (age < 0) return;
    const dx = door.x-game.selfPos.x, dz = door.z-game.selfPos.z;
    const distance = Math.hypot(dx,dz);
    const stage = age >= 6.8 ? 3 : age >= 1.6 ? 2 : 1;
    const cue = stage === 2 ? stage+reaction.level*10 : stage;
    if (!reaction.ambient && phase.current !== cue) {
      phase.current = cue;
      if (stage === 2 && distance < 23) {
        const message = reaction.greeting ?? (reaction.level === 1 ? "Hey! Watch the windows!"
          : reaction.level === 2 ? "Again? Knock it off!" : "That's enough! Go home!");
        if (reaction.parent === "gail") game.toast(message, reaction.question ? 4500 : 3200);
        else {
          game.toast(message);
          sfx.callOut(message, distance);
        }
      } else if (stage !== 2) {
        sfx.door(distance, stage === 3);
        if (stage === 1 && reaction.question) game.toast(reaction.question, 2900);
      }
    }
    const opening = MathUtils.smoothstep(age,0,0.55) * (1 - MathUtils.smoothstep(age,6.25,6.9));
    hinge.current.rotation.y = -opening * 1.48;
    const step = MathUtils.smoothstep(age,0.5,1.6) * (1 - MathUtils.smoothstep(age,5.2,6.3));
    actor.current.visible = step > 0;
    actor.current.position.z = -0.3 + step * (reaction.ambient ? 0.95 : reaction.greeting ? 0.56 : 1.32);
    const look = Math.atan2(dx,dz) - door.yaw - Math.PI;
    actor.current.rotation.y = Math.PI + MathUtils.clamp(Math.atan2(Math.sin(look),Math.cos(look)), -1, 1) * step
      + Math.PI * MathUtils.smoothstep(age,4.8,5.25);
    actor.current.rotation.x = !reaction.ambient && !reaction.greeting && age > 1.6 && age < 4.8 ? -0.09 * Math.sin((age-1.6)*3)**2 : 0;
    state.current.anim = step > 0 && step < 1 ? Anim.Walk : Anim.Idle;
  });

  return <>
    {pane && <group position={[pane.x,pane.y-pane.height/2,pane.z]} rotation-y={pane.yaw}
      scale={[pane.width,pane.height,1]}>
      <group ref={watcher} visible={false} scale-x={Math.min(1,pane.height*0.8/pane.width)}>
        <mesh><shapeGeometry args={[profile]}/><meshBasicMaterial color="#2d252a"/></mesh>
      </group>
      <group ref={curtains} visible={false}>
        {[-1,1].map(side => <group key={side} position={[0.5*side,0.5,0.004]}>
          <mesh position={[-side*0.5,0,0]}>
            <planeGeometry args={[1,1]}/><meshBasicMaterial color="#926654"/>
          </mesh>
          {[-0.31,0,0.31].map(x=><mesh key={x} position={[x,0,0.001]}>
            <planeGeometry args={[0.09,1]}/><meshBasicMaterial color="#a4968d"/>
          </mesh>)}
          <mesh position={[-side*0.42,0,0.002]}>
            <planeGeometry args={[0.16,1]}/><meshBasicMaterial color="#744f45"/>
          </mesh>
        </group>)}
      </group>
    </group>}
    {door && <group ref={porch} visible={false} position={[door.x,door.y,door.z]} rotation-y={door.yaw}>
      <mesh position={[0,1.05,0]}><boxGeometry args={[1.11,2.1,0.02]}/><meshBasicMaterial color="#281d18"/></mesh>
      <mesh position={[0.81,1.87,0]}><boxGeometry args={[0.15,0.25,0.14]}/><meshBasicMaterial color="#ffdd92"/></mesh>
      <group ref={hinge} position={[-0.54,0,0.025]}>
        <mesh position={[0.54,1.05,0]}><boxGeometry args={[1.08,2.1,0.055]}/><meshStandardMaterial color="#ece5d9"/></mesh>
        <mesh position={[0.54,1.45,0]}><boxGeometry args={[0.81,0.95,0.065]}/><meshStandardMaterial color="#364653"/></mesh>
        <mesh position={[0.97,0.97,0]}><boxGeometry args={[0.09,0.09,0.16]}/><meshStandardMaterial color="#bd9455"/></mesh>
      </group>
      <group ref={actor} visible={false}>
        <Suspense fallback={null}>
          {reaction.parent === "gail"
            ? <CharacterModel character="gail" url="/models/gail-meshy.glb" height={1.65} faded={false} state={state} />
            : <Adult id={reaction.home} state={state} />}
        </Suspense>
      </group>
    </group>}
  </>;
}

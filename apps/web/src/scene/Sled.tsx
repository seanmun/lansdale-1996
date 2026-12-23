import { useFrame } from "@react-three/fiber";
import { daylight } from "./Sky";
import { CharacterModel } from "./CharacterModel";
import type { AvatarState } from "./Avatar";
import { Suspense, useRef, useState } from "react";
import type { Group } from "three";
import { Anim, SnowState, rideDuration, sledX, hill, pileHeight } from "@lansdale/shared";
import type { Game } from "../game/Game";

export function Sled({game}: {game: Game}) {
  const [active,setActive] = useState(false);
  const root = useRef<Group>(null);
  const slope = game.world.boxes.find(b => b.id === hill.id)!;
  useFrame(() => {
    const sled = root.current!;
    const x = game.sledding ? game.selfPos.x : hill.x;
    const hour = daylight.minutes/60;
    const busy = hour >= 10 && hour < 17 && Math.hypot(game.selfPos.x+108,game.selfPos.z-hill.z)<42;
    if (busy !== active) setActive(busy);
    sled.visible = Math.hypot(game.selfPos.x-x, game.selfPos.z-hill.z) < 60;
    if (!sled.visible) return;
    sled.position.set(x, pileHeight(slope,x,hill.z), hill.z);
    sled.rotation.z = Math.atan2(pileHeight(slope,x+0.4,hill.z)-pileHeight(slope,x-0.4,hill.z),0.8);
  });
  return <>
    <group ref={root}><RunnerSled/></group>
    {active && <Suspense fallback={null}><HillKid game={game}/></Suspense>}
  </>;
}

// A separate track leaves the player's sled available even mid-run.
function HillKid({game}: {game: Game}) {
  const body = useRef<Group>(null!), sled = useRef<Group>(null!);
  const state = useRef<AvatarState>({anim:Anim.Idle,snow:SnowState.None,sinceThrow:100,sinceHit:100,aiming:false});
  const slope = game.world.boxes.find(b => b.id === hill.id)!;
  const elapsed = useRef(0);
  useFrame((_,dt) => {
    const hour = daylight.minutes/60;
    const t = elapsed.current;
    elapsed.current += dt;
    if (elapsed.current > (hour >= 12 && hour < 16 ? 16 : 25)) elapsed.current = 0;
    const riding = t < rideDuration;
    const progress = Math.min(1,Math.max(0,(t-rideDuration-0.55)/10));
    const x = riding ? sledX(t) : sledX(rideDuration)*(1-progress)+hill.x*progress;
    const z = hill.z-0.57;
    const ground = pileHeight(slope,x,z);
    const walking = progress>0 && progress<1;
    state.current.anim = walking ? Anim.Walk : Anim.Idle;
    state.current.sledding = riding;
    state.current.carrySled = !riding;
    body.current.position.set(x,ground-(riding?0.46:0),z);
    body.current.rotation.y = riding ? -Math.PI/2 : Math.PI/2;
    sled.current.position.set(x,ground+(riding?0:0.72),z-(riding?0:0.25));
    const tilt = Math.atan2(pileHeight(slope,x+0.4,z)-pileHeight(slope,x-0.4,z),0.8);
    sled.current.rotation.set(riding?0:Math.PI/2,0,riding?tilt:0.12);
  });
  return <>
    <group ref={body}>
      <CharacterModel character={game.self?.character==="matt"?"tom":"matt"} state={state} faded={false}/>
    </group>
    <group ref={sled}><RunnerSled/></group>
  </>;
}

function RunnerSled() {
  return <group>
    {[-1,1].map(side => <group key={side} position-z={side*0.22}>
      <mesh position-y={0.035}><boxGeometry args={[1.2,0.06,0.028]}/><meshStandardMaterial color="#bc2020"/></mesh>
      <mesh rotation-z={-Math.PI/2} position={[0.60,0.145,0]}><torusGeometry args={[0.11,0.022,6,12,Math.PI]} /><meshStandardMaterial color="#bc2020"/></mesh>
      {[-0.38,0.36].map(x => <mesh key={x} position={[x,0.11,0]}><boxGeometry args={[0.06,0.14,0.03]}/><meshStandardMaterial color="#bc2020"/></mesh>)}
    </group>)}
    {[-2,-1,0,1,2].map(i => <mesh key={i} position={[-0.06,0.20,i*0.105]}>
      <boxGeometry args={[1.07-Math.abs(i)*0.04,0.05,0.097]}/><meshStandardMaterial color={i%2?"#b6672a":"#dfa159"}/>
    </mesh>)}
    <mesh position={[0.56,0.255,0]}><boxGeometry args={[0.12,0.045,0.68]}/><meshStandardMaterial color="#c72b20"/></mesh>
  </group>;
}

import { Suspense, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Anim, SnowState, SNOW } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { daylight } from "./Sky";
import { CharacterModel } from "./CharacterModel";
import type { AvatarState } from "./Avatar";

function Builder({character,fort=false}: {character: string; fort?:boolean}) {
  const state = useRef<AvatarState>({anim: Anim.Idle, snow: SnowState.None, sinceThrow: 100, sinceHit: 100, aiming: false});
  useFrame(({clock}) => {
    const phase = (clock.elapsedTime+(fort?2:0)) % (fort?4.5:7);
    state.current.snow = phase < SNOW.collectTicks / 30 ? SnowState.Collecting : SnowState.None;
  });
  return <group position={[0,0,0.86]}>
    <CharacterModel character={character} state={state} faded={false}/>
  </group>;
}

// The kids head home before dark, leaving the finished snowman behind.
export function Snowman({game}: {game: Game}) {
  const [stage, setStage] = useState(0);
  useFrame(() => {
    const close = Math.hypot(game.selfPos.x + 116, game.selfPos.z - 672) < 36;
    const hour = daylight.minutes / 60;
    const next = !close ? 0 : hour >= 11 && hour < 16 ? 2 : 1;
    if (stage !== next) setStage(next);
  });
  if (!stage) return null;
  return <>
    {stage===2 && <Suspense fallback={null}>
      <group position={[-115.36,0,680.52]}>
        <Builder fort character={game.self?.character==="gerry"?"hanna":"gerry"}/>
      </group>
    </Suspense>}
    <group position={[-116,0,672]} rotation-y={-Math.PI/2}>
    {[[0.4,0.47],[0.97,0.35],[1.43,0.245]].map(([y,r]) =>
      <mesh key={y} position-y={y}><icosahedronGeometry args={[r,2]}/><meshStandardMaterial color="#edf6ff"/></mesh>)}
    <mesh position-y={1.24}><cylinderGeometry args={[0.24,0.29,0.11,16]}/><meshStandardMaterial color="#b42021"/></mesh>
    <mesh position-y={1.63}><sphereGeometry args={[0.205,14,8,0,Math.PI*2,0,Math.PI/2]}/><meshStandardMaterial color="#1b395c"/></mesh>
    <mesh position-y={1.84}><sphereGeometry args={[0.063,8,6]}/><meshStandardMaterial color="#b42021"/></mesh>
    {[-1,1].map(i => <group key={i}>
      <mesh position={[i*0.09,1.49,0.22]}><sphereGeometry args={[0.029,6,5]}/><meshStandardMaterial color="#212126"/></mesh>
      <mesh position={[i*0.47,1.07,0]} rotation-z={-i*1.1}><cylinderGeometry args={[0.013,0.026,0.55,6]}/><meshStandardMaterial color="#694733"/></mesh>
    </group>)}
    <mesh position={[0,1.42,0.30]} rotation-x={Math.PI/2}><coneGeometry args={[0.045,0.19,8]}/><meshStandardMaterial color="#ff7718"/></mesh>
    {stage === 2 && <Suspense fallback={null}><Builder character={game.self?.character === "tommy" ? "jason" : "tommy"}/></Suspense>}
  </group></>;
}

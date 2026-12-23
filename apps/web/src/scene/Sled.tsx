import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { hill, pileHeight } from "@lansdale/shared";
import type { Game } from "../game/Game";

export function Sled({game}: {game: Game}) {
  const root = useRef<Group>(null);
  const slope = game.world.boxes.find(b => b.id === hill.id)!;
  useFrame(() => {
    const sled = root.current!;
    const x = game.sledding ? game.selfPos.x : hill.x;
    sled.visible = Math.hypot(game.selfPos.x-x, game.selfPos.z-hill.z) < 60;
    if (!sled.visible) return;
    sled.position.set(x, pileHeight(slope,x,hill.z), hill.z);
    sled.rotation.z = Math.atan2(pileHeight(slope,x+0.4,hill.z)-pileHeight(slope,x-0.4,hill.z),0.8);
  });
  return <group ref={root}>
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

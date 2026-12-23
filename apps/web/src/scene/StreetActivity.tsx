import { useFrame } from "@react-three/fiber";
import { Anim, SnowState } from "@lansdale/shared";
import { useRef, useState } from "react";
import { Group, InstancedMesh, Object3D, Vector3 } from "three";
import type { Game } from "../game/Game";
import type { Neighbor } from "../game/visitors";
import { Adult } from "./Adult";
import type { AvatarState } from "./Avatar";

function Exhaust({home}: {home:Neighbor}) {
  const mist = useRef<InstancedMesh>(null!);
  const [puff] = useState(()=>new Object3D());
  const car = home.car!;
  useFrame(({clock}) => {
    for (let i=0;i<5;i++) {
      const t = (clock.elapsedTime*0.54+i/5)%1;
      puff.position.set(0.26*t*t,0.63*t*t,0.93*t);
      puff.scale.setScalar((0.05+0.25*t)*Math.min(1,4*(1-t),12*t));
      puff.updateMatrix();
      mist.current.setMatrixAt(i,puff.matrix);
    }
    mist.current.instanceMatrix.needsUpdate = true;
  });
  return <group position={[car.x,0.23,car.z]} rotation-y={car.hx>car.hz?-Math.PI/2:0}>
    <instancedMesh ref={mist} args={[undefined,undefined,5]} frustumCulled={false}
      position={[-0.52,0,Math.max(car.hx,car.hz)+0.05]}>
      <sphereGeometry args={[1,8,5]}/>
      <meshBasicMaterial transparent opacity={0.085} depthWrite={false} color="#f4f9ff"/>
    </instancedMesh>
  </group>;
}

export function StreetActivity({home,game}:{home:Neighbor; game:Game}) {
  const root = useRef<Group>(null!), tool = useRef<Group>(null!);
  const spray = useRef<InstancedMesh>(null!);
  const [flake] = useState(()=>new Object3D());
  const [hands] = useState(()=>({grip:new Vector3(),shaft:new Vector3(),bend:0,turn:0}));
  const [chat] = useState(()=>({gesture:0,nod:0}));
  const state = useRef<AvatarState>({anim:Anim.Idle,snow:SnowState.None,sinceHit:Infinity,sinceThrow:Infinity,aiming:false});
  useFrame(({clock},dt)=>{
    const t = clock.elapsedTime;
    const hit = (performance.now()-(game.hitAt.get(home.id)??-1e6))/1000;
    state.current.sinceHit = hit;
    const look = hit<2 ? Math.atan2(home.x-game.selfPos.x,home.z-game.selfPos.z) : home.yaw;
    const delta = look-root.current.rotation.y;
    root.current.rotation.y += Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-6*dt));
    if (home.job==="chat") {
      const phase = t/home.period*Math.PI*2+(home.partner?Math.PI:0);
      chat.gesture = Math.max(0,Math.sin(phase))*(0.76+0.24*Math.sin(5*phase));
      chat.nod = Math.max(0,-Math.sin(phase))*Math.sin(phase*6);
      state.current.chat = hit<2 ? undefined : chat;
      return;
    }
    tool.current.visible = hit>=2;
    state.current.shovel = hit>=2 ? hands : undefined;
    const sweep = Math.sin(t/home.period*Math.PI*2);
    const van = home.car!.variant!.includes("minivan");
    const y = (van?1.36:1.18)+0.035*sweep;
    hands.bend = 0.15+0.12*sweep;
    hands.turn = 0.13*sweep;
    hands.grip.set(-0.12,y,0.29+0.14*sweep);
    hands.shaft.set(-0.14,y,hands.grip.z+0.28);
    tool.current.position.copy(hands.grip);
    tool.current.rotation.y = -0.08;
    // On the return stroke the brush sheds loose powder toward the curb.
    const age = (t+0.47*home.period)%home.period;
    spray.current.visible = hit>=2 && age<0.55;
    if (spray.current.visible) {
      for (let i=0;i<12;i++) {
        const a = Math.max(0,age-i*0.009);
        flake.position.set(-0.19+0.14*Math.sin(i*4)+a*Math.cos(i)*0.4,
          (van?1.36:1.18)+a*(0.5+0.05*i)-4.9*a*a,
          1.12-a*(0.85+0.06*i));
        flake.scale.setScalar(0.019*Math.min(1,a*28,Math.max(0,1-a/0.44)));
        flake.updateMatrix();
        spray.current.setMatrixAt(i,flake.matrix);
      }
      spray.current.instanceMatrix.needsUpdate = true;
    }
  });
  return <>
    <group ref={root} position={[home.x,home.y,home.z]} rotation-y={home.yaw}>
      <Adult id={home.id} state={state}/>
      {home.car && <group rotation-y={Math.PI}><group ref={tool}>
        <mesh position-z={0.42} rotation-x={Math.PI/2}><cylinderGeometry args={[0.018,0.018,0.9,7]}/><meshStandardMaterial color="#292b32"/></mesh>
        <mesh position-z={0.86}><boxGeometry args={[0.31,0.05,0.065]}/><meshStandardMaterial color="#ac3929"/></mesh>
        <mesh position={[0,-0.06,0.86]}><boxGeometry args={[0.3,0.075,0.053]}/><meshStandardMaterial color="#22293b"/></mesh>
      </group>
      <instancedMesh ref={spray} args={[undefined,undefined,12]} visible={false} frustumCulled={false}>
        <icosahedronGeometry args={[1,0]}/><meshStandardMaterial color="#f4f9ff"/>
      </instancedMesh></group>}
    </group>
    {home.car && <Exhaust home={home}/>}
  </>;
}

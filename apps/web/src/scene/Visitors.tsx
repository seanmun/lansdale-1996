import { stStans } from "@lansdale/world";
import { Snowman } from "./Snowman";
import { Sled } from "./Sled";
import { NightStreet } from "./NightStreet";
import { DogWalkers } from "./DogWalkers";
import { Shovelers } from "./Shovelers";
import { Suspense, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Anim, SnowState } from "@lansdale/shared";
import { Group, Vector3, SRGBColorSpace } from "three";
import type { Game } from "../game/Game";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";
import { type visitors } from "../game/visitors";
import { SoloRoom } from "../net/solo";

// Draw the seams into a small texture so the ball needs just one draw call.
function Basketball() {
  const [map] = useState(()=>{
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ce5b21";
    ctx.fillRect(0,0,256,128);
    ctx.strokeStyle = "#281914";
    ctx.lineWidth = 2;
    for (let x=0;x<=256;x+=64) {
      ctx.moveTo(x,0);
      ctx.lineTo(x,128);
    }
    for (const side of [-1,1]) {
      for (let x=0;x<=256;x++) {
        const y = 64+side*(24+10*Math.cos(x*Math.PI/64));
        if (x===0) ctx.moveTo(x,y);
        else ctx.lineTo(x,y);
      }
    }
    ctx.stroke();
    return canvas;
  });
  return <mesh>
    <sphereGeometry args={[0.12,24,16]}/>
    <meshStandardMaterial><canvasTexture attach="map" args={[map]} colorSpace={SRGBColorSpace}/></meshStandardMaterial>
  </mesh>;
}

function Visitor({ game, guest }: { game: Game; guest: typeof visitors[number] }) {
  const basketball = useRef<Group>(null);
  const [hand] = useState(()=>new Vector3(-0.4,1,0.29));
  const body = useRef<Group>(null!);
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 100, sinceHit: 100, aiming: false });
  useFrame(({clock}) => {
    const dx = game.selfPos.x - guest.x, dz = game.selfPos.z - guest.z;
    const distance = Math.hypot(dx, dz);
    body.current.visible = distance < 55;
    if (!body.current.visible) return;
    const age = (performance.now() - (game.hitAt.get(guest.id) ?? -1e6)) / 1000;
    state.current.sinceHit = age;
    if (basketball.current) {
      // One ballistic arc per bounce. Keep the hand near waist height on release.
      const t = (clock.elapsedTime % 0.8)-0.4;
      const height = 0.95-4.905*t*t;
      basketball.current.position.set(-hand.x,height,-hand.z);
      basketball.current.rotation.z = clock.elapsedTime*1.6;
      hand.y = Math.max(0.88,height+0.15);
      state.current.dribble = hand;
    }
    // A short double take, even for guest models with no dedicated hit clip.
    const recoil = Math.sin(Math.min(1, age / 0.55) * Math.PI);
    body.current.rotation.set(0.24 * recoil, distance < 9 ? Math.atan2(-dx,-dz) : guest.yaw, 0.12 * recoil, "YXZ");
  });
  return <group ref={body} position={[guest.x,guest.y,guest.z]}>
    <CharacterModel character={guest.character} url={guest.url} height={1.7} faded={false} state={state} />
    {guest.character==="stine" && <group ref={basketball}>
      <Basketball/>
    </group>}
  </group>;
}

// A shot through the old rim, a bounce on the asphalt, then the other kid takes a turn.
function SchoolCourt({game, players}: {game: Game; players: typeof visitors}) {
  const root = useRef<Group>(null!), ball = useRef<Group>(null!);
  const [poses] = useState(() => players.map(() => ({current:{
    anim:Anim.Idle, snow:SnowState.None, sinceThrow:100, sinceHit:100, aiming:false,
  } as AvatarState})));
  const {x,z,height,tilt} = stStans.hoop;
  const rim = height - 0.229*Math.sin(tilt);
  useFrame(({clock}) => {
    root.current.visible = Math.hypot(game.selfPos.x-x,game.selfPos.z-z)<55;
    if (!root.current.visible) return;
    const turn = Math.floor(clock.elapsedTime/4)%2;
    const t = clock.elapsedTime%4;
    const side = turn ? 1 : -1;
    for (const [i,pose] of poses.entries()) {
      pose.current.sinceThrow = i===turn && t>=1.32 ? t-1.32 : 100;
      pose.current.aiming = i===turn && t>0.8 && t<1.32;
      pose.current.sinceHit = (performance.now()-(game.hitAt.get(players[i]!.id) ?? -1e6))/1000;
    }
    const arc = (a:number,b:number,u:number,duration:number) =>
      a+(b-a)*u + 4.905*duration*duration*u*(1-u);
    const p = ball.current.position;
    if (t<0.8) {
      p.set(side*1.9,arc(1.02,0.15,Math.min(t,0.8-t)/0.4,0.4),3.65);
    } else if (t<1.5) {
      const u=(t-0.8)/0.7;
      p.set(side*1.9,1.02+0.72*u,3.65-0.12*u);
    } else if (t<2.7) {
      const u=(t-1.5)/1.2;
      p.set(side*1.9*(1-u),arc(1.74,rim,u,1.2),3.53-3.1*u);
    } else if (t<3.24) {
      const u=(t-2.7)/0.54;
      p.set(-side*0.28*u,arc(rim,0.15,u,0.54),0.43+0.5*u);
    } else {
      const u=(t-3.24)/0.76;
      p.set(-side*(0.28+1.62*u),arc(0.15,1.02,u,0.76),0.93+2.72*u);
    }
    ball.current.rotation.x=-clock.elapsedTime*4;
  });
  return <group ref={root} position={[x,0,z]}>
    {players.map((p,i)=><group key={p.id} position={[p.x-x,0,p.z-z]} rotation-y={p.yaw}>
      <CharacterModel character={p.character} state={poses[i]!} faded={false}/>
    </group>)}
    <group ref={ball}><Basketball/></group>
  </group>;
}

export function Visitors({ game }: { game: Game }) {
  if (!(game.room instanceof SoloRoom)) return null;
  return <Neighborhood game={game} room={game.room} />;
}

function Neighborhood({game, room}: {game: Game; room: SoloRoom}) {
  const [activity, setActivity] = useState(room.activity);
  useFrame(() => {
    if (activity !== room.activity) setActivity(room.activity);
  });
  const school = activity.guests.filter(g=>g.id.startsWith("school-"));
  return <Suspense fallback={null}>
    {game.world.id === "lansdale" && <><Snowman game={game}/><Sled game={game}/><DogWalkers game={game}/><NightStreet game={game}/></>}
    {activity.neighbors.length > 0 && <Shovelers game={game} homes={activity.neighbors} />}
    {school.length===2 && <SchoolCourt game={game} players={school}/>}
    {activity.guests.filter(g=>!g.id.startsWith("school-")).map(guest => <Visitor key={guest.id} guest={guest} game={game} />)}
  </Suspense>;
}

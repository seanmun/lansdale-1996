import { runnerSurface } from "./Snow";
import { leaveTrack } from "./RunnerTracks";
import { playSchedule } from "../game/visitors";
import { stStans } from "@lansdale/world";
import { useFrame } from "@react-three/fiber";
import { daylight } from "./Sky";
import { CharacterModel } from "./CharacterModel";
import type { AvatarState } from "./Avatar";
import { Suspense, useRef, useState } from "react";
import type { Group } from "three";
import { Anim, SnowState, rideDuration, sledX, sledRuns, hill, pileHeight } from "@lansdale/shared";
import type { Game } from "../game/Game";

export function Sled({game}: {game: Game}) {
  const [active,setActive] = useState(false);
  const [school,setSchool] = useState(false);
  useFrame(() => {
    const schedule = playSchedule(daylight.minutes,daylight.elevation,daylight.weather.flakes);
    const mound = schedule.mound && Math.hypot(game.selfPos.x-stStans.mound.x, game.selfPos.z-stStans.mound.z)<42;
    if (mound !== school) setSchool(mound);
    const busy = schedule.sled && Math.hypot(game.selfPos.x+108,game.selfPos.z-hill.z)<42;
    if (busy !== active) setActive(busy);
  });
  return <>
    {sledRuns.map(run=><Run key={run.x+"/"+run.z} game={game} run={run}/>)}
    {school && <Suspense fallback={null}><HillKid game={game} mound/></Suspense>}
    {active && <Suspense fallback={null}><HillKid game={game}/></Suspense>}
  </>;
}

function Run({game,run}:{game:Game;run:typeof sledRuns[number]}) {
  const root=useRef<Group>(null!);
  const slope=game.world.boxes.find(b=>b.id===run.id);
  useFrame(()=>{
    const sled=root.current, riding=game.activeRun===run;
    const {x,z}=riding?game.selfPos:run;
    sled.visible=!!slope && Math.hypot(game.selfPos.x-x,game.selfPos.z-z)<60;
    if(!slope || !sled.visible) return;
    if(riding) leaveTrack(game,"sled-"+run.x+"/"+run.z,x,z,slope);
    const height=(d:number)=>runnerSurface(game.world,slope,x+d*run.dx,z+d*run.dz);
    sled.position.set(x,height(0),z);
    sled.rotation.set(0,-Math.atan2(run.dz,run.dx),Math.atan2(height(0.4)-height(-0.4),0.8),"YXZ");
  });
  return <group ref={root}><RunnerSled/></group>;
}

// A separate track leaves the player's sled available even mid-run.
function HillKid({game,mound=false}: {game: Game; mound?: boolean}) {
  const body = useRef<Group>(null!), sled = useRef<Group>(null!);
  const state = useRef<AvatarState>({anim:Anim.Idle,snow:SnowState.None,sinceThrow:100,sinceHit:100,aiming:false});
  const slope = game.world.boxes.find(b => b.id === (mound ? "stans-drift" : hill.id))!;
  const elapsed = useRef(0);
  useFrame((_,dt) => {
    const hour = daylight.minutes/60;
    const t = elapsed.current;
    elapsed.current += dt;
    if (elapsed.current > (hour >= 12 && hour < 16 ? 16 : 25)) elapsed.current = 0;
    const riding = t < rideDuration;
    const progress = Math.min(1,Math.max(0,(t-rideDuration-0.55)/10));
    const start = mound ? stStans.mound.x : hill.x;
    const end = mound ? start-13 : sledX(rideDuration);
    const u = riding ? (sledX(t)-hill.x)/(sledX(rideDuration)-hill.x) : 1-progress;
    const x = start+(end-start)*u;
    const z = mound ? stStans.mound.z+2 : hill.z-0.57;
    const ground = pileHeight(slope,x,z);
    if (riding) leaveTrack(game,slope.id,x,z,slope);
    const walking = progress>0 && progress<1;
    state.current.anim = walking ? Anim.Walk : Anim.Idle;
    state.current.sledding = riding;
    state.current.carrySled = !riding;
    body.current.position.set(x,ground-(riding?0.46:0),z);
    body.current.rotation.y = riding !== mound ? -Math.PI/2 : Math.PI/2;
    sled.current.position.set(x,ground+(riding?0:0.72),z-(riding?0:0.25));
    const tilt = Math.atan2(pileHeight(slope,x+0.4,z)-pileHeight(slope,x-0.4,z),0.8);
    sled.current.rotation.set(riding?0:Math.PI/2,mound ? Math.PI : 0,riding?(mound ? -tilt : tilt):0.12);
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

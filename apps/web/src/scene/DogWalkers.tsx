import { Suspense, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Group } from "three";
import { Anim, SnowState } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { sfx } from "../game/audio";
import { Adult } from "./Adult";
import type { AvatarState } from "./Avatar";
import { daylight } from "./Sky";

// Straight, unobstructed stretches between lamp posts with clearance for both dog and walker.
const walks = [
  {x:-417.3,from:748,to:782,start:10,end:17,look:6,fur:"#aa8452"}, // Main
  {x:2.4,from:-13.7,to:20.3,start:11,end:18,look:3,fur:"#553c2d"}, // Fifth
  {x:157.4,from:-13.7,to:20.3,start:12,end:17,look:10,fur:"#b37c46"}, // Sixth
  {x:216.1,from:564.2,to:598.2,start:12,end:16,look:2,fur:"#e1c596"}, // Gillinder
  {x:-342.1,from:-22.7,to:11.3,start:9,end:16,look:9,fur:"#282328"}, // Second
  {x:318.8,from:-21.9,to:12.1,start:11,end:19,look:7,fur:"#9b572a"}, // Seventh
  {x:-231.4,from:-22.7,to:11.3,start:12,end:18,look:4,fur:"#d8b192"}, // Third
  {x:-132.3, from:81, to:158, start:9, end:20, look:1, fur:"#ae6e34"},
  {x:48.5, from:44, to:87, start:12, end:16, look:8, fur:"#462f23"},
  {x:48.5, from:101, to:161, start:12, end:19, look:5, fur:"#cb9250"},
];

function Walk({game, route}: {game:Game; route:typeof walks[number]}) {
  const root = useRef<Group>(null!), dog = useRef<Group>(null!), tail = useRef<Group>(null!);
  const head = useRef<Group>(null!);
  const legs = useRef<Group>(null!);
  const state = useRef<AvatarState>({anim:Anim.Walk,snow:SnowState.None,sinceHit:Infinity,sinceThrow:Infinity,aiming:false});
  const motion = useRef({time:0, last:game.impactCount, pause:0, step:0, sniff:0, next:4+route.look%4});
  useFrame(({clock},dt) => {
    const m = motion.current;
    const now = clock.elapsedTime;
    const span = (route.to-route.from)/1.18;
    const phase = m.time % (2*(span+1.3));
    const back = phase >= span+1.3;
    const t = phase % (span+1.3);
    const turn = Math.max(0,(t-span)/1.3);
    const z = back ? route.to-1.18*Math.min(t,span) : route.from+1.18*Math.min(t,span);
    const dx = route.x-game.selfPos.x, dz = z-game.selfPos.z;
    const visible = dx*dx+dz*dz < 45*45;
    root.current.visible = visible;
    root.current.position.set(route.x,0.03,z);
    root.current.rotation.y = Math.PI*((back?0:1)+turn);
    const hit = game.lastImpact;
    if (m.last !== game.impactCount && hit && now>m.pause+2 && Math.hypot(hit.x-route.x,hit.z-z)<5) {
      m.sniff = 0;
      m.pause = now+1.8;
      sfx.bark(dx,dz,game.input.yaw);
    }
    m.last = game.impactCount;
    if (visible && now >= m.next && now >= m.pause && t < span-1) {
      m.sniff = now+2.8;
      m.next = now+15+route.look;
    }
    const stopped = now < m.pause || now < m.sniff;
    if (!stopped) m.time += dt;
    const walking = !stopped && turn===0;
    state.current.anim = walking ? Anim.Walk : Anim.Idle;
    if (!visible) return;
    if (walking && now>m.step) {
      sfx.stroll(dx,dz,game.input.yaw);
      m.step = now+0.53;
    }
    const stride = m.time*9.6;
    dog.current.position.y = walking ? 0.015*Math.sin(stride*2) : 0;
    const remaining = m.sniff-now;
    const dip = Math.max(0,Math.min(1,remaining*2,(2.8-remaining)*2));
    head.current.rotation.x = -dip*(1.36+0.05*Math.sin(now*11));
    dog.current.rotation.y = now<m.pause ? 0.55 : (back?-1:1)*dip*(0.72+0.12*Math.sin(now*4));
    tail.current.rotation.y = 0.38*Math.sin(now*(stopped?15:8));
    legs.current.children.forEach((leg,i) => {
      leg.rotation.x = walking ? (i===0||i===3 ? 1:-1)*0.62*Math.sin(stride) : 0;
    });
  });
  const fur = route.fur;
  return <group ref={root} visible={false}>
    <Adult id={route.look} state={state} />
    <mesh position={[0.39,0.755,-0.5]} rotation-x={1.26}>
      <cylinderGeometry args={[0.009,0.009,1.08,5]}/><meshStandardMaterial color="#93212a"/>
    </mesh>
    <group ref={dog} position={[0.4,0,-0.78]}>
      <mesh position-y={0.4} scale={[0.145,0.17,0.35]}><sphereGeometry args={[1,12,8]}/><meshStandardMaterial color={fur}/></mesh>
      <group ref={head} position={[0,0.4,-0.15]}><group position={[0,-0.4,0.15]}>
      <mesh position={[0,0.51,-0.245]} rotation-x={-0.5}><cylinderGeometry args={[0.11,0.145,0.25,10]}/><meshStandardMaterial color={fur}/></mesh>
      <mesh position={[0,0.58,-0.28]} rotation-x={-0.5}><cylinderGeometry args={[0.128,0.13,0.05,10]}/><meshStandardMaterial color="#b22c28"/></mesh>
      <mesh position={[0,0.68,-0.32]} scale={[0.135,0.14,0.15]}><sphereGeometry args={[1,12,8]}/><meshStandardMaterial color={fur}/></mesh>
      <mesh position={[0,0.64,-0.45]} scale={[0.09,0.075,0.14]}><sphereGeometry args={[1,10,8]}/><meshStandardMaterial color="#dcb684"/></mesh>
      <mesh position={[0,0.66,-0.58]}><sphereGeometry args={[0.042,8,6]}/><meshStandardMaterial color="#1a1513"/></mesh>
      {[-1,1].map(s => <group key={s}>
        <mesh position={[0.128*s,0.65,-0.29]} scale={[0.046,0.13,0.081]}><sphereGeometry args={[1,8,6]}/><meshStandardMaterial color="#502f22"/></mesh>
        <mesh position={[0.08*s,0.705,-0.434]}><sphereGeometry args={[0.019,8,6]}/><meshStandardMaterial color="#181414"/></mesh>
      </group>)}
      </group></group>
      <group ref={legs}>{[-1,1].flatMap(s => [-1,1].map(f => <group key={s+":"+f} position={[0.082*s,0.36,0.207*f]}>
        <mesh position-y={-0.15}><cylinderGeometry args={[0.062,0.036,0.3,7]}/><meshStandardMaterial color={fur}/></mesh>
        <mesh position={[0,0.045-0.36,-0.02]} scale={[0.05,0.045,0.077]}><sphereGeometry args={[1,8,6]}/><meshStandardMaterial color="#e4cc99"/></mesh>
      </group>))}</group>
      <group ref={tail} position={[0,0.44,0.26]}>
        <mesh position={[0,0.09,0.145]} rotation-x={1.05}><cylinderGeometry args={[0.022,0.052,0.36,7]}/><meshStandardMaterial color={fur}/></mesh>
      </group>
    </group>
  </group>;
}

export function DogWalkers({game}:{game:Game}) {
  const [mask,setMask] = useState(0);
  const next = useRef(0);
  useFrame(({clock}) => {
    if (clock.elapsedTime<next.current) return;
    next.current = clock.elapsedTime+1;
    const hour = daylight.minutes/60;
    let active = 0;
    walks.forEach((r,i) => {
      const {x,z} = game.selfPos;
      if (hour>=r.start && hour<r.end && Math.abs(r.x-x)<50 && z>r.from-50 && z<r.to+50) active |= 1<<i;
    });
    if (active!==mask) setMask(active);
  });
  return <Suspense fallback={null}>{walks.map((route,i) => mask & (1<<i) ? <Walk key={i} route={route} game={game}/> : null)}</Suspense>;
}

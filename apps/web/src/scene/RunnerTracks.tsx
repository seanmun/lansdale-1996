import { runnerSurface } from "./Snow";
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { INTERP_DELAY_MS, PLOW, type WorldBox } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { daylight } from "./Sky";

export function bladePass(game:Game) {
  const centers=game.plows.flatMap(p=>{
    const pose={x:0,y:0,z:0,yaw:0};
    return p.buffer.sample(performance.now()-INTERP_DELAY_MS,pose)?[pose]:[];
  });
  return (x:number,z:number)=>centers.some(p=>(x-p.x)**2+(z-p.z)**2<(PLOW.blade/2)**2);
}

type End = {x:number; z:number};
type Track = {previous:Map<string,End>; geometry:THREE.BufferGeometry; next:number; age:number; stamp:Float32Array};
const live = new WeakMap<Game,Track>();
const limit = 4096;

// Split long frames into short sections so the two runners follow the hill.
export function leaveTrack(game:Game, id:string, x:number,z:number, slope?:WorldBox) {
  const t=live.get(game);
  if (!t) return;
  const prev=t.previous.get(id);
  if (!prev || Math.hypot(x-prev.x,z-prev.z)>4 || Math.hypot(x-game.selfPos.x,z-game.selfPos.z)>64) {
    t.previous.set(id,{x,z});
    return;
  }
  const dx=x-prev.x, dz=z-prev.z, distance=Math.hypot(dx,dz);
  if (distance<(slope?0.17:0.55)) return;
  const {position,uv}=t.geometry.attributes;
  const steps=Math.ceil(distance/(slope?0.28:0.72));
  const width=slope?0.33:0.61;
  for(let i=0;i<steps;i++){
    const start=t.next++%limit;
    t.stamp[start]=t.age;
    for(let k=0;k<4;k++){
      const side=k%2===0?-width:width;
      const f=(i+(k<2?0:1))/steps;
      const px=prev.x+dx*f+side*dz/distance, pz=prev.z+dz*f-side*dx/distance;
      position!.setXYZ(start*4+k,px,slope?runnerSurface(game.world,slope,px,pz)+0.016:0.017,pz);
      uv!.setXY(start*4+k,(slope?0:0.5)+(k%2)*0.496,k<2?0:1);
    }
  }
  t.geometry.setDrawRange(0,6*Math.min(limit,t.next));
  position!.needsUpdate=uv!.needsUpdate=true;
  prev.x=x; prev.z=z;
}

export function RunnerTracks({game}:{game:Game}){
  const track=useMemo(()=>{
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(limit*12),3));
    geometry.setAttribute("color",new THREE.BufferAttribute(new Float32Array(limit*16),4));
    geometry.setAttribute("uv",new THREE.BufferAttribute(new Float32Array(limit*8),2));
    const index=[];
    for(let i=0;i<limit*4;i+=4) index.push(i,i+1,i+2,i+1,i+3,i+2);
    geometry.setIndex(index);
    geometry.setDrawRange(0,0);
    const c=document.createElement("canvas");
    c.width=256;c.height=128;
    const ctx=c.getContext("2d")!;
    ctx.fillStyle="#fff";
    for(const x of [18,104,137,240]) ctx.fillRect(x,0,7,128);
    for(let y=0;y<128;y+=32){
      for(const x of [162,191]) ctx.fillRect(x,y,26,10);
      ctx.fillRect(188,y+7,8,10);
    }
    return {geometry,map:new THREE.CanvasTexture(c),stamp:new Float32Array(limit),previous:new Map<string,End>(),age:0,next:0,check:0};
  },[]);
  useEffect(()=>{
    live.set(game,track);
    return ()=>{live.delete(game);track.map.dispose();track.geometry.dispose();};
  },[game,track]);
  useFrame((_,dt)=>{
    track.age+=dt*(0.38+daylight.weather.flakes*1.25);
    if(track.age<track.check) return;
    track.check=track.age+0.23;
    const swept=bladePass(game);
    const {position,color}=track.geometry.attributes;
    for(let i=0;i<Math.min(limit,track.next);i++){
      if(track.stamp[i]===-1000 && color!.getW(4*i)===0) continue;
      const x=position!.getX(4*i), z=position!.getZ(4*i);
      if(position!.getY(4*i)<0.02 && swept(x,z)) track.stamp[i]=-1000;
      const alpha=Math.max(0,0.48*(1-(track.age-track.stamp[i]!)/179));
      for(let k=0;k<4;k++) color!.setXYZW(i*4+k,1,1,1,alpha);
    }
    color!.needsUpdate=true;
  });
  return <mesh geometry={track.geometry} frustumCulled={false}>
    <meshBasicMaterial map={track.map} color="#435775" side={THREE.DoubleSide} vertexColors transparent depthWrite={false}/>
  </mesh>;
}

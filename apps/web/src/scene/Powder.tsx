import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { InstancedMesh, Object3D } from "three";
import { isOnStreet } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { daylight } from "./Sky";
import { light } from "./renderQuality";

// Track nearby non-player models in the same particle batch. Player avatars
// have their own richer trail, including the first-person headset effect.
const mouths = new Map<Object3D, () => boolean>();
export function registerBreath(head:Object3D, running:()=>boolean) {
  mouths.set(head,running);
  return () => { mouths.delete(head); };
}

function inScene(head:Object3D, scene:Object3D) {
  for (let node:Object3D|null=head; node; node=node.parent) {
    if (!node.visible) return false;
    if (node===scene) return true;
  }
  return false;
}

// Short-lived wisps share a single draw call. Positions stay in the world as
// the player moves past them. Only search for a new source between gusts.
export function Powder({game}: {game:Game}) {
  const mesh = useRef<InstancedMesh>(null!);
  const state = useMemo(()=>({
    sprite:new Object3D(),
    sites:game.world.boxes.filter(b=>b.kind==="tree" || b.kind==="house"),
    next:1, count:0,
    events:Array.from({length:4},()=>({born:-10,x:0,y:0,z:0,kind:"",side:1}))
  }),[game.world]);
  const pieces = light ? 8 : 16;
  useFrame(({clock,camera,scene})=>{
    const t=clock.elapsedTime, wind=daylight.weather.wind;
    const {sprite,events,sites}=state;
    const p=game.selfPos;
    if (t>=state.next) {
      state.next=t+1.7/Math.max(0.5,wind);
      const event=events[state.count%events.length]!;
      const phase=state.count++%6;
      if (phase===2 || phase===5) {
        const tree=phase===2;
        let best=28;
        for (const b of sites) {
          if ((b.kind==="tree")!==tree) continue;
          const side=p.z<b.z ? -1 : 1;
          const x=b.x+(tree ? 0.68 : b.hx+0.85);
          const z=b.z+side*(tree ? 0.42 : b.hz+0.9);
          const distance=Math.hypot(x-p.x,z-p.z);
          if (distance>best || distance<2) continue;
          best=distance;
          Object.assign(event,{born:t,x,z,side,y:tree ? b.hy*1.45 : 0.3,kind:b.kind});
        }
      } else if(wind>0.65) {
        for(let k=0;k<12;k++){
          const x=p.x+Math.random()*26-16, z=p.z+Math.random()*28-14;
          if(!isOnStreet(game.world,x,z)) continue;
          Object.assign(event,{born:t,x,z,y:0.12,kind:"street"});
          break;
        }
      }
    }
    camera.getWorldQuaternion(sprite.quaternion);
    let count=0;
    for(const e of events) {
      const age=t-e.born;
      if(age>3) continue;
      for(let i=0;i<pieces;i++) {
        const a=age-i/pieces*0.63;
        if(a<=0 || a>2.25) continue;
        const spin=a*3+i*0.22;
        let x=e.x+wind*a*(1.6+0.42*Math.sin(i)), y=e.y, z=e.z;
        if(e.kind==="tree") {
          const fall=Math.sqrt(e.y/4.4);
          y=Math.max(0.23,e.y-4.4*a*a);
          if(a>fall+0.48) continue;
          x=e.x+wind*a*0.43+0.27*Math.sin(i);
          z+=0.31*Math.cos(i);
        } else if(e.kind==="house") {
          x=e.x+Math.sin(spin)*0.72+wind*a*0.32;
          z+=e.side*Math.cos(spin)*0.8;
          y+=0.8*a;
        } else {
          y+=0.14*(1+Math.sin(spin));
          z+=0.65*Math.cos(i*2.4)+0.26*a;
        }
        const size=Math.sin(a*Math.PI/2.25)*(e.kind==="street"?1.48:0.74);
        sprite.position.set(x,y,z);
        sprite.scale.set(size,size*(e.kind==="street"?0.28:1),1);
        sprite.updateMatrix();
        mesh.current.setMatrixAt(count++,sprite.matrix);
      }
    }
    for (const [head,running] of mouths) {
      if (count>=4*pieces+16) break;
      const cycle=running()?1.08:2.87;
      const a=(t+head.id*0.37)%cycle;
      if (a>0.96 || !inScene(head,scene)) continue;
      sprite.position.setFromMatrixPosition(head.matrixWorld);
      if (sprite.position.distanceToSquared(p)>18*18) continue;
      const facing=head.matrixWorld.elements;
      const size=0.42*Math.sin(a*3.25);
      const forward=(0.14+a*0.29)/Math.max(0.001,Math.hypot(facing[8],facing[10]));
      sprite.position.x+=facing[8]*forward+wind*a*a*0.24;
      sprite.position.z+=facing[10]*forward;
      sprite.position.y+=0.03+a*0.22;
      sprite.scale.set(size,size*0.77,1);
      sprite.updateMatrix();
      mesh.current.setMatrixAt(count++,sprite.matrix);
    }
    mesh.current.count=count;
    if(count) mesh.current.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh ref={mesh} args={[undefined,undefined,4*pieces+16]} frustumCulled={false}>
    <planeGeometry/>
    <shaderMaterial transparent depthWrite={false}
      vertexShader={`varying vec2 coords;
        void main(){coords=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`}
      fragmentShader={`varying vec2 coords;
        void main(){gl_FragColor=vec4(.84,.91,1.,.21*(1.-smoothstep(.0,.5,length(coords-.5))));}`}/>
  </instancedMesh>;
}

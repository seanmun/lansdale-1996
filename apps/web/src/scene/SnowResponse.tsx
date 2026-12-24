import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { boxesAt, boxesIn, settledSnow, type ImpactEvent, type WorldBox } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { sfx } from "../game/audio";

type Point={x:number;y:number;z:number};
type Drop=Point & {start:number; size:number; ice:boolean; vx:number;vz:number};
type Mark=Point & {until:number;alongX:boolean};
const queues=new WeakMap<Game,ImpactEvent[]>();
export function snowHit(game:Game,event:ImpactEvent){
  if(event.kind!=="object") return;
  const queue=queues.get(game)??[];
  if(queue.length<64) queue.push(event);
  queues.set(game,queue);
}
const eaves=new WeakMap<Game,Mark[]>();
type Part={start:number;count:number;center:Point;original?:Float32Array};
export function updateEaves(game:Game,g:THREE.BufferGeometry|null,time:number){
  const parts:Part[]|undefined=g?.userData.loose;
  const hits=eaves.get(game);
  if(!parts || !hits) return;
  const attr=g!.getAttribute("position") as THREE.BufferAttribute;
  for(const part of parts){
    const {x,y,z}=part.center;
    const gone=hits.some(h=>h.until>time && Math.abs(y-h.y)<1 && (x-h.x)**2+(z-h.z)**2<1.2);
    if(gone===!!part.original) continue;
    const offset=part.start*3, length=part.count*3;
    const array=attr.array as Float32Array;
    if(gone){
      part.original=array.slice(offset,offset+length);
      array.fill(0,offset,offset+length);
    }else{
      array.set(part.original!,offset);
      delete part.original;
    }
    attr.needsUpdate=true;
  }
}

export function SnowResponse({game}:{game:Game}){
  const snow=useRef<THREE.InstancedMesh>(null!), ice=useRef<THREE.InstancedMesh>(null!);
  const state=useMemo(()=>({
    drops:[] as Drop[], marks:[] as Mark[], missing:new Map<string,number>(),
    near:[] as WorldBox[],next:0,bark:0,alarm:0,obj:new THREE.Object3D()
  }),[game]);
  useFrame(({clock})=>{
    const now=clock.elapsedTime,p=game.selfPos,s=state, obj=s.obj;
    const depth=settledSnow(game.serverTick(performance.now()));
    if(now>=s.next){
      s.next=now+0.45;
      s.near=boxesIn(game.world,p.x-38,p.x+38,p.z-38,p.z+38).filter(b=>b.kind==="fence" || b.variant?.startsWith("parked-"));
      for(const [key,until] of s.missing) if(now>=until) s.missing.delete(key);
      const hits=eaves.get(game);
      if(hits) eaves.set(game,hits.filter(h=>h.until>now));
    }
    let n=0,k=0;
    function place(x:number,y:number,z:number,a:number,b:number,c:number,shard=false){
      const mesh=shard?ice.current:snow.current;
      if((shard?k:n)>=mesh.instanceMatrix.count) return;
      obj.position.set(x,y,z);
      obj.scale.set(a,b,c);
      obj.rotation.set(shard?now*6:0,0,shard?x:0);
      obj.updateMatrix();
      mesh.setMatrixAt(shard?k++:n++,obj.matrix);
    }
    function shed(x:number,y:number,z:number,width:number,amount:number,icy=false){
      sfx.stroll(x-p.x,z-p.z,game.input.yaw);
      for(let i=0;i<amount && s.drops.length<320;i++){
        const theta=Math.random()*Math.PI*2, r=Math.random()*width;
        s.drops.push({x:x+r*Math.cos(theta),y:y+Math.random()*0.21,z:z+r*Math.sin(theta),
          vx:Math.cos(theta)*0.75,vz:Math.sin(theta)*0.75,size:0.025+Math.random()*0.074,
          start:now+Math.random()*0.13,ice:icy && i%5===0});
      }
    }
    const events=queues.get(game)??[];
    for(const h of events){
      const {x,y,z}=h,dist=Math.hypot(x-p.x,z-p.z);
      if(dist>50) continue;
      const b=boxesAt(game.world,x,z).find(b=>b.id===h.target);
      if(!b) continue;
      if(b.kind==="tree" && b.variant!=="bare") shed(b.x,Math.max(y,b.y+b.hy*0.55),b.z,1.55,70);
      else if(b.variant?.startsWith("porch-") && y>b.y+b.hy+1.7){
        const hits=eaves.get(game)??[];
        if(hits.some(m=>(m.x-x)**2+(m.z-z)**2<0.6)) continue;
        hits.push({x,y,z,until:now+65,alongX:false});
        eaves.set(game,hits);
        shed(x,y,z,0.65,42,true);
        sfx.shatter(dist);
      }else if(b.kind==="house" || b.kind==="building"){
        const alongX=Math.abs(Math.abs(x-b.x)-b.hx)>Math.abs(Math.abs(z-b.z)-b.hz);
        s.marks.push({x:alongX?x:b.x+Math.sign(x-b.x)*b.hx,y,z:alongX?b.z+Math.sign(z-b.z)*b.hz:z,alongX,until:now+48});
        if(s.marks.length>80) s.marks.shift();
      }else if(b.variant?.startsWith("parked-") && now>s.alarm && Math.random()<0.32){
        sfx.honk(dist);
        s.alarm=now+7;
      }
    }
    const players=[p,...Array.from(game.remotes.values(),r=>r.view)];
    for(const b of s.near){
      const {x,z,hx,hz}=b,y=b.y+b.hy,alongX=hx>hz;
      if(b.kind!=="fence"){
        const sedan=b.variant?.includes("sedan"), van=b.variant?.includes("minivan");
        const a=van?1.58:1.79,c=sedan?1.25:0.27;
        const l=Math.max(hx,hz)-(a+c)/2,w=Math.min(hx,hz)-0.09;
        const offset=(a-c)/2*(/[nw]$/.test(b.variant!)?1:-1);
        if(depth>0.01) place(x+(alongX?offset:0),y+depth*0.032,z+(alongX?0:offset),alongX?l:w,depth*0.135,alongX?w:l);
        continue;
      }
      if(b.variant?.endsWith("-part")) continue;
      const half=Math.max(hx,hz),count=Math.ceil(half*2/1.25),r=half/count;
      const w=b.variant==="chainlink"?0.064:Math.min(hx,hz)+0.035;
      for(let i=0;i<count;i++){
        const t=(2*i+1)*r-half,X=x+(alongX?t:0),Z=z+(alongX?0:t),id=b.id+"/"+i;
        const touching=(q:Point)=>Math.abs(q.x-X)<(alongX?r:w)+0.42 && Math.abs(q.z-Z)<(alongX?w:r)+0.42;
        if(players.some(q=>q.y<=y+0.16 && q.y+1.65>b.y-b.hy && touching(q)) || events.some(e=>e.target===b.id && touching(e))){
          if(!s.missing.has(id)){
            shed(X,y,Z,0.37,22);
            if(now>s.bark && Math.random()<0.12){sfx.bark(X-p.x,Z-p.z,game.input.yaw);s.bark=now+35;}
          }
          s.missing.set(id,now+45);
        }
        const f=Math.min(1,1-((s.missing.get(id)??now)-now)/45);
        if(f>0.02) place(X,y+0.018,Z,alongX?r*1.18:w,(0.048+0.015*Math.sin(X+Z))*f,alongX?w:r*1.18);
      }
    }
    events.length=0;
    for(const m of s.marks) if(m.until>now){
      const r=Math.min(0.165,(m.until-now)*0.02);
      place(m.x,m.y,m.z,m.alongX?r:0.046,r*0.88,m.alongX?0.046:r);
    }
    for(let i=s.drops.length-1;i>=0;i--){
      const d=s.drops[i]!,t=now-d.start,y=d.y-4.9*t*t;
      if(y<0 || t>1.8){s.drops.splice(i,1);continue;}
      if(t<0) continue;
      const r=d.size*Math.min(1,y*3);
      place(d.x+d.vx*t,y,d.z+d.vz*t,d.ice?0.027:r,d.ice?0.24:r,d.ice?0.027:r,d.ice);
    }
    snow.current.count=n;ice.current.count=k;
    snow.current.instanceMatrix.needsUpdate=true;
    ice.current.instanceMatrix.needsUpdate=true;
  });
  return <>
    <instancedMesh ref={snow} args={[undefined,undefined,1536]} frustumCulled={false}>
      <sphereGeometry args={[1,8,5]}/><meshLambertMaterial color="#eff6ff"/>
    </instancedMesh>
    <instancedMesh ref={ice} args={[undefined,undefined,64]} frustumCulled={false}>
      <coneGeometry args={[1,1,5]}/><meshLambertMaterial color="#badced"/>
    </instancedMesh>
  </>;
}

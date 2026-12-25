import { boxesIn, type Rect, type WorldManifest, type WorldBox } from "@lansdale/shared";

// Distances from the rear wall. Keep enough room to run between neighbouring props.
const plans=[
  ["wood",1.7,0.86,1.05],["grill",1.25,0.94,1.23],["hoop",1.45,0.28,3.86],
  ["swing",3.1,1.85,2.18],["pitch",1.58,0.51,1.82],["line",4,0.12,1.95],
  ["pool",4.6,4.6,1.24]
] as const;
export function backyards(world:WorldManifest, reserved:Rect){
  const added:WorldBox[]=[];
  const paths=[reserved,...world.roads,...world.sidewalks,...world.paved??[]];
  for(const h of world.boxes){
    if(h.kind!=="house" || !/^b\d+$/.test(h.id) || !h.address || !/^(porched|front|row)/.test(h.variant??"")) continue;
    const face=h.variant!.slice(-1);
    if(!"nsew".includes(face)) continue;
    const seed=(Number(h.id.slice(1))*2654435761)>>>0;
    const side=face==="w" || face==="e", sign=face==="n" || face==="w"?1:-1;
    const half=side?h.hz:h.hx,deep=side?h.hx:h.hz;
    function put(key:string,u:number,v:number,w:number,d:number,height:number){
      const x=h.x+(side?sign*(deep+v):u),z=h.z+(side?u:sign*(deep+v));
      const hx=(side?d:w)/2,hz=(side?w:d)/2;
      const left=x-hx-0.45,right=x+hx+0.45,low=z-hz-0.45,high=z+hz+0.45;
      if(left<world.bounds.minX || right>world.bounds.maxX || low<world.bounds.minZ || high>world.bounds.maxZ ||
        paths.some(r=>r.minX<right && r.maxX>left && r.minZ<high && r.maxZ>low)) return;
      const overlap=(b:WorldBox)=>b!==h && Math.abs(b.x-x)<hx+b.hx+0.87 && Math.abs(b.z-z)<hz+b.hz+0.87;
      if(boxesIn(world,left,right,low,high).some(overlap) || added.some(overlap)) return;
      const fence=key==="fence";
      const box:WorldBox={id:h.id+"-yard-"+key,kind:fence?"fence":"prop",variant:fence?"chainlink":"backyard-"+key+"-"+face,
        x,y:height/2,z,hx,hy:height/2,hz};
      if(key==="line" || key==="swing" || key==="hoop"){
        // The space beneath the beam stays open. Only posts block movement.
        const offset=key==="hoop"?0:w/2-0.05;
        for(const dir of offset?[-1,1]:[1]) added.push({...box,id:box.id+dir,
          x:x+(side?0:dir*offset),z:z+(side?dir*offset:0),hx:0.065,hz:0.065,
          variant:dir===1?box.variant:"yard"});
      }else added.push(box);
    }
    const [kind,w,d,height]=plans[seed%plans.length]!;
    const hand=seed&8?1:-1;
    if(seed%10<7) put(kind,hand*Math.max(0,half-w/2-0.85),kind==="wood" || kind==="grill"?d/2+0.06:3.7+d/2,w,d,height);
    if(seed%4===0 && h.id!=="b0280") put("fence",-hand*half,3.95,0.11,5.2,1.17);
  }
  return added;
}

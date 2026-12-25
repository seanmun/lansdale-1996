import * as THREE from "three";
import { daylight } from "./Sky";

interface Batch {
  add(shape: THREE.BufferGeometry, color: string, x: number,y: number,z: number,
      sx: number,sy: number,sz: number,rx?: number,ry?: number,rz?: number): void;
}

const cube = new THREE.BoxGeometry();
const ball = new THREE.SphereGeometry(1,12,8);
const drum = new THREE.CylinderGeometry(1,1,1,16);
const pine = new THREE.ConeGeometry(1,1,5);
const shade = new THREE.CylinderGeometry(.19,.32,.38,24);

// The front wall is at x=-116. The brick house starts just behind the porch.
export function furnishPorch(batch: Batch, bay: number, side: number) {
  const wood="#754027", dark="#38201b", brass="#cea054";
  const place = (shape: THREE.BufferGeometry, color:string, right:number,up:number,depth:number,
                 width:number,height:number,length:number,tilt=0) =>
    batch.add(shape,color,-116+depth,up,bay-side*right,length,height,width,tilt*side);
  const box = (c:string,r:number,y:number,d:number,w:number,h:number,l:number) =>
    place(cube,c,r,y,d,w,h,l);
  const wall=side<0?"#d2ab78":"#87a296";
  box(wall,0,3.1,2.04,3.26,2.7,.06);
  box("#f6deb8",0,4.34,1.05,3.18,.08,1.96);
  box(wood,0,1.8,1.05,3.18,.08,1.96);
  for(const edge of [-1,1]){
    box(wall,edge*1.54,3.1,1.055,.042,2.6,1.97);
    // Overlapping pleats hang in front of everything but the sill.
    for(let i=0;i<7;i++){
      const r=edge*(1.46-i*.058);
      place(drum,side<0?"#9d4431":"#376759",r,3.16,.12+.036*(i%2),.055,1.84,.055);
    }
  }
  box(wood,0,2.54,1.99,3.16,.055,.07);
  // Small framed mountain print between the shelf and door.
  box(wood,.01,3.47,1.97,.55,.42,.052);
  box("#f0dbae",.01,3.47,1.937,.51,.38,.02);
  box("#65839b",.01,3.47,1.921,.43,.29,.015);
  box("#ede7d1",.01,3.38,1.911,.43,.10,.01);
  for(let i=0;i<3;i++)place(pine,"#234641",-.115+i*.11,3.44,1.9,.069,.24-.045*i,.009);
  // A recessed doorway with moulding catches the lamp light.
  box("#41302b",.78,2.9,1.99,.91,2.1,.06);
  for(const r of [.325,1.235]) box("#efcf98",r,2.9,1.94,.075,2.16,.085);
  box("#efcf98",.78,3.97,1.94,1.0,.09,.085);
  box("#825439",.97,2.9,1.93,.42,2.04,.04);
  for(const y of [2.43,3.36]) box("#6c3f2a",.97,y,1.90,.32,.72,.03);
  place(ball,brass,.825,2.84,1.86,.044,.044,.044);

  box(dark,-.82,2.87,1.94,1.03,2.04,.08);
  for(const r of [-1.33,-.31]) box(wood,r,2.87,1.78,.055,2.04,.36);
  const colors=["#742625","#dbad66","#335653","#562736","#979663","#344163"];
  for(let row=0;row<5;row++){
    const y=2.27+row*.4;
    box(wood,-.82,y,1.78,1.12,.045,.4);
    if(row===4)break;
    for(let i=0;i<11;i++){
      const r=-1.243+i*.082, h=.22+.023*((i*7+row)%6);
      box(colors[(i*5+row*3)%6]!,r,y+.022+h/2,1.76,.076,h,.24);
      if(i%3===0)box(brass,r,y+.09,1.633,.07,.018,.012);
    }
  }
  // Lamp, turned base, side table and stacked books.
  const x=.34;
  place(drum,wood,x,2.73,1.17,.43,.075,.43);
  place(drum,dark,x,2.25,1.17,.09,.92,.09);
  place(drum,brass,x,2.79,1.17,.137,.041,.137);
  place(ball,side<0?"#34766b":"#6e3b2d",x,2.95,1.17,.129,.18,.129);
  place(drum,brass,x,3.14,1.17,.021,.21,.021);
  place(shade,"#ffda8a",x,3.36,1.17,1,1,1);
  for(const [y,r] of [[3.17,.321],[3.55,.192]] as const)
    place(drum,brass,x,y,1.17,r,.017,r);
  for(let i=0;i<3;i++)box(colors[i]!,x-.25,2.79+i*.049,1.11,.17,.045,.23);
  // A real sill and candle, well in front of the table.
  box("#ebd9ba",0,2.336,.16,3.18,.055,.38);
  place(drum,brass,-.36,2.397,.16,.105,.066,.105);
  place(drum,"#ffdda3",-.36,2.60,.16,.036,.34,.036);
  place(ball,"#fff19f",-.36,2.82,.16,.022,.056,.022,.12);
}

// Bake illumination into the surface shader instead of adding point lights
// that would affect every mesh on the block.
export function porchMaterial() {
  const mat=new THREE.MeshBasicMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uBedtime={get value(){return daylight.bedtime;}};
    shader.uniforms.uDay={get value(){return 1-daylight.night;}};
    shader.uniforms.uTime={get value(){return performance.now()/1000;}};
    shader.uniforms.uTv={get value(){return daylight.tvNight?1:0;}};
    shader.vertexShader="attribute vec2 bedtime; varying vec2 schedule; varying vec3 roomPos,roomNormal;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      schedule=bedtime; roomPos=position; roomNormal=normal;
    `);
    shader.fragmentShader="uniform float uBedtime,uDay,uTime,uTv; varying vec2 schedule; varying vec3 roomPos,roomNormal;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float side=sign(roomPos.z-50.);
      vec3 p=vec3((50.+side*3.55-roomPos.z)*side,roomPos.y,roomPos.x+116.);
      vec3 n=normalize(vec3(-side*roomNormal.z,roomNormal.y,roomNormal.x));
      float onNow=step(uBedtime+.5,schedule.x);
      float tv=uTv*(1.-onNow)*step(uBedtime+.5,schedule.y);
      vec3 lamp=vec3(.34,3.36,1.17)-p;
      vec3 candle=vec3(-.36,2.82,.16)-p;
      float flame=length(candle);
      float falloff=(.28+.72*max(0.,dot(n,normalize(lamp))))/(.32+dot(lamp,lamp));
      float flicker=.97+.03*sin(uTime*9.);
      vec3 light=vec3(.065,.084,.13)+uDay*(.28+.26*max(-n.z,0.));
      light+=onNow*vec3(1.,.76,.48)*(.34+falloff+.08*flicker/(.04+flame*flame));
      light+=tv*vec3(.09,.24,.56)*(.85+.12*sin(4.*uTime));
      float pass=mod(uTime+side*11.,49.)*.46-2.;
      vec2 q=p.xy-vec2(pass,3.1);
      float shadow=min(length(q)-.14,length((q+vec2(0.,.55))*vec2(1.,.5))-.24);
      if(p.z>1.85)light*=1.-.64*(1.-smoothstep(-.02,.055,shadow))*onNow*(1.-uDay);
      outgoingLight=diffuseColor.rgb*light;
      if(abs(lamp.y)<.19 && length(lamp.xz)<.322)
        outgoingLight+=onNow*vec3(1.32,.78,.32)*(.82+.18*cos(atan(lamp.x,lamp.z)*24.));
      if(flame<.058 && p.y>2.765) {
        if(onNow<.5)discard;
        outgoingLight=vec3(3.,1.7,.5)*flicker;
      }
      #include <opaque_fragment>
    `);
  };
  return mat;
}

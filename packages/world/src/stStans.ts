import type { WorldBox, WorldManifest } from "@lansdale/shared";

// Reconstruct the campus around the generated b0987 footprint and existing drives.
const hoop = { x:-340, z:906, height:11*0.3048, tilt:0.105 };
export const stStans = { hoop, start:{x:hoop.x,z:hoop.z+7}, mound:{x:-329,z:952} };
const boxes: WorldBox[] = [];
function block(id:string,variant:string,x:number,z:number,w:number,d:number,h:number,base=0) {
  boxes.push({id:"stans-"+id,kind:variant==="parish"?"building":"prop",variant,
    x,z,y:base+h/2,hx:w/2,hz:d/2,hy:h/2});
}
// Main Street faces west. The classroom block looks east over the schoolyard.
block("school","school-wing",-357,904.5,14,62,9.1);
block("entry","school-wing",-369,904.5,10,12,8.25);
block("left","school-wing",-368,886,8,25,4.5);
block("right","school-wing",-368,923,8,25,4.5);
block("lettering","school-wing",-348.8,915,2.4,9,9.65);
block("marquee","parish-sign",-395,898.8,0.46,5.5,2.3);
for (const z of [891,900.8,909.8,918]) {
  boxes.push({id:"stans-oak-"+z,kind:"tree",variant:"bare",x:-388+Math.sin(z)*2,z,y:4,hx:0.31,hy:4,hz:0.31});
}
block("gym","parish",-337,889,26,27,8.3);
block("convent","parish",-333,979,23,15,8);
block("church","parish",-380,980.5,33,15,10);
block("tower","parish",-393,968.5,6,9,18);
block("post","timber-hoop",hoop.x,hoop.z-0.85,0.2,0.2,4.24);
block("board","backboard",hoop.x,hoop.z,1.83,0.1,1.15,hoop.height-0.31);
block("drift","snowpile",stStans.mound.x,stStans.mound.z,16,13,3.7);
block("apron","snowpile",-334,948,11,8,1.7);

// Low overlapping windrows from successive passes. Leave breaks at the
// gym and classroom doors, the Main Street drive and the east alley turn.
function windrow(side:"n"|"e"|"s"|"w", x:number,z:number,length:number,width:number,height:number) {
  const across = side==="n" || side==="s";
  block(`lot-${side}-${x}-${z}`,"snowpile",x,z,across?length:width,across?width:length,height);
}
windrow("n",-346.2,903.18,6.6,1.05,0.36);
windrow("n",-330.8,903.25,5.2,1.2,0.48);
windrow("n",-325.5,903.5,6.9,1.55,0.66);

windrow("w",-349.1,907.3,5.2,1.4,0.48);
windrow("w",-346.9,914.5,7.3,1.15,0.39);
windrow("w",-349.2,925,6,1.1,0.32);
windrow("w",-348.95,931.8,8.6,1.65,0.6);
windrow("w",-349.5,951.8,7,2.2,0.82);
windrow("w",-349.3,959.5,10.1,2.65,1.12);

// Cast snow just beyond the alley so the travel lane stays open.
windrow("e",-315.35,908.5,10.7,1.65,0.61);
windrow("e",-315.6,918.1,10.2,2,0.83);
windrow("e",-315.9,928.6,13.2,1.95,0.69);
windrow("e",-315.8,939.7,10.9,2.45,1.09);
windrow("e",-316.7,955.2,7.6,3.2,1.32);
windrow("e",-320.4,961.6,8.5,3.5,1.5);

windrow("s",-345.6,965.4,8.6,2.1,0.76);
windrow("s",-338.3,965,8.9,2.9,1.04);
windrow("s",-330.6,964.5,10.1,4.6,1.63);
windrow("s",-324,965,7,3.2,1.23);
windrow("s",-329,960.3,12,5.8,2.04);

const lines: NonNullable<WorldManifest["lines"]> = [];
for (let z=907; z<945; z+=2.85) lines.push([-323,z,-317.5,z]);
for (let x=-349; x<=-335; x+=2.8) lines.push([x,938,x,943.4]);
const paved = [
  {minX:-350,maxX:-345,minZ:903,maxZ:934,color:"#616369"},
  {minX:-350,maxX:-316,minZ:902.5,maxZ:959,color:"#595b60"},
  {minX:-350,maxX:-320,minZ:958,maxZ:966,color:"#595b60"},
  {minX:-382,maxX:-342,minZ:937,maxZ:947,color:"#595b60"},
  {minX:-405,maxX:-374,minZ:902.8,maxZ:906.2,color:"#bbb7ac"},
  {minX:-382,maxX:-378,minZ:988,maxZ:994,color:"#bbb7ac"},
  {minX:-334,maxX:-332,minZ:986.5,maxZ:995,color:"#bbb7ac"},
];
export const campus = {boxes,lines,paved};

import { noise, smooth } from "./snowNoise";

export const hill = {
  id: "pool-sled-hill", minX: -121, maxX: -99.5, minZ: 663.55, maxZ: 666.85,
  height: 1.95, x: -115.6, z: 665.2,
};
const slope = 12, glide = 2.7;
const push = 2.25;
const acceleration = 9.81 * hill.height / slope - 0.22;
const speed = Math.sqrt(push ** 2 + 2 * acceleration * slope);
const descent = (speed - push) / acceleration;
const braking = 2 * glide / speed;
export const rideDuration = descent + braking;

export function sledX(seconds: number) {
  const t = Math.max(0, seconds);
  if (t < descent) return hill.x + push * t + acceleration * t * t / 2;
  const remaining = Math.max(0, 1 - (t - descent) / braking);
  return hill.x + slope + glide * (1 - remaining ** 2);
}

export function hillSurface() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const cols = 65;
  for (let row = 0; row <= 30; row++) {
    const z = (row - 15) * (hill.maxZ - hill.minZ) / 30;
    for (let col = 0; col < cols; col++) {
      const x = (col / (cols - 1) - 0.5) * (hill.maxX - hill.minX);
      const d = x + (hill.maxX + hill.minX) / 2 - hill.x;
      const rough = noise(x, z * 2) - 0.5;
      const shoulder = smooth((Math.abs(z) - 0.62) / (1 + rough * 0.06));
      const ramp = smooth((d + hill.x - hill.minX) / 4.7);
      const grade = 1 - smooth(d / slope);
      const groove = Math.max(0, 1 - Math.abs(Math.abs(z) - 0.22) / 0.14) * ramp;
      const y = ramp * grade * (1 - shoulder) * (hill.height + rough * shoulder * 0.42 - groove * 0.024);
      positions.push(x, y - 0.06 * (1 - ramp * grade * (1 - shoulder)), z);
      const tint = 0.95 - groove * 0.24 + rough * 0.06;
      colors.push(tint, tint + 0.025, 1 - groove * 0.09);
      const i = row * cols + col;
      if (row && col) indices.push(i-cols-1,i-1,i, i-cols-1,i,i-cols);
    }
  }
  return { positions, colors, indices, seed: 31, width: 1 };
}

// The 1996 football field spans the former 19–27 E 5th lots, from sidewalk to sidewalk.
export const fairviewField = {
  id:"fairview-field",kind:"prop",variant:"snowpile",
  x:25.45,z:104.5,y:0.78,hx:21.95,hz:66.2,hy:0.78
} as const;

export const sledRuns = [
  {id:hill.id,x:hill.x,z:hill.z,dx:1,dz:0,length:slope+glide},
  {id:fairviewField.id,x:37,z:61.5,dx:1,dz:0,length:10.35},
  {id:fairviewField.id,x:23,z:48.5,dx:0,dz:-1,length:10.15},
  {id:fairviewField.id,x:13.8,z:59,dx:-1,dz:0,length:10.25},
];

export function sledPoint(run:typeof sledRuns[number],seconds:number) {
  const d=(sledX(seconds)-hill.x)*run.length/(slope+glide);
  return {x:run.x+run.dx*d,z:run.z+run.dz*d};
}

export const fieldColumns=89;
export function fieldSurface(){
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const {hx,hz,hy}=fairviewField;
  const cols=fieldColumns,rows=267;
  for(let row=0;row<rows;row++) for(let col=0;col<cols;col++){
    const x=hx*(2*col/(cols-1)-1), z=hz*(2*row/(rows-1)-1);
    const variation=noise(x/3,z/3)-0.5;
    // The plateau continues under the homes to Chestnut. Where the
    // Fifth Street stoops already have banks, meet the existing landings.
    const X=x+fairviewField.x, Z=z+fairviewField.z;
    const stoops=smooth((Z-66)/7)*smooth((123-Z)/7);
    const bank=smooth((X-4.75)/8.3);
    const landing=smooth((X-6.9)/3.1)+0.56*smooth((X-14)/6);
    const fifth=bank*2*hy*(1-stoops)+landing*stoops;
    const corner=smooth((X-27)/8)*smooth((61-Z)/5);
    const eastWidth=9.55-8.8*corner-7.15*smooth((Z-85)/10);
    const east=smooth((hx-x)/eastWidth);
    const alley=smooth((hz+z)/(9.2-5.7*corner));
    const chestnut=smooth((hz-z)/6.8);
    // 268 Fairview sits at street level. Round the grade around its rear
    // corner and rejoin the field before the eastbound sled run.
    const yard=smooth(Math.hypot(Math.max(0,36.1-X)/8,Math.max(0,Z-54.85)/6));
    // The Fifth Street garage thresholds meet the Fairview sidewalk.
    const garages=smooth(Math.hypot(Math.max(0,40-X)/3.35,Math.max(0,94.85-Z,Z-109.1)/5));
    const garage29=smooth(Math.hypot(Math.max(0,40.85-X)/2.5,Math.max(0,73.4-Z,Z-79.8)/4));
    const grade=Math.min(fifth/(2*hy),east,alley,chestnut,yard,garages,garage29);
    const y=(2*hy+0.025)*grade-0.025+variation*0.045*grade*(1-grade);
    const shade=0.94+variation*0.045-0.085*Math.sin(grade*Math.PI);
    positions.push(x,y,z);
    colors.push(shade,shade+0.025,0.99);
    const i=row*cols+col;
    if(row && col) indices.push(i-cols-1,i-1,i,i-cols-1,i,i-cols);
  }
  return {positions,colors,indices,seed:27,width:1};
}

import { hash, noise, smooth } from "./snowNoise";
import { groundAt } from "./spatial";
import type { Rect, WorldManifest } from "./world";

// Use the whole alley as the reference, even where rendering splits it into blocks.
export function alleySurface(r: Rect, x: number, z: number) {
  const horizontal = r.maxX - r.minX > r.maxZ - r.minZ;
  const along = horizontal ? x : z;
  const mid = horizontal ? (r.minZ+r.maxZ)/2 : (r.minX+r.maxX)/2;
  const across = (horizontal ? z : x) - mid;
  const end = horizontal ? Math.min(x-r.minX,r.maxX-x) : Math.min(z-r.minZ,r.maxZ-z);
  const edge = Math.min(x-r.minX,r.maxX-x,z-r.minZ,r.maxZ-z);
  const fade = smooth((end-1.65)/1.8) * smooth(edge/0.33);
  const rough = noise(x*2.7,z*2.7);
  const drift = noise(x*0.83,z*0.83);
  const wheel = Math.abs(across + 0.39*(noise(along/4,mid)-0.5));
  const rut = smooth((0.33-Math.abs(wheel-0.76)+0.17*(rough-0.5))/0.22);
  const bank = smooth((Math.abs(across)-1.21+drift*0.46+rough*0.13)/0.47);

  // Stagger chipped, elliptical holes on both wheel lines, with occasional gaps.
  const seed = Math.round(mid*10);
  const cell = Math.floor(along/3.6);
  const rand = (i: number) => hash(cell,seed+i*7919);
  const u = (along-(cell+0.32+0.36*rand(1))*3.6)/(0.42+0.46*rand(2));
  const v = (across-(rand(3)<0.5?-1:1)*(0.12+0.81*rand(4)))/(0.29+0.28*rand(5));
  const radius = rand(6)<0.16 ? 2 : Math.hypot(u,v+0.22*u)+0.48*(rough-0.5);
  const basin = smooth((1.36-radius)/0.61);
  const base = 0.095+0.108*drift+0.065*(rough-0.5)-0.046*rut+bank*(0.018+0.12*drift+0.072*rough);
  const height = 0.019 + fade*(base*(1-basin)+0.032*basin);
  const ice = Math.min(2,radius+(1-fade)*2);
  return { height, ice, rut, bank, rough, drift, snowy: height > 0.04 && ice > 0.88 };
}

export function alleyAt(world: WorldManifest, x: number, z: number) {
  let best: ReturnType<typeof alleySurface> | undefined;
  for (const r of groundAt(world,x,z)) {
    if (!("alley" in r && r.alley) || x<r.minX || x>r.maxX || z<r.minZ || z>r.maxZ) continue;
    const sample = alleySurface(r,x,z);
    if (!best || sample.height>best.height) best = sample;
  }
  return best;
}

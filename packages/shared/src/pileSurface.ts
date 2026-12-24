import { hill, hillSurface, fairviewField, fieldColumns, fieldSurface } from "./sled";
import type { WorldBox } from "./world";
import { hash, noise, smooth } from "./snowNoise";

// Shared by the renderer, server simulation and client prediction. The loose
// chunks at the foot of the bank are decorative and never support a player.
export function pileSurface(box: Pick<WorldBox, "x" | "z" | "hx" | "hy" | "hz"> & { id?: string }) {
  if (box.id === fairviewField.id) return fieldSurface();
  if (box.id === hill.id) return hillSurface();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const sides = 40, rings = 13;
  const seed = Math.round(box.x * 100) * 7919 + Math.round(box.z * 100);
  const height = box.hy * 2 * (0.96 + hash(seed, 1) * 0.09);
  const shoulder = 0.08 + hash(seed, 2) * 0.22;
  const skew = (hash(seed, 3) - 0.5) * 0.45;
  const width = 1.08 + hash(seed, 4) * 0.12;
  const drift = noise(box.x, box.z) - 0.5;
  positions.push(skew * box.hx, height, drift * box.hz * 0.4);
  colors.push(0.94, 0.96, 1);
  for (let row = 1; row <= rings; row++) {
    const r = row / rings;
    const start = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = i * Math.PI * 2 / sides;
      const u = Math.cos(a), v = Math.sin(a);
      // A squared-off footprint lets adjacent heaps meet along the curb.
      const radius = r / Math.pow(u ** 4 + v ** 4, 0.25);
      const x = box.hx * u * radius, z = box.hz * v * radius;
      const wx = x + box.x, wz = z + box.z;
      const ridge = noise(wx * 2, wz * 2) - 0.5;
      const chunks = noise(wx * 6, wz * 6) - 0.5;
      const apron = width + 0.19 * r + ridge * 0.21 + chunks * 0.1;
      const profile = 1 - smooth((r - shoulder) / (1.04 - shoulder));
      const rough = (ridge * 0.41 + chunks * 0.28 + drift * u * 0.32 + (hash(seed + row, i) - 0.5) * 0.095) * Math.sin(r * Math.PI);
      const crest = 0.96 + 0.16 * ridge + 0.1 * chunks;
      const y = (profile * crest + rough * (1 - 0.6 * profile)) * height - 0.05 * r;
      positions.push(x * apron + skew * box.hx * profile, y, z * apron + drift * box.hz * 0.4 * profile);
      // Road grit in the bottom layers, broken up by seams of cleaner snow.
      const layer = Math.sin(34 * y / height + ridge * 3 + drift * 5);
      const dirt = smooth((r - 0.32) * 1.65 + chunks * 0.62 + layer * 0.19);
      const salt = smooth((layer - 0.55) * 2.2) * dirt;
      const value = 0.93 - dirt * 0.72 + salt * 0.28 + chunks * 0.13;
      colors.push(value, value + 0.02 - dirt * 0.045, value + 0.06 - dirt * 0.12);
      const j = start + i, next = start + (i + 1) % sides;
      if (row === 1) indices.push(0, next, j);
      else indices.push(j - sides, next, j, j - sides, next - sides, next);
    }
  }
  return { positions, indices, colors, seed, width };
}

// Bin the top triangles once per heap. A vertical query only tests triangles
// overlapping one small cell, including where rough edges fold over each other.
const GRID = 16;
function grid(box: WorldBox) {
  const { positions: p, indices } = pileSurface(box);
  // The block is a regular grid. Interpolate the same diagonal as the
  // rendered triangles without searching hundreds of faces per footstep.
  if (box.id===fairviewField.id) {
    const cols=fieldColumns,rows=p.length/(3*cols);
    const at=(i:number)=>p[i*3+1]!;
    return (x:number,z:number)=>{
      if(Math.abs(x)>box.hx || Math.abs(z)>box.hz) return 0;
      const u=(x/box.hx+1)*(cols-1)/2,v=(z/box.hz+1)*(rows-1)/2;
      const a=Math.min(cols-2,Math.floor(u)),b=Math.min(rows-2,Math.floor(v));
      const i=b*cols+a,f=u-a,g=v-b;
      return Math.max(0,at(i)*(1-Math.max(f,g))+at(i+cols+1)*Math.min(f,g)
        +(f>g?at(i+1):at(i+cols))*Math.abs(f-g));
    };
  }
  const cells = Array.from({ length: GRID * GRID }, () => [] as number[]);
  const sx = GRID / (4 * box.hx), sz = GRID / (4 * box.hz);
  const cell = (v: number) => Math.max(0, Math.min(GRID - 1, Math.floor(v + GRID / 2)));
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i+1]! * 3, c = indices[i+2]! * 3;
    const x0 = cell(Math.min(p[a]!, p[b]!, p[c]!) * sx);
    const x1 = cell(Math.max(p[a]!, p[b]!, p[c]!) * sx);
    const z0 = cell(Math.min(p[a+2]!, p[b+2]!, p[c+2]!) * sz);
    const z1 = cell(Math.max(p[a+2]!, p[b+2]!, p[c+2]!) * sz);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * GRID + x]!.push(a, b, c);
  }
  return (x: number, z: number) => {
    const list = cells[cell(z * sz) * GRID + cell(x * sx)]!;
    let top = 0;
    for (let i = 0; i < list.length; i += 3) {
      const a = list[i]!, b = list[i+1]!, c = list[i+2]!;
      const bx = p[b]! - p[a]!, bz = p[b+2]! - p[a+2]!;
      const cx = p[c]! - p[a]!, cz = p[c+2]! - p[a+2]!;
      const dx = x - p[a]!, dz = z - p[a+2]!;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-12) continue;
      const u = (dx * cz - dz * cx) / det, v = (bx * dz - bz * dx) / det;
      if (u >= -1e-8 && v >= -1e-8 && u + v <= 1.00000001)
        top = Math.max(top, (1-u-v)*p[a+1]! + u*p[b+1]! + v*p[c+1]!);
    }
    return top;
  };
}

const surfaces = new WeakMap<WorldBox, ReturnType<typeof grid>>();
export function pileHeight(box: WorldBox, x: number, z: number): number {
  const dx = x - box.x, dz = z - box.z;
  if (Math.abs(dx) > 2 * box.hx || Math.abs(dz) > 2 * box.hz) return 0;
  let sample = surfaces.get(box);
  if (!sample) {
    sample = grid(box);
    surfaces.set(box, sample);
  }
  return sample(dx, dz);
}

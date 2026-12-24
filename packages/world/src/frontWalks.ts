import type { WorldManifest } from "@lansdale/shared";
import { fourthStair } from "./fourthWinter";

// Follow the porch normal from the lowest step to a parallel sidewalk.
// Leave a few yards untouched, with narrower cuts where only one shovel passed.
export function frontWalks(world: WorldManifest) {
  const walks = [];
  const boxes = new Map(world.boxes.map(b => [b.id,b]));
  for (const porch of world.boxes) {
    if (!porch.variant?.startsWith("porch-") || !/^b\d+-porch$/.test(porch.id)) continue;
    const id = porch.id.split("-")[0]!;
    const seed = (Number(id.slice(1))*137 + 41) % 101;
    if (seed < 16) continue;
    const raised = porch.variant.startsWith("porch-hi");
    const step = raised ? boxes.get(id+"-step3") : porch;
    if (!step || fourthStair(step)) continue;
    const face = porch.variant.slice(-1);
    const alongX = face==="w" || face==="e";
    const sign = face==="w" || face==="n" ? -1 : 1;
    const center = alongX ? step.z : step.x;
    const start = (alongX ? step.x : step.z) + sign*((alongX ? step.hx : step.hz)+(raised ? 0 : 0.42));
    const half = Math.min(raised ? 0.68 : 0.78,0.46+seed*0.0033);
    let distance = Infinity;
    for (const r of world.sidewalks) {
      if ((alongX ? r.minZ : r.minX)>center-half || (alongX ? r.maxZ : r.maxX)<center+half) continue;
      const near = alongX ? (sign>0 ? r.minX : r.maxX) : (sign>0 ? r.minZ : r.maxZ);
      const gap = (near-start)*sign;
      if (gap>=0) distance = Math.min(distance,gap);
    }
    if (distance < 0.4 || distance > 8) continue;
    const end = start+distance*sign;
    const lo = Math.min(start,end), hi = Math.max(start,end);
    const rect = alongX
      ? {minX:lo,maxX:hi,minZ:center-half,maxZ:center+half}
      : {minZ:lo,maxZ:hi,minX:center-half,maxX:center+half};
    if (world.roads.some(r => r.minX<rect.maxX && r.maxX>rect.minX && r.minZ<rect.maxZ && r.maxZ>rect.minZ)) continue;
    walks.push({...rect, frontWalk: alongX ? "x" as const : "z" as const, color:seed>60 ? "#a9adb0" : "#b8bcc1"});
  }
  return walks;
}

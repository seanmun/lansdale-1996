import type { Rect, WorldBox, WorldManifest } from "@lansdale/shared";

/** Bias paired traffic lanes together, leaving passing distance unchanged.
 * The high-coordinate curb is the parking side on long straight blocks. */
export function parkingLanes(route: WorldManifest["carRoute"]) {
  const result = route.map(p => ({...p}));
  route.forEach((a,i) => {
    const j = (i+1)%route.length, b = route[j]!;
    if (Math.abs(a.x-b.x)<0.1 && Math.abs(a.z-b.z)>40) result[i]!.x = result[j]!.x = a.x-0.55;
    if (Math.abs(a.z-b.z)<0.1 && Math.abs(a.x-b.x)>40) result[i]!.z = result[j]!.z = a.z-0.55;
  });
  return result;
}

const colors = ["#632e37", "#204d4a", "#324663", "#b9afa0", "#494751", "#a8b0b6", "#efe2c8", "#724836"];
const styles = ["sedan", "wagon", "sedan", "minivan"] as const;

/** Reserve swept corridors along the straight runs and extra space at each turn. */
export function trafficSpace(world: WorldManifest): Rect[] {
  const space: Rect[] = [];
  for (const route of [world.carRoute, world.plowRoute ?? [], ...world.trafficRoutes ?? []]) {
    route.forEach((a,i) => {
      const b = route[(i+1)%route.length]!;
      // Long vehicles still swing out for several metres after a turn.
      space.push({minX:a.x-5.6,maxX:a.x+5.6,minZ:a.z-5.6,maxZ:a.z+5.6});
      const dx = Math.abs(a.x-b.x), dz = Math.abs(a.z-b.z);
      const w = dx > 0.1 ? 3.7 : 1.45, d = dz > 0.1 ? 3.7 : 1.45;
      space.push({minX:Math.min(a.x,b.x)-w,maxX:Math.max(a.x,b.x)+w,minZ:Math.min(a.z,b.z)-d,maxZ:Math.max(a.z,b.z)+d});
    });
  }
  return space;
}

/** Fixed parking for both the client and the simulation. Keep a clear side for passing. */
export function parkedCars(world: WorldManifest) {
  const lanes = trafficSpace(world);
  const cars: WorldBox[] = [];
  const starts = [...world.spawns, ...Object.values(world.homes ?? {}).flat(), ...world.hunt?.starts ?? []];
  const obstacles = [...world.boxes,...world.decor ?? []];
  world.roads.forEach((road,index) => {
    const across = road.maxX-road.minX > road.maxZ-road.minZ;
    const start = across ? road.minX : road.minZ;
    const end = across ? road.maxX : road.maxZ;
    const width = across ? road.maxZ-road.minZ : road.maxX-road.minX;
    if (width < 6 || end-start < 45) return;
    let seed = Math.imul(index+1, 2654435761);
    const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
    const edge = across ? road.maxZ : road.maxX;
    const face = across ? "e" : "n";
    for (let t = start+13+random()*10; t < end-12; t += 9+random()*24) {
      const style = styles[Math.floor(random()*styles.length)]!;
      const state = random() < 0.4 ? "buried" : random() < 0.4 ? "dig" : "clear";
      const length = style === "minivan" ? 4.75 : 4.55;
      const height = (style === "minivan" ? 1.7 : 1.43) + (state === "buried" ? 0.23 : state === "dig" ? 0.08 : 0);
      const curb = edge+0.18;
      const x = across ? t : curb, z = across ? curb : t;
      const hx = across ? length/2 : 0.86, hz = across ? 0.86 : length/2;
      const near = (r:Rect, gap=0) => x+hx+gap > r.minX && x-hx-gap < r.maxX && z+hz+gap > r.minZ && z-hz-gap < r.maxZ;
      if (lanes.some(r => near(r)) || world.roads.some(r => r!==road && near(r,5))) continue;
      if (world.paved?.some(r => near(r, 1.8)) || starts.some(p => Math.hypot(x-p.x,z-p.z)<6)) continue;
      const gap = state === "dig" ? 0.7 : 0.24;
      if (obstacles.some(b => Math.abs(x-b.x)<hx+b.hx+gap && Math.abs(z-b.z)<hz+b.hz+gap)) continue;
      // Leave a shovel length and standing room beyond the bumper.
      if (state === "dig") {
        const px = across ? x+hx+1.45 : x, pz = across ? z : z-hz-1.45;
        if (obstacles.some(b => Math.abs(px-b.x)<b.hx+0.8 && Math.abs(pz-b.z)<b.hz+0.8)) continue;
      }
      const id = "curb-"+index+"-"+Math.round(t-start);
      const car: WorldBox = {id, kind:"prop", x,z,hx,hz,y:height/2,hy:height/2,
        color:colors[Math.floor(random()*colors.length)]!,variant:"parked-"+style+"-"+state+"-"+face};
      cars.push(car);
      obstacles.push(car);
    }
  });
  return cars;
}

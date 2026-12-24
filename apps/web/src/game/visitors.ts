import { stStans } from "@lansdale/world";
import type { WorldBox, WorldManifest } from "@lansdale/shared";
import { easternMinutes, sunVector } from "./sun";

// Guest appearances are independent of the playable cast and lobby slots.
// Keep both basketball players clear of the hockey goal mouth.
export const basketballCourts = {
  fourthStreetPool: { x: 16, y: 0, z: 706.5, yaw: 0 },
};

export const visitors = [{
  id: "guest-miller", name: "Miller", character: "miller", url: "/models/miller-meshy.glb",
  ...basketballCourts.fourthStreetPool,
}, {
  id: "guest-stine", name: "Stine", character: "stine", url: "/models/stine-meshy.glb",
  ...basketballCourts.fourthStreetPool, x: 13, yaw: -Math.PI/4,
}];

export function schoolPlayers(self: string) {
  return ["jason", "gerry", "hanna"].filter(id => id !== self).slice(0,2).map((character,i) => ({
    id: "school-"+character, character, name: character[0]!.toUpperCase()+character.slice(1),
    url: "/models/"+character+"-meshy.glb", x: stStans.hoop.x+(i ? 2.1 : -2.1),
    y:0, z:stStans.hoop.z+4, yaw: i ? 0.55 : -0.55,
  }));
}

export function soloVisitors(world: string) {
  return world === "lansdale" ? visitors : [];
}

// Stand on the inside edge of the sidewalk, facing the yard.
export type Neighbor = {
  id: string; x: number; y: number; z: number; yaw: number; start: number; end: number; period: number;
  job?: "chat" | "brush"; partner?: boolean; car?: WorldBox;
};
export const shovelers: Neighbor[] = [
  { id: "neighbor-pool", x: -119.05, y: 0, z: 645.5, yaw: -Math.PI/2, start: 8, end: 16, period: 3.8 },
  { id: "neighbor-fourth", x: -123.45, y: 0, z: 58.5, yaw: -Math.PI/2, start: 10, end: 17, period: 4.6 },
];

/** Work outward from the garage door, leaving space for the shovel swing. */
export function drivewayCrews(world: WorldManifest): Neighbor[] {
  const crews: Neighbor[] = [];
  for (const b of world.boxes) {
    if (!b.variant?.startsWith("garage-")) continue;
    const side = b.variant.slice(-1);
    const dx = side==="e"?1:side==="w"?-1:0;
    const dz = side==="s"?1:side==="n"?-1:0;
    const x = b.x+dx*(b.hx+1.5), z = b.z+dz*(b.hz+1.5);
    if (world.boxes.some(o=>Math.abs(x-o.x)<o.hx+1.3 && Math.abs(z-o.z)<o.hz+1.3)) continue;
    if (world.roads.some(r=>x>r.minX-1.5 && x<r.maxX+1.5 && z>r.minZ-1.5 && z<r.maxZ+1.5)) continue;
    if (crews.some(h=>Math.hypot(h.x-x,h.z-z)<35)) continue;
    const start = [12,14,10,13,12,15][crews.length%6]!;
    crews.push({id:"drive-"+b.id,x,y:0,z,yaw:Math.atan2(-dx,-dz),start,end:start+2,period:3.4+0.32*(crews.length%4)});
  }
  return crews;
}

export const shovelView = { x: -117.95, z: 651, yaw: 0.197 };

/** Each crew works a short daylight shift, clustered around the afternoon. */
export function carDiggers(boxes: readonly WorldBox[]) {
  const shifts = [12, 14, 9, 13, 12, 14, 10, 15];
  return boxes.filter(b => b.variant?.includes("-dig-")).map((b,i) => {
    const east = b.hx > b.hz;
    const start = shifts[i % shifts.length]!;
    return {
      id: "digger-" + b.id, x: east ? b.x+b.hx+1.45 : b.x, y: 0,
      z: east ? b.z : b.z-b.hz-1.45, yaw: east ? Math.PI/2 : Math.PI,
      period: 3.3 + (i%5)*0.26, start, end: start+2,
    };
  });
}

/** Paired listeners face one another, with a slight turn toward the street. */
export function conversations(): Neighbor[] {
  const places = [
    ["pool-walk",-122,0,686,12,16],
    ["fairview-porch",64.2,1.75,72.05,12,16],
    ["fourth-porch",-139.2,1.75,68.05,11,15],
    ["fairview-walk",57,0,86,13,17],
    ["fourth-walk",-123.7,0,115,12,16],
  ] as const;
  return places.flatMap(([name,x,y,z,start,end]) => [-1,1].map(side => ({
    id: "chat-"+name+side, job:"chat" as const, x,y,z:z+side*0.8,
    yaw:(side===1 ? 0 : Math.PI)+side*(x>0 ? 0.2 : -0.2),
    start,end,period:6.4,partner:side===1,
  })));
}

export function brushCrews(boxes: readonly WorldBox[]): Neighbor[] {
  return boxes.filter(b => b.variant?.includes("-clear-")).flatMap((car,i) => {
    const east = car.hx>car.hz;
    const offset = car.variant!.includes("minivan") ? 1.14 : 0.77;
    const x = car.x+(east ? offset : 1.32), z = car.z+(east ? 1.32 : -offset);
    if (boxes.some(b => b !== car && Math.abs(x-b.x)<b.hx+0.46 && Math.abs(z-b.z)<b.hz+0.46)) return [];
    const start = car.id === "curb-68-74" ? 12 : [9,11,12,13,14,15][i%6]!;
    return [{id:"brush-"+car.id,job:"brush" as const,x,y:0,z,yaw:east?0:Math.PI/2,
      start,end:start+2,period:2.6+(i%3)*0.32,car}];
  });
}

export function neighborhoodAt(date: Date, guests: typeof visitors, workers = shovelers, flakes = 0, school: typeof visitors = []) {
  const hour = easternMinutes(date) / 60;
  const elevation = sunVector(date).elevation;
  const play = playSchedule(hour*60, elevation, flakes);
  return {
    neighbors: workers.filter(h => elevation > 0 && hour >= h.start && hour < h.end),
    guests: play.court ? (play.school ? [...guests, ...school] : guests) : [],
    // The kids stay out through civil twilight.
    poolFight: elevation > -6 && hour >= 10 && hour < 18,
  };
}

/** Chance of coming outside after a window breaks. Everyone stays in overnight. */
export function porchChance(minutes: number): number {
  const hour = minutes / 60;
  if (hour < 8 || hour >= 21) return 0;
  if (hour < 12) return 0.2 + (hour - 8) * 0.2;
  if (hour < 16) return 1;
  return (21 - hour) / 5;
}

// Kids keep playing through light snow. A hard squall empties the courts first.
export function playSchedule(minutes: number, elevation: number, flakes: number) {
  const hour = minutes / 60;
  const peak = hour >= 12 && hour < 16;
  const daylight = elevation > 0;
  return {
    court: daylight && hour >= 11 && hour < 17 && flakes < 0.92,
    school: daylight && peak && flakes < 0.92,
    sled: daylight && hour >= 10 && hour < 17 && flakes < 0.97,
    mound: daylight && peak && flakes < 0.85,
    fightSize: peak && flakes < 0.85 ? 3 : 2,
  };
}

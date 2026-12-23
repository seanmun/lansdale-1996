import { easternMinutes, sunVector } from "./sun";

// Guest appearances are independent of the playable cast and lobby slots.
// One spot per court. Keep the basketball player clear of the hockey goal mouth.
export const basketballCourts = {
  fourthStreetPool: { x: 16, y: 0, z: 706.5, yaw: 0 },
};

export const visitors = [{
  id: "guest-miller", name: "Miller", character: "miller", url: "/models/miller-meshy.glb",
  ...basketballCourts.fourthStreetPool,
}];

export function soloVisitors(world: string) {
  return world === "lansdale" && new URLSearchParams(location.search).has("cameos") ? visitors : [];
}

// Stand on the inside edge of the sidewalk, facing the yard.
export const shovelers = [
  { id: "neighbor-pool", x: -119.05, y: 0, z: 645.5, yaw: -Math.PI/2, coat: "#c26a24", start: 8, end: 14, period: 3.8 },
  { id: "neighbor-fourth", x: -123.45, y: 0, z: 58.5, yaw: -Math.PI/2, coat: "#327663", start: 10, end: 17, period: 4.6 },
];

export const shovelView = { x: -117.95, z: 651, yaw: 0.197 };

export function neighborhoodAt(date: Date, guests: typeof visitors) {
  const hour = easternMinutes(date) / 60;
  const elevation = sunVector(date).elevation;
  return {
    neighbors: shovelers.filter(h => elevation > 0 && hour >= h.start && hour < h.end),
    guests: elevation > 0 && hour >= 11 && hour < 17 ? guests : [],
    // The kids stay out through civil twilight.
    poolFight: elevation > -6 && hour >= 10 && hour < 18,
  };
}

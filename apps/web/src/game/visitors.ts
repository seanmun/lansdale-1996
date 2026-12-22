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

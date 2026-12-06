import { CAR, CarMode, PLOW, TRAFFIC_GAP, type VehicleSpec } from "./constants";
import type { WorldManifest } from "./world";

export interface CarSimState {
  x: number;
  z: number;
  /** Same convention as players: yaw 0 faces -Z. */
  yaw: number;
  speed: number;
  /** Index of the waypoint being driven toward. */
  wp: number;
  mode: number;
  /** Ticks left in the Startled mode. */
  startled: number;
  /** Meters driven since the start. */
  odo: number;
}

type Route = readonly { x: number; z: number }[];

/** A vehicle standing at waypoint `from` of a route, pointed at the next one. */
export function createVehicle(route: Route, from = 0): CarSimState {
  const a = route[from % route.length]!;
  const wp = (from + 1) % route.length;
  const b = route[wp]!;
  return { x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), speed: 0, wp, mode: CarMode.Driving, startled: 0, odo: 0 };
}

export function createCar(world: WorldManifest): CarSimState {
  return createVehicle(world.carRoute);
}

/** Distance along a closed route from its first waypoint to each waypoint, and the length of the whole loop. */
export function routeLengths(route: Route): { at: number[]; total: number } {
  const at = [0];
  for (let i = 1; i < route.length; i++) at.push(at[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.z - route[i - 1]!.z));
  const last = route[route.length - 1]!;
  return { at, total: at[at.length - 1]! + Math.hypot(route[0]!.x - last.x, route[0]!.z - last.z) };
}

/** The waypoints the plows start from: spread evenly round the route. The same on server and client. */
export function plowStarts(world: WorldManifest): number[] {
  const route = world.plowRoute;
  if (!route || route.length < 2) return [];
  const { at, total } = routeLengths(route);
  const out: number[] = [];
  for (let i = 0; i < PLOW.count; i++) {
    const want = (total * i) / PLOW.count;
    let wp = at.findIndex((d) => d >= want);
    if (wp < 0) wp = 0;
    if (!out.includes(wp)) out.push(wp);
  }
  return out;
}

export function createPlows(world: WorldManifest): CarSimState[] {
  return plowStarts(world).map((wp) => createVehicle(world.plowRoute!, wp));
}

/** One vehicle among the traffic: its state, its size and the loop it drives. Earlier entries have right of way. */
export interface Traffic {
  state: CarSimState;
  spec: VehicleSpec;
  route: Route;
}

/**
 * Meters of clear road between `a`'s front bumper and `b`, if `b` is in the lane ahead of `a`
 * within `range`; otherwise Infinity. `b` is tested at its nose, middle and tail, so a truck
 * crossing in front counts as soon as any of it is in the way.
 */
export function gapAhead(a: Traffic, b: Traffic, range: number): number {
  const side = a.spec.halfWidth + b.spec.halfWidth + 0.35;
  const sin = Math.sin(b.state.yaw);
  const cos = Math.cos(b.state.yaw);
  let gap = Infinity;
  for (const t of [-1, 0, 1]) {
    // Yaw 0 faces -Z, so the nose is at -sin, -cos.
    const { lx, lz } = toCarLocal(a.state, b.state.x - sin * b.spec.halfLength * t, b.state.z - cos * b.spec.halfLength * t);
    if (Math.abs(lx) >= side || lz >= 0) continue;
    gap = Math.min(gap, -lz - a.spec.halfLength - (t === 0 ? b.spec.halfWidth : 0));
  }
  return gap < range ? gap : Infinity;
}

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/** World point -> car-local coordinates (x: right, z: backward, matching yaw 0 = facing -Z). */
export function toCarLocal(car: { x: number; z: number; yaw: number }, x: number, z: number): { lx: number; lz: number } {
  const dx = x - car.x;
  const dz = z - car.z;
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos };
}

/** Advance the car one fixed step along its waypoint loop. Server only. */
export function stepCar(
  car: CarSimState,
  world: WorldManifest,
  players: Iterable<{ x: number; y: number; z: number }>,
  dt: number,
): void {
  stepVehicle({ state: car, spec: CAR, route: world.carRoute }, players, [], dt);
}

/**
 * Advance one vehicle a fixed step along its loop. It stops for a player in its path, and slows
 * to follow, or waits for, any other vehicle in the lane ahead. Two vehicles that are each in the
 * other's way (meeting at a crossing) do not both wait: the one earlier in `traffic` drives on.
 */
export function stepVehicle(
  self: Traffic,
  players: Iterable<{ x: number; y: number; z: number }>,
  traffic: readonly Traffic[],
  dt: number,
): void {
  const { state: car, spec, route } = self;
  let blocked = false;
  for (const p of players) {
    if (p.y > spec.halfHeight * 2) continue;
    const { lx, lz } = toCarLocal(car, p.x, p.z);
    // Local -Z is ahead of the bumper.
    if (Math.abs(lx) < spec.yieldSide && lz < 0 && -lz < spec.halfLength + spec.yieldAhead) {
      blocked = true;
      break;
    }
  }

  // The speed the traffic ahead allows: none inside the gap, rising with the room beyond it.
  let limit = spec.cruiseSpeed;
  const mine = traffic.indexOf(self);
  for (const [i, other] of traffic.entries()) {
    if (other === self) continue;
    const gap = gapAhead(self, other, spec.yieldAhead + TRAFFIC_GAP);
    if (gap === Infinity) continue;
    if (mine < i && gapAhead(other, self, other.spec.yieldAhead + TRAFFIC_GAP) !== Infinity) continue;
    limit = Math.min(limit, Math.max(0, gap - TRAFFIC_GAP) * 1.2);
  }

  if (car.startled > 0) {
    car.startled--;
    car.mode = CarMode.Startled;
  } else {
    car.mode = blocked || limit < spec.cruiseSpeed * 0.5 ? CarMode.Yielding : CarMode.Driving;
  }

  const target = car.startled > 0 || blocked ? 0 : limit;
  if (car.speed < target) car.speed = Math.min(target, car.speed + spec.accel * dt);
  else if (car.speed > target) car.speed = Math.max(target, car.speed - spec.brake * dt);

  let travel = car.speed * dt;
  car.odo += travel;
  // A step can cross at most a couple of waypoints; the guard bounds the loop regardless.
  for (let guard = 0; guard < 4 && travel > 0; guard++) {
    const w = route[car.wp]!;
    const dx = w.x - car.x;
    const dz = w.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= travel) {
      car.x = w.x;
      car.z = w.z;
      travel -= dist;
      car.wp = (car.wp + 1) % route.length;
    } else {
      car.x += (dx / dist) * travel;
      car.z += (dz / dist) * travel;
      travel = 0;
    }
  }

  // Ease the body toward the direction of the next waypoint.
  const w = route[car.wp]!;
  const dx = w.x - car.x;
  const dz = w.z - car.z;
  if (dx * dx + dz * dz > 1e-6 && car.speed > 0.01) {
    const want = Math.atan2(-dx, -dz);
    const diff = wrapAngle(want - car.yaw);
    const maxTurn = 2.5 * dt * Math.min(1, car.speed / 3);
    car.yaw = wrapAngle(car.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
  }
}

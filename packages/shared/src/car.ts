import { CAR, CarMode } from "./constants";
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
}

export function createCar(world: WorldManifest): CarSimState {
  const a = world.carRoute[0]!;
  const b = world.carRoute[1]!;
  return { x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), speed: 0, wp: 1, mode: CarMode.Driving, startled: 0 };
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
  let blocked = false;
  for (const p of players) {
    if (p.y > CAR.halfHeight * 2) continue;
    const { lx, lz } = toCarLocal(car, p.x, p.z);
    // Local -Z is ahead of the bumper.
    if (Math.abs(lx) < CAR.yieldSide && lz < 0 && -lz < CAR.halfLength + CAR.yieldAhead) {
      blocked = true;
      break;
    }
  }

  if (car.startled > 0) {
    car.startled--;
    car.mode = CarMode.Startled;
  } else {
    car.mode = blocked ? CarMode.Yielding : CarMode.Driving;
  }

  const target = car.mode === CarMode.Driving ? CAR.cruiseSpeed : 0;
  if (car.speed < target) car.speed = Math.min(target, car.speed + CAR.accel * dt);
  else if (car.speed > target) car.speed = Math.max(target, car.speed - CAR.brake * dt);

  let travel = car.speed * dt;
  const route = world.carRoute;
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

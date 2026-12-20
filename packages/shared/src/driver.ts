import { DRIVER, DT, DriverMode, PLAYER } from "./constants";
import { stepPlayer, type PlayerSimState } from "./physics";
import { boxesAt } from "./spatial";
import type { WorldManifest } from "./world";

/**
 * The driver of a car, a pickup, a Jeep or a snowmobile. Hit his vehicle with a snowball and he
 * stops, gets out and comes after whoever threw it. He is no faster than a kid, but he keeps
 * coming, and when he is close he dives. He will not climb a fence or look in a trash can.
 */
export interface Driver {
  /** Where he is when he is out of the vehicle. */
  state: PlayerSimState;
  yaw: number;
  /** One of DriverMode. */
  mode: number;
  /** The player he is after, or has hold of. */
  target: string;
  /** The tick the current mode runs out: he gets out, gives up, lets go, or is back in his seat. */
  until: number;
  /** When and where he last had the kid in sight. */
  seenTick: number;
  seenX: number;
  seenZ: number;
  /** A snowball in the face slows him until this tick. */
  slowUntil: number;
  /** The tick a dive, or lying in the snow after one, ends. */
  diveUntil: number;
  /** Ticks he has made no headway; ticks left of going round whatever is in the way, and which way round. */
  stall: number;
  dodge: number;
  side: number;
  tries: number;
}

export function createDriver(): Driver {
  return { state: { x: 0, y: 0, z: 0, vy: 0, grounded: true }, yaw: 0, mode: DriverMode.Inside, target: "", until: 0, seenTick: 0, seenX: 0, seenZ: 0, slowUntil: 0, diveUntil: 0, stall: 0, dodge: 0, side: 1, tries: 0 };
}

/** Whether he is out on foot, where he can be seen and hit. */
export function driverOut(d: { mode: number }): boolean {
  return d.mode >= DriverMode.Chasing;
}

/** Where the driver's door is: on the left of a vehicle, half way along it. */
export function doorOf(v: { x: number; z: number; yaw: number }, halfWidth: number): { x: number; z: number } {
  const out = halfWidth + PLAYER.radius + 0.2;
  return { x: v.x - Math.cos(v.yaw) * out, z: v.z + Math.sin(v.yaw) * out };
}

/** Whether nothing as tall as a house stands between two points. Fences, cars and bushes can be seen over. */
export function clearSight(world: WorldManifest, ax: number, az: number, bx: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.ceil(dist / 0.7);
  for (let i = 1; i < steps; i++) {
    const x = ax + ((bx - ax) * i) / steps;
    const z = az + ((bz - az) * i) / steps;
    for (const b of boxesAt(world, x, z)) {
      if (b.kind !== "house" && b.kind !== "building") continue;
      if (b.y + b.hy < 2.2) continue;
      if (Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz) return false;
    }
  }
  return true;
}

/**
 * Run one step toward a point. He goes straight at it; when something stops him he goes
 * round it, one way and then the other, a little further each time.
 */
/** One step of a dive: straight ahead the way he is facing, whatever is there. */
export function dive(d: Driver, world: WorldManifest): void {
  stepPlayer(d.state, { seq: 0, mx: 0, mz: 1, yaw: d.yaw, jump: false, sprint: true }, world, DT, null, DRIVER.tackleSpeed / PLAYER.runSpeed);
}

export function runToward(d: Driver, x: number, z: number, speed: number, world: WorldManifest): void {
  const s = d.state;
  const dx = x - s.x;
  const dz = z - s.z;
  if (dx * dx + dz * dz < 0.01) return;
  const want = Math.atan2(-dx, -dz);
  let yaw = want;
  if (d.dodge > 0) {
    d.dodge--;
    yaw = want + d.side * 1.45;
  }
  const fromX = s.x;
  const fromZ = s.z;
  stepPlayer(s, { seq: 0, mx: 0, mz: 1, yaw, jump: false, sprint: true }, world, DT, null, speed / PLAYER.runSpeed);
  d.yaw = yaw;
  if (Math.hypot(s.x - fromX, s.z - fromZ) >= speed * DT * 0.4) {
    d.stall = 0;
    if (d.dodge === 0 && d.tries > 0 && Math.hypot(x - s.x, z - s.z) < Math.hypot(dx, dz)) d.tries = Math.max(0, d.tries - 0.02);
    return;
  }
  if (++d.stall < 5) return;
  d.stall = 0;
  d.tries = Math.min(6, Math.floor(d.tries) + 1);
  d.side = -d.side;
  d.dodge = 18 * d.tries;
}

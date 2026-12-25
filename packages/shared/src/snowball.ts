import { alleyAt } from "./alley";
import { pileHeight } from "./pileSurface";
import { CAR, PLAYER, PLOW, SNOW, VEHICLES, type VehicleKind } from "./constants";
import { toCarLocal } from "./car";
import { boxesAt } from "./spatial";
import { inRect, type WorldManifest } from "./world";

export interface Snowball {
  id: number;
  owner: string;
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
  /** Server tick at which it left the hand. */
  spawnTick: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ImpactKind = "ground" | "object" | "car" | "player";

export interface Impact extends Vec3 {
  kind: ImpactKind;
  /** Box id, player id, "plow-N" for a snow plow, "traffic-N" for another vehicle, or "" for ground and the car. */
  target: string;
}

/** Closed-form position t seconds after the throw. Identical on server and client. */
export function snowballAt(sb: Pick<Snowball, "ox" | "oy" | "oz" | "vx" | "vy" | "vz">, t: number, out: Vec3): Vec3 {
  out.x = sb.ox + sb.vx * t;
  out.y = sb.oy + sb.vy * t - 0.5 * SNOW.gravity * t * t;
  out.z = sb.oz + sb.vz * t;
  return out;
}

/** How fast a throw leaves the hand at a power from 0 (a tap) to 1 (fully wound up). */
export function throwSpeed(power: number): number {
  return SNOW.tapSpeed + (SNOW.throwSpeed - SNOW.tapSpeed) * Math.min(1, Math.max(0, power));
}

/** Hand position and launch velocity for a throw from `p` aimed along yaw/pitch, at a power from 0 to 1. */
export function throwParams(p: Vec3, yaw: number, pitch: number, power = 1, left = false): { origin: Vec3; velocity: Vec3 } {
  const side = left ? -0.3 : 0.3;
  const speed = throwSpeed(power);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const cp = Math.cos(pitch);
  const dir = { x: -sin * cp, y: Math.sin(pitch), z: -cos * cp };
  return {
    // Chest height, half a meter forward, toward the throwing arm.
    origin: { x: p.x - sin * 0.5 + cos * side, y: p.y + 1.35, z: p.z - cos * 0.5 - sin * side },
    velocity: { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed },
  };
}

export interface TraceTargets {
  world: WorldManifest;
  car: { x: number; z: number; yaw: number } | null;
  plows?: readonly { x: number; z: number; yaw: number }[];
  /** The rest of the traffic, in the simulation's order. */
  traffic?: readonly { kind: VehicleKind; x: number; z: number; yaw: number }[];
  players: Iterable<{ treeId?: string; ducking?: boolean; id: string; x: number; y: number; z: number }>;
}

const a: Vec3 = { x: 0, y: 0, z: 0 };
const b: Vec3 = { x: 0, y: 0, z: 0 };
const p: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Sweep a snowball from time t0 to t1 and report the first thing it touches.
 * The arc is sampled finely enough that it cannot skip through a fence.
 */
export function traceSnowball(sb: Snowball, t0: number, t1: number, targets: TraceTargets): Impact | null {
  snowballAt(sb, t0, a);
  snowballAt(sb, t1, b);
  const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const steps = Math.max(1, Math.ceil(dist / 0.15));
  const r = SNOW.radius;
  const { world, car } = targets;
  for (let i = 1; i <= steps; i++) {
    snowballAt(sb, t0 + ((t1 - t0) * i) / steps, p);

    for (const pl of targets.players) {
      if (pl.id === sb.owner) continue;
      // A little taller than the collision capsule: the avatars have big heads.
      if (p.y < pl.y - r || p.y > pl.y + (pl.ducking ? 0.98 : PLAYER.height + 0.35)) continue;
      const dx = p.x - pl.x;
      const dz = p.z - pl.z;
      const pr = PLAYER.radius + 0.1 + r;
      if (dx * dx + dz * dz < pr * pr) return { kind: "player", target: pl.id, x: p.x, y: p.y, z: p.z };
    }

    if (car && p.y < CAR.halfHeight * 2 + r) {
      const { lx, lz } = toCarLocal(car, p.x, p.z);
      if (Math.abs(lx) < CAR.halfWidth + r && Math.abs(lz) < CAR.halfLength + r) {
        return { kind: "car", target: "", x: p.x, y: p.y, z: p.z };
      }
    }

    if (targets.plows && p.y < PLOW.halfHeight * 2 + r) {
      for (const [n, plow] of targets.plows.entries()) {
        const { lx, lz } = toCarLocal(plow, p.x, p.z);
        if (Math.abs(lx) < PLOW.halfWidth + r && Math.abs(lz) < PLOW.halfLength + r) {
          return { kind: "car", target: `plow-${n + 1}`, x: p.x, y: p.y, z: p.z };
        }
      }
    }

    if (targets.traffic) {
      for (const [n, v] of targets.traffic.entries()) {
        const spec = VEHICLES[v.kind];
        if (p.y >= spec.halfHeight * 2 + r) continue;
        const { lx, lz } = toCarLocal(v, p.x, p.z);
        if (Math.abs(lx) < spec.halfWidth + r && Math.abs(lz) < spec.halfLength + r) {
          return { kind: "car", target: `traffic-${n + 1}`, x: p.x, y: p.y, z: p.z };
        }
      }
    }

    for (const box of boxesAt(world, p.x, p.z)) {
      if (box.variant?.startsWith("porch-")) {
        const side=box.variant.slice(-1);
        const ns=side==="n" || side==="s";
        const out=(ns?p.z-box.z:p.x-box.x)*(side==="n" || side==="w"?-1:1);
        const u=ns?p.x-box.x:p.z-box.z;
        const sam=box.id==="b0418-porch" || box.id==="b0419-porch";
        const lip=sam?Math.max(4.61,5.52-0.43*Math.abs(p.z-50)):box.y+box.hy+2.46;
        if(Math.abs(out-(ns?box.hz:box.hx)-0.38)<0.16+r && Math.abs(u)<(ns?box.hx:box.hz)+r &&
          p.y>=lip-0.46-r && p.y<=lip+0.2+r)
          return {kind:"object",target:box.id,x:p.x,y:p.y,z:p.z};
      }
      if(box.kind==="tree" && box.variant!=="bare" && p.y>box.y && p.y<box.y+box.hy &&
        Math.hypot(p.x-box.x,p.z-box.z)<1.15) {
        // Let shots through the snowy branches of an occupied tree. The trunk
        // and the player still use their normal collision shapes.
        let occupied = false;
        for (const player of targets.players) {
          if (player.treeId === box.id) { occupied = true; break; }
        }
        if (!occupied) return {kind:"object",target:box.id,x:p.x,y:p.y,z:p.z};
      }
      if (box.variant === "snowpile") {
        const top = pileHeight(box, p.x, p.z);
        if (top > 0 && p.y <= top + r) return { kind: "object", target: box.id, x: p.x, y: p.y, z: p.z };
        continue;
      }
      if (
        Math.abs(p.x - box.x) < box.hx + r &&
        Math.abs(p.y - box.y) < box.hy + r &&
        Math.abs(p.z - box.z) < box.hz + r
      ) {
        return { kind: "object", target: box.id, x: p.x, y: p.y, z: p.z };
      }
    }

    if (p.y <= r + 0.5) {
      const surface = alleyAt(world,p.x,p.z)?.height ?? 0;
      if (p.y <= surface + r) return { kind: "ground", target: "", x: p.x, y: surface + r, z: p.z };
    }
    if (!inRect(world.bounds, p.x, p.z)) return { kind: "ground", target: "", x: p.x, y: p.y, z: p.z };
  }
  return null;
}

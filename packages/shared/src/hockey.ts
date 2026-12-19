import { FightPhase, HOCKEY, PLAYER } from "./constants";
import { huntArea, huntPace, type HuntView } from "./hunt";
import { boxesAt } from "./spatial";
import { inRect, type HockeyGoal, type HockeyGround, type Rect, type WorldBox, type WorldManifest } from "./world";

/** The ball. It stays on the ground. While someone carries it, it is wherever their stick is. */
export interface Ball {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Id of the player who has it, or "". */
  carrier: string;
}

/** The parts of the room's state that say where a hockey game stands. */
export interface HockeyView {
  hockey: boolean;
  phase: number;
  /** Which of the world's rinks the game is on. */
  rink: number;
}

/** The rink a game is being played on, if the world has it. */
export function rinkOf(world: WorldManifest, s: { rink: number }): HockeyGround | undefined {
  return world.hockey?.[s.rink];
}

/** Whether hockey is being played: waiting for a face-off, or the ball is live. */
export function hockeyOn(s: HockeyView): boolean {
  return s.hockey && (s.phase === FightPhase.Countdown || s.phase === FightPhase.Playing);
}

/** A team's own end of the rink, back from the ball: where it waits for a face-off. */
export function ownHalf(ground: HockeyGround, team: number): Rect {
  const { rink, centre, goals } = ground;
  const gap = HOCKEY.faceoffGap;
  switch (goals[team as 0 | 1].open) {
    case "maxX":
      return { ...rink, maxX: centre.x - gap };
    case "minX":
      return { ...rink, minX: centre.x + gap };
    case "maxZ":
      return { ...rink, maxZ: centre.z - gap };
    default:
      return { ...rink, minZ: centre.z + gap };
  }
}

/** Where a player is kept by the game being played, hockey or man hunt. Null is anywhere. */
export function playArea(world: WorldManifest, s: HockeyView & HuntView, p: { team: number; jailed: boolean }): Rect | null {
  const ground = rinkOf(world, s);
  if (ground && hockeyOn(s)) return s.phase === FightPhase.Countdown ? ownHalf(ground, p.team) : ground.rink;
  return huntArea(world, s, p);
}

/** How fast a player moves, as a multiple of the usual speed. */
export function playPace(s: HockeyView & HuntView, p: { team: number }, carrying: boolean): number {
  if (hockeyOn(s)) return carrying ? HOCKEY.carrierPace : 1;
  return huntPace(s, p);
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The goal whose net this box is, if any. */
function goalOf(ground: HockeyGround, b: WorldBox): number {
  return ground.goals.findIndex((g) => inRect(g.net, b.x, b.z));
}

/** Along the axis the net opens on: how far in front of the mouth a point is, and whether it is between the posts. */
function mouth(g: HockeyGoal, x: number, z: number): { ahead: number; between: boolean } {
  const r = HOCKEY.ballRadius;
  const n = g.net;
  if (g.open === "maxX") return { ahead: x - n.maxX, between: z > n.minZ + r && z < n.maxZ - r };
  if (g.open === "minX") return { ahead: n.minX - x, between: z > n.minZ + r && z < n.maxZ - r };
  if (g.open === "maxZ") return { ahead: z - n.maxZ, between: x > n.minX + r && x < n.maxX - r };
  return { ahead: n.minZ - z, between: x > n.minX + r && x < n.maxX - r };
}

/** Where the ball sits on the stick of someone standing at (x, z) and facing `yaw`: in the rink, and never inside a net. */
export function carriedAt(ground: HockeyGround, x: number, z: number, yaw: number, out: { x: number; z: number }): void {
  const r = HOCKEY.ballRadius;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // forward = (-sin, -cos), right = (cos, -sin)
  let bx = clamp(x - sin * HOCKEY.carry + cos * HOCKEY.carrySide, ground.rink.minX + r, ground.rink.maxX - r);
  let bz = clamp(z - cos * HOCKEY.carry - sin * HOCKEY.carrySide, ground.rink.minZ + r, ground.rink.maxZ - r);
  for (const g of ground.goals) {
    const n = g.net;
    if (bx < n.minX - r || bx > n.maxX + r || bz < n.minZ - r || bz > n.maxZ + r) continue;
    // Held at the mouth: it takes a shot to score.
    if (g.open === "maxX") bx = n.maxX + r + 0.02;
    else if (g.open === "minX") bx = n.minX - r - 0.02;
    else if (g.open === "maxZ") bz = n.maxZ + r + 0.02;
    else bz = n.minZ - r - 0.02;
  }
  out.x = bx;
  out.z = bz;
}

/** Bounce the ball off a circle or the corner of a box whose nearest point is (px, pz). Returns whether they touched. */
function bounceOff(b: Ball, px: number, pz: number, radius: number, keep: number): boolean {
  const dx = b.x - px;
  const dz = b.z - pz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius || d2 < 1e-12) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const nz = dz / d;
  b.x = px + nx * radius;
  b.z = pz + nz * radius;
  const along = b.vx * nx + b.vz * nz;
  if (along < 0) {
    b.vx = (b.vx - 2 * along * nx) * keep;
    b.vz = (b.vz - 2 * along * nz) * keep;
  }
  return true;
}

const SUBSTEPS = 4;

/**
 * Move a loose ball by one tick: it slides, slows, and bounces off the edge of the rink, anything
 * standing in it and the frames of the nets. A hard shot also bounces off the `bodies` in its way.
 * Returns the goal it went into (an index into the ground's goals, or -1) and the body it struck (or -1).
 */
export function stepBall(b: Ball, world: WorldManifest, ground: HockeyGround, dt: number, bodies: readonly { x: number; z: number }[]): { goal: number; hit: number } {
  const r = HOCKEY.ballRadius;
  const { rink } = ground;
  const h = dt / SUBSTEPS;
  let hit = -1;
  for (let i = 0; i < SUBSTEPS; i++) {
    const speed = Math.hypot(b.vx, b.vz);
    if (speed < 1e-6) {
      b.vx = b.vz = 0;
      break;
    }
    const slowed = Math.max(0, speed - HOCKEY.friction * h);
    b.vx *= slowed / speed;
    b.vz *= slowed / speed;
    const fromX = b.x;
    const fromZ = b.z;
    b.x += b.vx * h;
    b.z += b.vz * h;

    for (const box of boxesAt(world, b.x, b.z)) {
      // Only what stands on the ground is in the ball's way.
      if (box.y - box.hy > 0.25) continue;
      const g = ground.goals[goalOf(ground, box)];
      if (g) {
        const was = mouth(g, fromX, fromZ);
        const now = mouth(g, b.x, b.z);
        if (was.ahead > 0 && now.between) {
          if (now.ahead <= 0) return { goal: ground.goals.indexOf(g), hit };
          // Between the posts and on its way in: nothing to bounce off yet.
          continue;
        }
      }
      const px = clamp(b.x, box.x - box.hx, box.x + box.hx);
      const pz = clamp(b.z, box.z - box.hz, box.z + box.hz);
      if (px === b.x && pz === b.z) {
        // Inside it: out through the nearest side, and back the way it came.
        const left = b.x - (box.x - box.hx);
        const right = box.x + box.hx - b.x;
        const back = b.z - (box.z - box.hz);
        const front = box.z + box.hz - b.z;
        const m = Math.min(left, right, back, front);
        if (m === left || m === right) {
          b.x = m === left ? box.x - box.hx - r : box.x + box.hx + r;
          b.vx = (m === left ? -1 : 1) * Math.abs(b.vx) * HOCKEY.bounce;
        } else {
          b.z = m === back ? box.z - box.hz - r : box.z + box.hz + r;
          b.vz = (m === back ? -1 : 1) * Math.abs(b.vz) * HOCKEY.bounce;
        }
      } else {
        bounceOff(b, px, pz, r, HOCKEY.bounce);
      }
    }

    if (Math.hypot(b.vx, b.vz) > HOCKEY.controlSpeed) {
      for (let n = 0; n < bodies.length; n++) {
        if (bounceOff(b, bodies[n]!.x, bodies[n]!.z, PLAYER.radius + r, HOCKEY.block)) hit = n;
      }
    }

    if (b.x < rink.minX + r) [b.x, b.vx] = [rink.minX + r, Math.abs(b.vx) * HOCKEY.bounce];
    else if (b.x > rink.maxX - r) [b.x, b.vx] = [rink.maxX - r, -Math.abs(b.vx) * HOCKEY.bounce];
    if (b.z < rink.minZ + r) [b.z, b.vz] = [rink.minZ + r, Math.abs(b.vz) * HOCKEY.bounce];
    else if (b.z > rink.maxZ - r) [b.z, b.vz] = [rink.maxZ - r, -Math.abs(b.vz) * HOCKEY.bounce];
  }
  return { goal: -1, hit };
}

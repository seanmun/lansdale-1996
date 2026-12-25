import { alleyAt } from "./alley";
import { ROAD_DEPTH, roadSnowDepth, type PlowTrack } from "./car";
import { pileHeight } from "./pileSurface";
import { PLAYER } from "./constants";
import { boxesAt } from "./spatial";
import type { Rect, WorldManifest } from "./world";

export interface PlayerSimState {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  /** Set by each step: whether the player was climbing in it. Only for choosing an animation. */
  climbing?: boolean;
}

export interface PlayerInput {
  /** Client sequence number, strictly increasing. */
  seq: number;
  /** Strafe axis, -1 (left) to 1 (right). */
  mx: number;
  /** Forward axis, -1 (back) to 1 (forward). */
  mz: number;
  /** Facing, radians. yaw 0 looks down -Z; positive turns left. */
  yaw: number;
  jump: boolean;
  sprint: boolean;
}

/** How far below a box top the feet may be and still count as "on top of it". */
const TOP_EPS = 0.05;
/** A grounded player walks up onto anything this far above their feet: a stair, a kerb, a bank. */
export const STEP_UP = 0.32;
/** Fraction of the radius that must overlap a box top to stand on it. */
const SUPPORT = 0.8;

export function copyState(from: PlayerSimState, to: PlayerSimState): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.vy = from.vy;
  to.grounded = from.grounded;
  to.climbing = from.climbing;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one player by one fixed step. Pure and deterministic: the server runs
 * it as the authority and clients run the identical code to predict. `area` keeps the player
 * inside a rectangle smaller than the world, as man hunt does, and `pace`
 * multiplies their speed.
 */
export function stepPlayer(s: PlayerSimState, inp: PlayerInput, world: WorldManifest, dt: number, area: Rect | null = null, pace = 1, plows?: readonly PlowTrack[]): void {
  let mx = inp.mx;
  let mz = inp.mz;
  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }
  // Only boots planted on the street push through powder. Preserve the
  // existing movement rules on roofs, piles, in midair and in other worlds.
  if (len && plows?.length && s.grounded && s.y < 0.05) {
    pace *= 1 - 0.12 * roadSnowDepth(world,plows,s.x,s.z) / ROAD_DEPTH;
  }
  const speed = (inp.sprint ? PLAYER.runSpeed : PLAYER.walkSpeed) * pace;
  const sin = Math.sin(inp.yaw);
  const cos = Math.cos(inp.yaw);
  // forward = (-sin, -cos), right = (cos, -sin)
  let nx = s.x + (-sin * mz + cos * mx) * speed * dt;
  let nz = s.z + (-cos * mz - sin * mx) * speed * dt;

  const r = PLAYER.radius;
  // Everything the player could touch this step; one step moves well under a meter.
  const near = boxesAt(world, s.x, s.z);
  const reach = TOP_EPS + (s.grounded ? STEP_UP : 0);
  // Whether the player is pushing against something low enough to climb.
  let hold = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const b of near) {
      if (b.variant === "snowpile") {
        // Reject a steep uphill step without pushing the player back to
        // the rectangular bounds. Jumping still lets them climb the face.
        const surface = pileHeight(b, nx, nz);
        if (surface > s.y + reach && surface > pileHeight(b, s.x, s.z)) {
          hold = true;
          nx = s.x;
          nz = s.z;
        }
        continue;
      }
      const top = b.y + b.hy;
      const bottom = b.y - b.hy;
      if (s.y >= top - reach || s.y + PLAYER.height <= bottom) continue;
      const minX = b.x - b.hx;
      const maxX = b.x + b.hx;
      const minZ = b.z - b.hz;
      const maxZ = b.z + b.hz;
      const px = clamp(nx, minX, maxX);
      const pz = clamp(nz, minZ, maxZ);
      const dx = nx - px;
      const dz = nz - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (top - s.y <= PLAYER.climbReach) hold = true;
      if (d2 > 1e-12) {
        const d = Math.sqrt(d2);
        nx = px + (dx / d) * r;
        nz = pz + (dz / d) * r;
      } else {
        // Center is inside the box: leave through the nearest face.
        const left = nx - minX;
        const right = maxX - nx;
        const back = nz - minZ;
        const front = maxZ - nz;
        const m = Math.min(left, right, back, front);
        if (m === left) nx = minX - r;
        else if (m === right) nx = maxX + r;
        else if (m === back) nz = minZ - r;
        else nz = maxZ + r;
      }
    }
  }
  nx = clamp(nx, world.bounds.minX + r, world.bounds.maxX - r);
  nz = clamp(nz, world.bounds.minZ + r, world.bounds.maxZ - r);
  if (area) {
    nx = clamp(nx, area.minX + r, area.maxX - r);
    nz = clamp(nz, area.minZ + r, area.maxZ - r);
  }

  // Highest surface under the player: the ground, or a box top they are above.
  let floor = 0, snow = alleyAt(world, nx, nz)?.height ?? 0;
  const sr = r * SUPPORT;
  for (const b of near) {
    if (b.variant === "snowpile") {
      snow = Math.max(snow, pileHeight(b, nx, nz));
      continue;
    }
    const top = b.y + b.hy;
    if (top <= floor || s.y < top - reach) continue;
    const px = clamp(nx, b.x - b.hx, b.x + b.hx);
    const pz = clamp(nz, b.z - b.hz, b.z + b.hz);
    const dx = nx - px;
    const dz = nz - pz;
    if (dx * dx + dz * dz < sr * sr) floor = top;
  }

  floor = Math.max(floor, snow);
  let y = s.y;
  let vy = s.vy;
  let grounded = s.grounded;
  // Up and over: holding jump against a fence or a shed hauls the player up it.
  const climbing = hold && inp.jump && (mx !== 0 || mz !== 0);
  if (grounded && inp.jump) {
    vy = PLAYER.jumpSpeed;
    grounded = false;
  } else if (grounded && y > floor + (snow > 0 && snow === floor ? reach : TOP_EPS)) {
    grounded = false; // walked off an edge
  }
  if (grounded) {
    y = floor;
    vy = 0;
  } else {
    vy -= PLAYER.gravity * dt;
    if (climbing && vy < PLAYER.climbSpeed) vy = PLAYER.climbSpeed;
    y += vy * dt;
    if (vy <= 0 && y <= floor) {
      y = floor;
      vy = 0;
      grounded = true;
    }
  }

  s.x = nx;
  s.z = nz;
  s.y = y;
  s.vy = vy;
  s.grounded = grounded;
  s.climbing = climbing && !grounded;
}

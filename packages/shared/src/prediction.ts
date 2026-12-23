import type { PlowTrack } from "./car";
import { DT } from "./constants";
import { copyState, stepPlayer, type PlayerInput, type PlayerSimState } from "./physics";
import type { Rect, WorldManifest } from "./world";

/** Corrections larger than this teleport instead of easing (meters). */
const SNAP_DISTANCE = 3;
const MAX_PENDING = 90;

/** The same input with the walking and jumping taken out: what someone a driver has hold of can do. */
export function stood(inp: PlayerInput): PlayerInput {
  return { ...inp, mx: 0, mz: 0, jump: false };
}

/**
 * Client-side prediction with server reconciliation for the local player.
 *
 * Each fixed step the client applies its input immediately and remembers it.
 * When the server reports "state after input N", the client rewinds to that
 * state and replays every input newer than N. Any difference from what was
 * predicted becomes a visual offset that decays, so small corrections are
 * invisible and only large ones snap.
 */
export class Predictor {
  readonly state: PlayerSimState;
  /** State one fixed step ago, for render interpolation between steps. */
  readonly prev: PlayerSimState;
  readonly pending: PlayerInput[] = [];
  seq = 0;
  /** Where the player is kept, if anywhere (see huntArea), and whether they are hiding, and so not moving. */
  area: Rect | null = null;
  held = false;
  /** Caught by a driver: they cannot walk or jump, but they still fall. */
  frozen = false;
  /** Multiplies the player's speed (see huntPace). */
  pace = 1;
  plows?: readonly PlowTrack[];
  /** Decaying visual offset left over from the last correction. */
  errX = 0;
  errY = 0;
  errZ = 0;
  /** Size of the most recent correction in meters (diagnostics and tests). */
  lastCorrection = 0;
  maxCorrection = 0;

  constructor(
    private readonly world: WorldManifest,
    initial: PlayerSimState,
  ) {
    this.state = { ...initial };
    this.prev = { ...initial };
  }

  /** Advance one fixed step. Returns the sequenced input to send to the server. */
  step(input: Omit<PlayerInput, "seq">): PlayerInput {
    const full: PlayerInput = { ...input, seq: ++this.seq };
    copyState(this.state, this.prev);
    if (!this.held) stepPlayer(this.state, this.frozen ? stood(full) : full, this.world, DT, this.area, this.pace, this.plows);
    this.pending.push(full);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    return full;
  }

  /** Apply an authoritative state that already includes every input up to `ackSeq`. */
  reconcile(server: PlayerSimState, ackSeq: number): void {
    let drop = 0;
    while (drop < this.pending.length && this.pending[drop]!.seq <= ackSeq) drop++;
    if (drop) this.pending.splice(0, drop);

    const bx = this.state.x;
    const by = this.state.y;
    const bz = this.state.z;
    copyState(server, this.state);
    if (!this.held) for (const inp of this.pending) stepPlayer(this.state, this.frozen ? stood(inp) : inp, this.world, DT, this.area, this.pace, this.plows);

    const dx = bx - this.state.x;
    const dy = by - this.state.y;
    const dz = bz - this.state.z;
    const d = Math.hypot(dx, dy, dz);
    this.lastCorrection = d;
    if (d > this.maxCorrection) this.maxCorrection = d;
    if (d < 1e-6) return;
    if (d > SNAP_DISTANCE) {
      this.errX = this.errY = this.errZ = 0;
      copyState(this.state, this.prev);
      return;
    }
    // Keep the rendered position where it was: shift the blend source by the same
    // amount as the state moved and carry the difference as an offset that decays.
    this.errX += dx;
    this.errY += dy;
    this.errZ += dz;
    this.prev.x -= dx;
    this.prev.y -= dy;
    this.prev.z -= dz;
  }

  /** Call once per rendered frame. */
  decayError(frameSeconds: number): void {
    const k = Math.exp(-frameSeconds * 12);
    this.errX *= k;
    this.errY *= k;
    this.errZ *= k;
  }

  /** Rendered position: blend of the last two steps plus the decaying correction offset. */
  renderPosition(alpha: number, out: { x: number; y: number; z: number }): void {
    const p = this.prev;
    const s = this.state;
    out.x = p.x + (s.x - p.x) * alpha + this.errX;
    out.y = p.y + (s.y - p.y) * alpha + this.errY;
    out.z = p.z + (s.z - p.z) * alpha + this.errZ;
  }
}

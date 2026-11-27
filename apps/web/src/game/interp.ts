export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface Snapshot extends Pose {
  t: number;
}

function lerpAngle(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

/**
 * Timestamped poses for a remote entity. Rendering samples it slightly in the
 * past so there is always a snapshot on either side to blend between.
 */
export class SnapshotBuffer {
  private snaps: Snapshot[] = [];

  push(t: number, x: number, y: number, z: number, yaw: number): void {
    this.snaps.push({ t, x, y, z, yaw });
    if (this.snaps.length > 30) this.snaps.shift();
  }

  /** Fill `out` with the pose at time t. Returns false if nothing has been received yet. */
  sample(t: number, out: Pose): boolean {
    const s = this.snaps;
    const last = s[s.length - 1];
    if (!last) return false;
    // Never extrapolate: past the newest snapshot, hold it.
    let a = last;
    let b = last;
    if (t < last.t) {
      a = s[0]!;
      b = s[0]!;
      for (let i = s.length - 2; i >= 0; i--) {
        if (s[i]!.t <= t) {
          a = s[i]!;
          b = s[i + 1]!;
          break;
        }
      }
    }
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
    out.x = a.x + (b.x - a.x) * k;
    out.y = a.y + (b.y - a.y) * k;
    out.z = a.z + (b.z - a.z) * k;
    out.yaw = lerpAngle(a.yaw, b.yaw, k);
    return true;
  }
}

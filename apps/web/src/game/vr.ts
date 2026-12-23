import { DRIVER, DT, SNOW, type ThrowMessage } from "@lansdale/shared";

export function snap(axis: number, latched: boolean) {
  if (Math.abs(axis) < 0.35) return { turn: 0, latched: false };
  if (latched || Math.abs(axis) < 0.75) return { turn: 0, latched };
  return { turn: -Math.sign(axis) * Math.PI / 6, latched: true };
}

type Direction = { x: number; y: number; z: number };

export function release(velocity: Direction, ray: Direction, rotation: number, charge: number, left = false): Required<ThrowMessage> {
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const swing = speed >= 1.2;
  const { x, y, z } = swing ? velocity : ray;
  const angle = Math.atan2(y, Math.hypot(x, z));
  // Give physical throws a little lift. Pointing down deliberately still works in aim mode.
  const pitch = swing ? Math.max(0.14, angle + 0.09) : angle + 0.21;
  const yaw = rotation + Math.atan2(-x, -z);
  return {
    left,
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch: Math.max(SNOW.minPitch, Math.min(SNOW.maxPitch, pitch)),
    power: swing ? Math.min(1, speed / 6) : charge,
  };
}

// Keep a short history of the forward stroke. Trigger release often arrives
// during the downward follow-through. Ignore the backswing and tracking jumps.
export class ThrowStroke {
  private elapsed = 0;
  private samples: { time: number; position: Direction }[] = [];
  private strokes: { time: number; velocity: Direction; score: number }[] = [];

  clear() {
    this.samples.length = this.strokes.length = this.elapsed = 0;
  }

  sample(position: Direction, head: Direction, dt: number): Direction {
    if (dt <= 0 || dt > 0.1) this.clear();
    this.elapsed += dt;
    const now = this.elapsed;
    while (this.samples.length > 1 && this.samples[1]!.time <= now - 0.035) this.samples.shift();
    const start = this.samples[0];
    const { x, y, z } = position;
    this.samples.push({ time: now, position: { x, y, z } });
    if (start && now - start.time >= 0.022) {
      const t = now - start.time;
      const vx = (x - start.position.x) / t;
      const vy = (y - start.position.y) / t;
      const vz = (z - start.position.z) / t;
      const horizontal = Math.hypot(vx, vz);
      const forward = vx * head.x + vz * head.z;
      if (horizontal >= 1.35 && forward > 0.15 * horizontal && Math.hypot(horizontal, vy) < 16) {
        const score = horizontal + 0.25 * forward - 0.6 * Math.max(0, -vy);
        this.strokes.push({ time: now, velocity: { x: vx, y: vy, z: vz }, score });
      }
    }
    while (this.strokes.length && now - this.strokes[0]!.time > 0.125) this.strokes.shift();
    let best;
    for (const stroke of this.strokes) if (!best || stroke.score > best.score) best = stroke;
    return best?.velocity ?? { x: 0, y: 0, z: 0 };
  }
}

// Move the XR origin only. The headset always controls the view direction.
export function catchFlight(remaining: number, reduced: boolean) {
  if (reduced || !Number.isFinite(remaining)) return { lift: 0, back: 0, fade: 0 };
  const t = Math.max(0, Math.min(1, (DRIVER.caughtTicks * DT - remaining - 0.5) / 13));
  const ease = t * t * (3 - 2 * t);
  return { lift: 5 * ease, back: 2 * ease, fade: Math.max(0, Math.min(1, (0.85 - remaining) / 0.55)) };
}

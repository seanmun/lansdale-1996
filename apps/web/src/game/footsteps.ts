// Six individual strikes per section, in seconds in the decoded mono bank.
export const steps = {
  walk: { start: 0, length: 0.5 },
  run: { start: 3, length: 0.32 },
  chase: { start: 4.92, length: 0.28 },
};

// The Web Audio listener faces -Z. Rotate the source into the player's
// head space so turning in place works without moving the orbit camera.
export function chasePosition(dx: number, dy: number, dz: number, yaw: number) {
  const d = Math.hypot(dx, dy, dz);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    x: dx * c - dz * s,
    y: dy - 1.4,
    z: dx * s + dz * c,
    gain: 0.95 * Math.max(0, 1 - d / 26) / (1 + (d / 8) ** 2),
  };
}

import { noise, smooth } from "./snowNoise";

export const hill = {
  id: "pool-sled-hill", minX: -121, maxX: -99.5, minZ: 663.55, maxZ: 666.85,
  height: 1.95, x: -115.6, z: 665.2,
};
const slope = 12, glide = 2.7;
const push = 2.25;
const acceleration = 9.81 * hill.height / slope - 0.22;
const speed = Math.sqrt(push ** 2 + 2 * acceleration * slope);
const descent = (speed - push) / acceleration;
const braking = 2 * glide / speed;
export const rideDuration = descent + braking;

export function sledX(seconds: number) {
  const t = Math.max(0, seconds);
  if (t < descent) return hill.x + push * t + acceleration * t * t / 2;
  const remaining = Math.max(0, 1 - (t - descent) / braking);
  return hill.x + slope + glide * (1 - remaining ** 2);
}

export function hillSurface() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const cols = 65;
  for (let row = 0; row <= 30; row++) {
    const z = (row - 15) * (hill.maxZ - hill.minZ) / 30;
    for (let col = 0; col < cols; col++) {
      const x = (col / (cols - 1) - 0.5) * (hill.maxX - hill.minX);
      const d = x + (hill.maxX + hill.minX) / 2 - hill.x;
      const rough = noise(x, z * 2) - 0.5;
      const shoulder = smooth((Math.abs(z) - 0.62) / (1 + rough * 0.06));
      const ramp = smooth((d + hill.x - hill.minX) / 4.7);
      const grade = 1 - smooth(d / slope);
      const groove = Math.max(0, 1 - Math.abs(Math.abs(z) - 0.22) / 0.14) * ramp;
      const y = ramp * grade * (1 - shoulder) * (hill.height + rough * shoulder * 0.42 - groove * 0.024);
      positions.push(x, y - 0.06 * (1 - ramp * grade * (1 - shoulder)), z);
      const tint = 0.95 - groove * 0.24 + rough * 0.06;
      colors.push(tint, tint + 0.025, 1 - groove * 0.09);
      const i = row * cols + col;
      if (row && col) indices.push(i-cols-1,i-1,i, i-cols-1,i,i-cols);
    }
  }
  return { positions, colors, indices, seed: 31, width: 1 };
}

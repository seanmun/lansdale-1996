import { describe, expect, it } from "vitest";
import { SnapshotBuffer, type Pose } from "./interp";

const pose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0 });

describe("SnapshotBuffer", () => {
  it("reports nothing until a snapshot arrives", () => {
    expect(new SnapshotBuffer().sample(0, pose())).toBe(false);
  });

  it("blends between the two snapshots around the sample time", () => {
    const b = new SnapshotBuffer();
    b.push(0, 0, 0, 0, 0);
    b.push(50, 1, 0, 2, 0);
    b.push(100, 2, 0, 4, 0);
    const out = pose();
    b.sample(75, out);
    expect(out.x).toBeCloseTo(1.5);
    expect(out.z).toBeCloseTo(3);
  });

  it("holds the newest pose rather than extrapolating, and the oldest before history starts", () => {
    const b = new SnapshotBuffer();
    b.push(100, 1, 0, 0, 0);
    b.push(150, 2, 0, 0, 0);
    const out = pose();
    b.sample(500, out);
    expect(out.x).toBe(2);
    b.sample(0, out);
    expect(out.x).toBe(1);
  });

  it("turns the short way across the -pi/pi seam", () => {
    const b = new SnapshotBuffer();
    b.push(0, 0, 0, 0, Math.PI - 0.1);
    b.push(100, 0, 0, 0, -Math.PI + 0.1);
    const out = pose();
    b.sample(50, out);
    expect(Math.abs(Math.abs(out.yaw) - Math.PI)).toBeLessThan(1e-9);
  });

  it("moves in small steps when sampled every frame across irregular arrivals", () => {
    const b = new SnapshotBuffer();
    // 20 Hz updates of something moving 7.5 m/s, arriving with +-15 ms jitter.
    const arrivals = [0, 62, 95, 160, 195, 262, 300, 345, 410, 450];
    arrivals.forEach((t, i) => b.push(t, i * 0.375, 0, 0, 0));
    const out = pose();
    let prev = NaN;
    let maxStep = 0;
    for (let t = 100; t <= 550; t += 16.7) {
      b.sample(t - 100, out);
      if (!Number.isNaN(prev)) maxStep = Math.max(maxStep, Math.abs(out.x - prev));
      prev = out.x;
    }
    expect(maxStep).toBeLessThan(0.25);
  });
});

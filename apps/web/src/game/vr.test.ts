import { expect, it } from "vitest";
import { SNOW } from "@lansdale/shared";
import { release, snap } from "./vr";

const forward = { x: 0, y: 0, z: -1 };

it("turns once until the stick comes back to center", () => {
  expect(snap(1, false).turn).toBeCloseTo(-Math.PI / 6);
  expect(snap(1, true).turn).toBe(0);
  expect(snap(0.4, true).latched).toBe(true);
  expect(snap(0, true).latched).toBe(false);
  expect(snap(-1, false).turn).toBeCloseTo(Math.PI / 6);
});

it("uses the controller ray and charge for a gentle release", () => {
  const shot = release(forward, forward, Math.PI / 2, 0.7);
  expect(shot.yaw).toBeCloseTo(Math.PI / 2);
  expect(shot.pitch).toBeCloseTo(0.21);
  expect(shot.power).toBe(0.7);
});

it("maps the swing to world space and respects launch limits", () => {
  const shot = release({x:3,y:0,z:0}, forward, Math.PI / 2, 1);
  expect(shot.yaw).toBeCloseTo(0);
  expect(shot.power).toBe(0.5);
  const high = release({x:0,y:10,z:-1}, forward, 0, 0);
  expect(high.pitch).toBe(SNOW.maxPitch);
  expect(high.power).toBe(1);
});

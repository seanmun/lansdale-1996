import { expect, test } from "vitest";
import { Anim, SnowState } from "@lansdale/shared";
import { faceController } from "./seanFace";

const idle = { anim: Anim.Idle, snow: SnowState.None, aiming: false, sinceHit: Infinity, sinceThrow: Infinity };

test("Sean blinks, glances and refocuses without affecting another player", () => {
  const a = faceController();
  const b = faceController();
  a.update(idle, 2.11);
  expect(a.value.x).toBe(1);
  expect(b.value.x).toBe(0);
  a.update(idle, 0.25);
  expect(a.value.x).toBe(0);
  expect(a.value.y).toBeLessThan(-0.9);
  a.update({ ...idle, aiming: true }, 0.6);
  expect(a.value.z).toBeGreaterThan(0.99);
  expect(Math.abs(a.value.y)).toBeLessThan(0.01);
});

test("Sean flinches on impact and recovers", () => {
  const face = faceController();
  face.update({ ...idle, sinceHit: 0.05 }, 0.05);
  expect(face.value.x).toBe(1);
  expect(face.value.w).toBeLessThan(0);
  face.update(idle, 1);
  expect(face.value.x).toBe(0);
  expect(face.value.w).toBeGreaterThan(0);
});

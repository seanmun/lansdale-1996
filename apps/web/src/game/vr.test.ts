import { expect, it } from "vitest";
import { SNOW } from "@lansdale/shared";
import { catchFlight, release, snap, ThrowStroke } from "./vr";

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

it("keeps a forward throw through a late downward follow-through at Quest frame rates", () => {
  for (const hz of [72, 90, 120]) {
    const stroke = new ThrowStroke();
    let velocity = forward;
    for (let i = 0; i < hz * 0.16; i++) {
      const t = i / hz;
      velocity = stroke.sample({
        x: 0, y: 1.5 + Math.min(t,0.08) - 5 * Math.max(0,t-0.08), z: -4 * Math.min(t,0.08),
      }, forward, 1 / hz);
    }
    const shot = release(velocity, {x:0,y:-1,z:0}, 0, 0);
    expect(shot.pitch).toBeGreaterThan(0.2);
    expect(shot.power).toBeGreaterThan(0.6);
  }
});

it("rejects the backswing and expires old motion for a steady charged shot", () => {
  const stroke = new ThrowStroke();
  let v = forward;
  for (let i=0;i<10;i++) v = stroke.sample({x:0,y:0,z:i*0.04}, forward, 0.01);
  expect(v.z).toBe(0);
  for (let i=9;i>=0;i--) v = stroke.sample({x:0,y:0,z:i*0.04}, forward, 0.01);
  expect(v.z).toBeCloseTo(-4);
  for (let i=0;i<20;i++) v = stroke.sample({x:0,y:0,z:0}, forward, 0.01);
  expect(release(v, forward, 0, 1).power).toBe(1);
  expect(release(v, forward, 0, 1).pitch).toBeCloseTo(0.21);
});

it("rises gently after impact and fades before the respawn", () => {
  expect(catchFlight(15, false).lift).toBe(0);
  expect(catchFlight(8, false).lift).toBeCloseTo(2.5);
  expect(catchFlight(0.2, false)).toEqual({lift:5, back:2, fade:1});
  expect(catchFlight(0.2, true)).toEqual({lift:0, back:0, fade:0});
});

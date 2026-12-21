import * as THREE from "three";
import { expect, test } from "vitest";
import { winterGear } from "./winterGear";

test("winter gear preserves the source, skin weights and left/right symmetry", () => {
  const geometry = new THREE.BufferGeometry();
  const points = [0.7, 1.07, 0.02, -0.7, 1.07, 0.02, 0, 1.4, 0.1];
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1,0,0,0, 1,0,0,0, 1,0,0,0], 4));
  const mesh = new THREE.SkinnedMesh(geometry);
  mesh.bind(new THREE.Skeleton([new THREE.Bone()]));
  const result = winterGear(mesh);
  expect(winterGear(mesh)).toBe(result);
  expect(geometry.hasAttribute("restPosition")).toBe(false);
  expect(result.getAttribute("restPosition").array).toEqual(geometry.getAttribute("position").array);
  expect(result.getAttribute("skinWeight").array).toEqual(geometry.getAttribute("skinWeight").array);
  const pos = result.getAttribute("position");
  expect(pos.getX(0)).toBe(-pos.getX(1));
  expect(pos.getY(0)).toBeLessThan(1.07);
  expect(pos.getY(2)).toBeCloseTo(1.4);
});

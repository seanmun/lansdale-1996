import { expect, test } from "vitest";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { hill, rideDuration, sledX, DT, canPackAt, pileHeight, stepPlayer, type WorldManifest } from "@lansdale/shared";
import { lansdale } from "@lansdale/world";
import { pileGeometry } from "./snowPile";

test("landings follow the visible bank from skirt to crest, including overlaps", () => {
  const banks = lansdale.boxes.filter(b => b.variant === "snowpile");
  const material = new MeshBasicMaterial({side: DoubleSide});
  const meshes = banks.map(b => {
    const geometry = pileGeometry(b);
    // The loose grit added after the mound is decorative.
    geometry.setDrawRange(0, geometry.userData.surfaceCount);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(b.x, 0, b.z);
    mesh.updateMatrixWorld();
    return mesh;
  });
  const world: WorldManifest = { ...lansdale, boxes: banks };
  const ray = new Raycaster(new Vector3(), new Vector3(0,-1,0));
  const input = { seq: 0, mx: 0, mz: 0, yaw: 0, jump: false, sprint: false };
  expect(banks.some(b => b.id.startsWith("pool-lot-"))).toBe(true);
  for (const b of banks) {
    for (const t of [-1.1,-0.87,-0.51,0,0.65,0.92,1.15]) {
      const x = b.x + t*b.hx, z = b.z + t*b.hz*0.7;
      ray.ray.origin.set(x, 5, z);
      const height = Math.max(0, ray.intersectObjects(meshes, false)[0]?.point.y ?? 0);
      const player = { x, y: 4, z, vy: 0, grounded: false };
      for (let i = 0; i < 30; i++) stepPlayer(player, input, world, DT);
      expect(player.grounded).toBe(true);
      expect(player.y, b.id).toBeCloseTo(height, 4);
    }
  }
  material.dispose();
  meshes.forEach(m => m.geometry.dispose());
});

test.each([false, true])("jump lands on the pool bank slope and allows packing (sprint %s)", sprint => {
  const b = lansdale.boxes.find(b => b.id === "pool-lot-n-1")!;
  const player = { x: b.x, y: 0, z: b.z + (sprint ? 4.95 : 3.25), vy: 0, grounded: true };
  for (let tick = 0; tick < 60; tick++) {
    stepPlayer(player, { seq: tick, mx: 0, mz: tick < 17 ? 1 : 0, yaw: 0, jump: tick === 0, sprint }, lansdale, DT);
    if (tick === 0) expect(player.grounded).toBe(false);
  }
  expect(player.grounded).toBe(true);
  expect(player.y).toBeGreaterThan(0.05);
  expect(player.y).toBeLessThan(b.hy * 2 - 0.1);
  expect(player.y).toBeCloseTo(pileHeight(b, player.x, player.z), 5);
  expect(canPackAt(lansdale, [], player.x, player.z, player.y)).toBe(true);
});

test("pool sled track descends for 3–4 seconds and can be climbed again", () => {
  const bank = lansdale.boxes.find(b => b.id === hill.id)!;
  expect(rideDuration).toBeGreaterThan(3);
  expect(rideDuration).toBeLessThan(4);
  let y = hill.height, x = hill.x;
  for (let t = 0; t <= rideDuration + DT; t += DT) {
    const nextX = sledX(t);
    const nextY = pileHeight(bank,nextX,hill.z);
    expect(nextY).toBeLessThanOrEqual(y + 0.001);
    expect(nextX).toBeGreaterThanOrEqual(x);
    x = nextX;
    y = nextY;
  }
  expect(y).toBe(0);
  const player = {x,y,z:hill.z,vy:0,grounded:true};
  for (let seq=0; seq<180 && player.x>hill.x; seq++) {
    stepPlayer(player,{seq,mx:0,mz:1,yaw:Math.PI/2,sprint:false,jump:false},lansdale,DT);
  }
  expect(player.x).toBeLessThanOrEqual(hill.x);
  expect(player.y).toBeCloseTo(hill.height,1);
});

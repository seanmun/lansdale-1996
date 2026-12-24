import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { pileSurface, snowHash as hash } from "@lansdale/shared";

// Sparse smoother grains catch the directional light. Mipmaps soften them at distance.
function iceGrains() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) pixels[i * 4 + 1] = hash(i, 17) < 0.055 ? 58 : 240;
  const map = new THREE.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

export const grainRoughness = iceGrains();
const clod = new THREE.IcosahedronGeometry(1, 0).getAttribute("position");

export function pileGeometry(box: Pick<WorldBox, "x" | "z" | "hx" | "hy" | "hz"> & { id?: string }) {
  const { positions, indices, colors, seed, width } = pileSurface(box);
  const surfaceCount = indices.length;
  // Append the faceted pieces to the same mesh, partially buried in the pavement.
  const count = box.id === "pool-sled-hill" || box.id === "fairview-field" ? 0 : 18 + Math.floor(hash(seed, 5) * 14);
  for (let n = 0; n < count; n++) {
    const random = (key: number) => hash(seed + n, 100 + key);
    const angle = (n + random(0)) * Math.PI * 2 / count;
    const u = Math.cos(angle), v = Math.sin(angle);
    const scale = (width + 0.14) / Math.pow(u ** 4 + v ** 4, 0.25);
    const spread = random(1) ** 2 * 0.55;
    const x = u * (box.hx * scale + spread), z = v * (box.hz * scale + spread);
    const size = (0.055 + random(2) ** 2 * 0.24) * (1 - spread);
    const tint = 0.35 + random(3) * 0.48;
    const point = new THREE.Vector3();
    const rotation = new THREE.Euler(random(4), angle, random(5));
    for (let k = 0; k < clod.count; k++) {
      point.fromBufferAttribute(clod, k).applyEuler(rotation);
      indices.push(positions.length / 3);
      positions.push(x + point.x * size, size * (0.32 + point.y * 0.78), z + point.z * size);
      const light = tint + point.y * 0.15;
      colors.push(light, light + 0.01, light + 0.03);
    }
  }
  const uv = new Float32Array(positions.length / 3 * 2);
  for (let i = 0; i < positions.length / 3; i++) {
    const y = positions[3 * i + 1]!;
    uv[i * 2] = positions[3 * i]! + y * 0.4;
    uv[i * 2 + 1] = positions[3 * i + 2]! + y * 0.7;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.userData.surfaceCount = surfaceCount;
  geometry.computeVertexNormals();
  return geometry;
}

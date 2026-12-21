import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import { hash, noise, smooth } from "./snowNoise";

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

/** One continuous plow heap. Only the rendered surface varies; the shared box
 * still defines cover and the reach for packing snowballs. */
export function pileGeometry(box: Pick<WorldBox, "x" | "z" | "hx" | "hy" | "hz">) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const sides = 40, rings = 13;
  const seed = Math.round(box.x * 100) * 7919 + Math.round(box.z * 100);
  const height = box.hy * 2 * (0.96 + hash(seed, 1) * 0.09);
  const shoulder = 0.08 + hash(seed, 2) * 0.22;
  const skew = (hash(seed, 3) - 0.5) * 0.45;
  const width = 1.08 + hash(seed, 4) * 0.12;
  const drift = noise(box.x, box.z) - 0.5;
  positions.push(skew * box.hx, height, drift * box.hz * 0.4);
  colors.push(0.94, 0.96, 1);
  for (let row = 1; row <= rings; row++) {
    const r = row / rings;
    const start = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = i * Math.PI * 2 / sides;
      const u = Math.cos(a), v = Math.sin(a);
      // A squared-off footprint lets adjacent heaps meet along the curb.
      const radius = r / Math.pow(u ** 4 + v ** 4, 0.25);
      const x = box.hx * u * radius, z = box.hz * v * radius;
      const wx = x + box.x, wz = z + box.z;
      const ridge = noise(wx * 2, wz * 2) - 0.5;
      const chunks = noise(wx * 6, wz * 6) - 0.5;
      const apron = width + 0.19 * r + ridge * 0.21 + chunks * 0.1;
      const profile = 1 - smooth((r - shoulder) / (1.04 - shoulder));
      const rough = (ridge * 0.41 + chunks * 0.28 + drift * u * 0.32 + (hash(seed + row, i) - 0.5) * 0.095) * Math.sin(r * Math.PI);
      const crest = 0.96 + 0.16 * ridge + 0.1 * chunks;
      const y = (profile * crest + rough * (1 - 0.6 * profile)) * height - 0.05 * r;
      positions.push(x * apron + skew * box.hx * profile, y, z * apron + drift * box.hz * 0.4 * profile);
      // Road grit in the bottom layers, broken up by seams of cleaner snow.
      const layer = Math.sin(34 * y / height + ridge * 3 + drift * 5);
      const dirt = smooth((r - 0.32) * 1.65 + chunks * 0.62 + layer * 0.19);
      const salt = smooth((layer - 0.55) * 2.2) * dirt;
      const value = 0.93 - dirt * 0.72 + salt * 0.28 + chunks * 0.13;
      colors.push(value, value + 0.02 - dirt * 0.045, value + 0.06 - dirt * 0.12);
      const j = start + i, next = start + (i + 1) % sides;
      if (row === 1) indices.push(0, next, j);
      else indices.push(j - sides, next, j, j - sides, next - sides, next);
    }
  }
  // Append the faceted pieces to the same mesh, partially buried in the pavement.
  const count = 18 + Math.floor(hash(seed, 5) * 14);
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
  geometry.computeVertexNormals();
  return geometry;
}

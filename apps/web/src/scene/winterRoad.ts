import * as THREE from "three";
import { TICK_RATE, type Rect } from "@lansdale/shared";
import { hash, noise, smooth } from "./snowNoise";

const LENGTH = 32;

// One shared tile for the neighbourhood. Sample along the street in world metres
// so the tracks meet exactly where the renderer splits it into sections.
export function roadMaterial(stormTick: () => number) {
  const width = 256, height = 1024;
  const paint = new Uint8Array(width * height * 4);
  const gloss = new Uint8Array(paint.length);
  for (let j = 0; j < height; j++) {
    const v = j / height;
    const drift = 0.16 * (noise(2, v * 5, 5) - 0.5);
    for (let i = 0; i < width; i++) {
      const x = ((i + 0.5) / width - 0.5) * 6.5;
      const grit = hash(i, j) - 0.5;
      const lumps = noise(i / 5, v * 128, 128) - 0.5;
      const wet = noise(i / 23, v * 24, 24);
      const grain = lumps * 0.09 + grit * 0.045;
      const lane = Math.abs(x + drift) - 1.6;
      const distance = Math.abs(Math.abs(lane) - 0.75);
      const rut = smooth((0.32 - distance + grain) / 0.19);
      const tread = Math.cos((v * 220 + Math.abs(lane) * 3) * Math.PI * 2);
      const track = rut * (0.56 + wet * 0.46 + tread * 0.055);
      const slush = smooth((Math.abs(x) - 2.48 + grain * 3 + wet * 0.24) / 0.61);
      const melt = noise(i / 46, v * 13, 13) * 0.55 + wet * 0.45;
      const ice = smooth((melt + grain * 1.6 + lumps * 0.12 - 0.65) * 6) * (1 - slush);
      const shade = 216 + grain * 220 - track * 54 - slush * (46 + lumps * 60) - ice * 19;
      const p = (j * width + i) * 4;
      paint[p] = shade - ice * 9;
      paint[p + 1] = shade + 7 - slush * 9;
      paint[p + 2] = shade + 14 + ice * 9 - slush * 22;
      paint[p + 3] = 255;
      gloss[p + 1] = 245 - ice * 178 - slush * 60;
    }
  }
  const map = new THREE.DataTexture(paint, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.DataTexture(gloss, width, height);
  for (const texture of [map, roughnessMap]) {
    texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }
  const material = new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1 });
  // Fade old tire grooves and ice under fresh powder using the shared game clock.
  material.onBeforeCompile = shader => {
    shader.uniforms.freshSnow = {
      get value() {
        const tick = stormTick();
        return Number.isFinite(tick) ? smooth(tick / (120 * TICK_RATE)) : 0;
      },
    };
    shader.fragmentShader = "uniform float freshSnow;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", `
        #include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.79,0.85,0.92), freshSnow * 0.48);
      `)
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.97, freshSnow);
      `)
      .replace("#include <opaque_fragment>", `
        float grazing = 1.0-abs(dot(normal,normalize(vViewPosition)));
        float sheen = (1.-smoothstep(.32,.8,roughnessFactor))*grazing*grazing;
        outgoingLight += vec3(.18,.26,.36)*sheen*min(1.,outgoingLight.b*5.);
        #include <opaque_fragment>
      `);
  };
  return material;
}

export interface StreetPiece {
  road: Rect;
  rect: Rect;
  openings: Rect[];
}

export function roadSurface({ road, rect }: StreetPiece) {
  const alongX = road.maxX - road.minX > road.maxZ - road.minZ;
  const g = new THREE.PlaneGeometry(rect.maxX - rect.minX, rect.maxZ - rect.minZ).rotateX(-Math.PI / 2);
  g.translate((rect.minX + rect.maxX) / 2, alongX ? 0.018 : 0.016, (rect.minZ + rect.maxZ) / 2);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position!.count; i++) {
    const x = position!.getX(i), z = position!.getZ(i);
    const u = alongX ? (z - road.minZ) / (road.maxZ - road.minZ) : (x - road.minX) / (road.maxX - road.minX);
    uv!.setXY(i, u, (alongX ? x : z) / LENGTH);
  }
  return g;
}

// Low, irregular ridges just inside the curb. The centre of the road stays
// below the live plow trail, and entrances slope back down to pavement.
export function curbBanks({ road, rect, openings }: StreetPiece) {
  const alongX = road.maxX - road.minX > road.maxZ - road.minZ;
  const start = alongX ? rect.minX : rect.minZ;
  const end = alongX ? rect.maxX : rect.maxZ;
  const segments = Math.ceil((end - start) * 4);
  const banks: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const edge = alongX ? (side < 0 ? road.minZ : road.maxZ) : (side < 0 ? road.minX : road.maxX);
    if (alongX ? edge < rect.minZ || edge > rect.maxZ : edge < rect.minX || edge > rect.maxX) continue;
    const g = new THREE.PlaneGeometry(1, 1, 4, segments);
    const colors = new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count * 3), 3);
    for (let j = 0; j <= segments; j++) {
      const t = start + (end - start) * j / segments;
      const x = alongX ? t : edge, z = alongX ? edge : t;
      let gap = alongX ? Math.min(t - road.minX, road.maxX - t) : Math.min(t - road.minZ, road.maxZ - t);
      for (const r of openings) gap = Math.min(gap, Math.max(r.minX - x, x - r.maxX, r.minZ - z, z - r.maxZ));
      const pile = noise(x / 3, z / 3);
      const crest = noise(x * 1.3, z * 1.3);
      const height = smooth(gap / 1.6) * smooth((pile + 0.3 * crest - 0.22) * 2.1)
        * (0.07 + 0.23 * pile + 0.15 * crest);
      for (let k = 0; k <= 4; k++) {
        const i = j * 5 + k;
        const f = side === (alongX ? 1 : -1) ? k / 4 : 1 - k / 4;
        const grain = noise(x * 4 + f * 7, z * 4);
        const across = edge - side * f * (0.24 + 0.31 * pile + grain * 0.2 + crest * 0.1);
        const y = height * Math.sin(Math.PI * f) * (0.51 + grain * 0.72);
        g.attributes.position!.setXYZ(i, alongX ? t : across, y, alongX ? across : t);
        const light = 0.94 - 0.54 * f * f - grain * 0.22;
        colors.setXYZ(i, light, light + 0.015, light + 0.06 - f * 0.08);
      }
    }
    g.setAttribute("color", colors);
    g.computeVertexNormals();
    banks.push(g);
  }
  return banks;
}

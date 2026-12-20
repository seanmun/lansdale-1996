import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Game } from "../game/Game";

/** Metres of pool one copy of the texture covers. */
const TILE = 14;
/** The ice over deeper water is darker: the 3 ft end, the 5 ft end, the diving well. */
const TINTS = ["#f4fbfd", "#dcedf5", "#bcd8e8", "#f8fdff"];

/** Seeded, so the cracks are where they were last time. */
function rng(seed: number): () => number {
  let h = seed;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Pond ice from above: cloudy patches, trapped bubbles, long cracks with finer ones off them, and wind-blown snow. */
function iceTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rnd = rng(1996);
  ctx.fillStyle = "#dfe9ee";
  ctx.fillRect(0, 0, size, size);
  // Everything is drawn nine times over, shifted by a tile, so the texture repeats without a seam.
  const tiled = (draw: (ox: number, oy: number) => void) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy);
  };
  // Darker, clearer patches where you can see down into the water, and milky ones.
  for (let i = 0; i < 46; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 60 + rnd() * 170;
    const dark = rnd() < 0.55;
    tiled((ox, oy) => {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, dark ? "rgba(96,128,150,0.30)" : "rgba(255,255,255,0.34)");
      g.addColorStop(1, dark ? "rgba(96,128,150,0)" : "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
  // Bubbles frozen in.
  for (let i = 0; i < 520; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 0.8 + rnd() * 2.6;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.45})`;
    tiled((ox, oy) => {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  // Cracks: a wandering line, a bright core on a soft pale one, with short ones branching off.
  const crack = (x: number, y: number, a: number, len: number, width: number, depth: number) => {
    const pts: [number, number][] = [[x, y]];
    for (let d = 0; d < len; d += 22) {
      a += (rnd() - 0.5) * 0.7;
      x += Math.cos(a) * 22;
      y += Math.sin(a) * 22;
      pts.push([x, y]);
      if (depth < 2 && rnd() < 0.22) crack(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.8), len * 0.35, width * 0.6, depth + 1);
    }
    for (const [w, style] of [[width * 5, "rgba(255,255,255,0.10)"], [width, "rgba(255,255,255,0.85)"]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineJoin = "round";
      tiled((ox, oy) => {
        ctx.beginPath();
        pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + ox, py + oy) : ctx.moveTo(px + ox, py + oy)));
        ctx.stroke();
      });
    }
  };
  for (let i = 0; i < 9; i++) crack(rnd() * size, rnd() * size, rnd() * Math.PI * 2, 380 + rnd() * 520, 1.6 + rnd() * 1.4, 0);
  // Skate and boot scuffs: faint straight scratches.
  for (let i = 0; i < 70; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const a = rnd() * Math.PI;
    const len = 30 + rnd() * 110;
    ctx.strokeStyle = `rgba(255,255,255,${0.1 + rnd() * 0.18})`;
    ctx.lineWidth = 1;
    tiled((ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      ctx.stroke();
    });
  }
  // Snow the wind has left in streaks.
  for (let i = 0; i < 22; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 90 + rnd() * 200;
    const h = 14 + rnd() * 34;
    tiled((ox, oy) => {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, w / 2);
      g.addColorStop(0, "rgba(255,255,255,0.75)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(0.35);
      ctx.scale(1, h / w);
      ctx.translate(-(x + ox), -(y + oy));
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - w / 2, y + oy - w / 2, w, w);
      ctx.restore();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** The frozen pool: hard, shiny ice laid over each part of it, with a pale rim of snow where it meets the deck. */
export function Ice({ game }: { game: Game }) {
  const pig = game.world.pig;
  const made = useMemo(() => {
    if (!pig) return null;
    const parts = [...pig.ice, ...(pig.frozen ?? [])];
    const map = iceTexture();
    const meshes = parts.map((r, i) => {
      const w = r.maxX - r.minX;
      const d = r.maxZ - r.minZ;
      const geometry = new THREE.PlaneGeometry(w, d);
      // Texture laid out in world metres, so the cracks run on from one part of the pool into the next.
      const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
      for (let n = 0; n < uv.count; n++) uv.setXY(n, (r.minX + uv.getX(n) * w) / TILE, (r.minZ + (1 - uv.getY(n)) * d) / TILE);
      // A modest sheen: a physically shiny surface throws a glare off the low sun that the glow pass blows right out.
      const material = new THREE.MeshPhongMaterial({ color: TINTS[Math.min(i, TINTS.length - 1)], map, specular: "#1c2830", shininess: 30 });
      return { geometry, material, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
    });
    return { map, meshes };
  }, [pig]);
  useEffect(
    () => () => {
      made?.map.dispose();
      for (const m of made?.meshes ?? []) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    [made],
  );
  if (!made) return null;
  return (
    <>
      {made.meshes.map((m, i) => (
        <mesh key={i} geometry={m.geometry} material={m.material} position={[m.x, 0.046, m.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      ))}
    </>
  );
}

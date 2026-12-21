import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WorldBox } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { daylight } from "./Sky";

/** Sodium-vapour orange, as street lighting was in 1996. */
const SODIUM = "#ffb057";
const ARM = 1.7;
/** Real lights are expensive, so only the lamps nearest the player get one. */
const REAL_LIGHTS = 5;
/** Lamps further away than this are not drawn at all. */
const DRAW_RADIUS = 190;

export const isLamp = (box: WorldBox) => box.variant?.startsWith("lamp") ?? false;

interface LampSpot {
  box: WorldBox;
  /** Unit direction of the arm, or zero for a post-top lamp. */
  dx: number;
  dz: number;
  /** Where the light comes from. */
  hx: number;
  hy: number;
  hz: number;
  /** Centre and size of the pool of light on the ground. */
  gx: number;
  gz: number;
  pool: number;
  /** Where a real light goes when this lamp is one of the nearest. */
  lx: number;
  ly: number;
  lz: number;
  /** A floodlight aimed at a spot some way off, rather than a street lamp lighting its own foot. */
  flood: boolean;
}

function spot(box: WorldBox): LampSpot {
  const aim = /^lamp-spot:(-?[\d.]+),(-?[\d.]+)$/.exec(box.variant ?? "");
  if (aim) {
    const ax = Number(aim[1]);
    const az = Number(aim[2]);
    const d = Math.hypot(ax - box.x, az - box.z) || 1;
    const ux = (ax - box.x) / d;
    const uz = (az - box.z) / d;
    const top = box.hy * 2;
    // The lit patch falls on the target; the real light hangs part-way along the beam.
    return {
      box, dx: 0, dz: 0, flood: true,
      hx: box.x + ux * 0.35, hy: top - 0.1, hz: box.z + uz * 0.35,
      gx: ax, gz: az, pool: 17,
      lx: box.x + (ax - box.x) * 0.6, ly: 4.5, lz: box.z + (az - box.z) * 0.6,
    };
  }
  const dir: Record<string, [number, number]> = { "lamp-n": [0, -1], "lamp-s": [0, 1], "lamp-e": [1, 0], "lamp-w": [-1, 0] };
  const [dx, dz] = dir[box.variant ?? ""] ?? [0, 0];
  const top = box.hy * 2;
  const hx = box.x + dx * ARM;
  const hy = dx || dz ? top - 0.15 : top + 0.25;
  const hz = box.z + dz * ARM;
  return { box, dx, dz, hx, hy, hz, gx: hx, gz: hz, pool: 19, lx: hx, ly: hy - 0.3, lz: hz, flood: false };
}

function radialTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** Street lamps: poles by day; at night a glowing head, a pool of light on the ground and real light nearby. */
export function Lamps({ game }: { game: Game }) {
  const spots = useMemo(() => game.world.boxes.filter(isLamp).map(spot), [game.world]);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const order = useRef<LampSpot[]>([]);
  const [near, setNear] = useState<LampSpot[]>([]);
  const nearKey = useRef("");
  const nextSort = useRef(0);

  const mats = useMemo(() => {
    const tex = radialTexture();
    return {
      tex,
      pole: new THREE.MeshStandardMaterial({ color: "#4a4f57", roughness: 0.7, metalness: 0.3 }),
      lens: new THREE.MeshStandardMaterial({ color: "#d9d2c0", emissive: SODIUM, emissiveIntensity: 0 }),
      pool: new THREE.MeshBasicMaterial({
        map: tex,
        color: SODIUM,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      glow: new THREE.SpriteMaterial({
        map: tex,
        color: SODIUM,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    };
  }, []);
  useEffect(
    () => () => {
      mats.tex.dispose();
      for (const m of [mats.pole, mats.lens, mats.pool, mats.glow]) m.dispose();
    },
    [mats],
  );

  useFrame(({ clock }) => {
    const on = daylight.night;
    mats.pool.visible = mats.glow.visible = on > 0.01;
    mats.lens.emissiveIntensity = 3 * on;
    mats.pool.opacity = 0.16 * on;
    mats.glow.opacity = 0.7 * on;

    // Hand the few real lights to whichever lamps are nearest the player.
    if (clock.elapsedTime >= nextSort.current) {
      nextSort.current = clock.elapsedTime + 0.5;
      const p = game.selfPos;
      const close = spots.filter((s) => Math.hypot(s.hx - p.x, s.hz - p.z) < DRAW_RADIUS);
      order.current = [...close].sort((a, b) => Math.hypot(a.hx - p.x, a.hz - p.z) - Math.hypot(b.hx - p.x, b.hz - p.z));
      const key = close.map((s) => s.box.id).join("|");
      if (key !== nearKey.current) {
        nearKey.current = key;
        setNear(close);
      }
    }
    for (let i = 0; i < REAL_LIGHTS; i++) {
      const light = lights.current[i];
      const s = order.current[i];
      if (!light) continue;
      light.visible = on > 0.01 && s !== undefined;
      if (!s) continue;
      light.position.set(s.lx, s.ly, s.lz);
      light.intensity = 28 * on;
    }
  });

  return (
    <group>
      {near.map((s) => {
        const top = s.box.hy * 2;
        const armed = s.dx !== 0 || s.dz !== 0;
        return (
          <group key={s.box.id}>
            {/* Armed street lamps hang on the wooden poles in the static section. */}
            {(!armed || s.flood) && <mesh position={[s.box.x, top / 2, s.box.z]} material={mats.pole} castShadow>
              <cylinderGeometry args={[0.07, 0.11, top, 8]} />
            </mesh>}
            {armed && (
              <mesh position={[s.box.x + (s.dx * ARM) / 2, top - 0.05, s.box.z + (s.dz * ARM) / 2]} material={mats.pole}>
                <boxGeometry args={[Math.abs(s.dx) * ARM + 0.08, 0.08, Math.abs(s.dz) * ARM + 0.08]} />
              </mesh>
            )}
            <mesh position={[s.hx, s.hy, s.hz]} material={mats.lens}>
              {armed ? <boxGeometry args={[0.34 + Math.abs(s.dx) * 0.4, 0.16, 0.34 + Math.abs(s.dz) * 0.4]} /> : <boxGeometry args={[0.5, 0.5, 0.5]} />}
            </mesh>
            <sprite position={[s.hx, s.hy - 0.1, s.hz]} scale={[2.6, 2.6, 1]} material={mats.glow} />
            <mesh position={[s.gx, s.flood ? 0.085 : 0.075, s.gz]} rotation-x={-Math.PI / 2} material={mats.pool}>
              <planeGeometry args={[s.pool, s.pool]} />
            </mesh>
          </group>
        );
      })}
      {Array.from({ length: REAL_LIGHTS }, (_, i) => (
        <pointLight key={i} ref={(l) => void (lights.current[i] = l)} color={SODIUM} distance={24} decay={1.6} intensity={0} />
      ))}
    </group>
  );
}

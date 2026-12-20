import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Game } from "../game/Game";
import { huntMinutes, parseClock, skyDate, sunVector } from "../game/sun";

/** Shared with anything that reacts to the time of day (street lamps, windows). */
export const daylight = {
  /** 0 in daylight, 1 when it is dark enough for the street lamps. */
  night: 0,
  /** Degrees of sun above the horizon. */
  elevation: 45,
};

/** ?time=21:30 (Eastern) pins the sky to a time of day, and so does a man hunt; otherwise it follows the real clock. */
export function forcedMinutes(): number | null {
  return parseClock(new URLSearchParams(location.search).get("time")) ?? huntMinutes();
}
export function currentSkyDate(): Date {
  return skyDate(new Date(), forcedMinutes());
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const SKY_DAY = new THREE.Color("#d3dae3");
const SKY_DUSK = new THREE.Color("#d79c86");
const SKY_NIGHT = new THREE.Color("#0c1428");
const HEMI_DAY = new THREE.Color("#e4ecfa");
const HEMI_NIGHT = new THREE.Color("#7f95cf");
const GROUND_DAY = new THREE.Color("#93a5cb");
const GROUND_NIGHT = new THREE.Color("#1d2740");
const SUN_LOW = new THREE.Color("#ffab73");
// Pale winter sun: a little warm, so the shadows the sky fills in read as blue.
const SUN_HIGH = new THREE.Color("#fff0d8");
const MOON = new THREE.Color("#a9bcff");

/** Sky colour, fog, sun and moon, driven by the real position of the sun over Lansdale. */
export function DayNight({ game }: { game: Game }) {
  /** Where the light sits relative to the player it follows. */
  const offset = useMemo(() => new THREE.Vector3(35, 50, 25), []);
  const scene = useThree((s) => s.scene);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const sun = useRef<THREE.DirectionalLight>(null!);
  const sky = useMemo(() => SKY_DAY.clone(), []);
  const fog = useMemo(() => new THREE.Fog(SKY_DAY.clone(), 22, 150), []);
  const nextUpdate = useRef(0);

  useEffect(() => {
    scene.background = sky;
    scene.fog = fog;
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene, sky, fog]);

  useFrame(({ clock }) => {
    // The shadow-casting light follows the player, so shadows work anywhere in town.
    const p = game.selfPos;
    sun.current.target.position.set(p.x, 0, p.z);
    sun.current.target.updateMatrixWorld();
    sun.current.position.set(p.x + offset.x, offset.y, p.z + offset.z);
    if (clock.elapsedTime < nextUpdate.current) return;
    nextUpdate.current = clock.elapsedTime + 2; // the sun moves slowly

    const s = sunVector(currentSkyDate());
    const el = s.elevation;
    const day = smooth(-6, 8, el);
    daylight.elevation = el;
    daylight.night = 1 - smooth(-5, 3, el);

    // Overcast snow-day sky, a warm band around sunrise and sunset, deep blue at night.
    sky.copy(SKY_NIGHT).lerp(SKY_DAY, day);
    sky.lerp(SKY_DUSK, Math.max(0, 1 - Math.abs(el - 1) / 8) * 0.55);
    fog.color.copy(sky);

    hemi.current.intensity = 0.5 + 1.4 * day;
    hemi.current.color.copy(HEMI_NIGHT).lerp(HEMI_DAY, day);
    hemi.current.groundColor.copy(GROUND_NIGHT).lerp(GROUND_DAY, day);

    const light = sun.current;
    if (el > -2) {
      // -Z points along the world's grid bearing (0 = north), +X a quarter turn clockwise from it.
      const bearing = ((game.world.gridBearing ?? 0) * Math.PI) / 180;
      const x = s.east * Math.cos(bearing) - s.north * Math.sin(bearing);
      const z = -(s.east * Math.sin(bearing) + s.north * Math.cos(bearing));
      offset.set(x, Math.max(0.08, s.up), z).normalize().multiplyScalar(70);
      light.color.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0, 22, el));
      light.intensity = 1.75 * smooth(-2, 9, el);
    } else {
      // Moonlight keeps the snow readable at night.
      offset.set(-25, 55, 30);
      light.color.copy(MOON);
      light.intensity = 0.55 * smooth(-2, -8, el);
    }
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#f4f8fd", "#a9b4c4", 1.9]} />
      <directionalLight
        ref={sun}
        position={[35, 50, 25]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-75}
        shadow-camera-right={75}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
        shadow-camera-far={180}
        shadow-bias={-0.0004}
      />
    </>
  );
}

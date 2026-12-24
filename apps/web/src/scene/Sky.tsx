import { weatherAt } from "../game/weather";
import { light, viewDistance } from "./renderQuality";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Game } from "../game/Game";
import { bedtimeProgress, easternMinutes, currentSkyDate, sunVector } from "../game/sun";

/** Shared with anything that reacts to the time of day (street lamps, windows). */
export const daylight = {
  /** 0 in daylight, 1 when it is dark enough for the street lamps. */
  night: 0,
  sunRay: new THREE.Vector3(),
  weather: weatherAt(0,0),
  minutes: 0,
  bedtime: 0,
  tvNight: false,
  /** Degrees of sun above the horizon. */
  elevation: 45,
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const SKY_DAY = new THREE.Color("#d3dae3");
const SKY_DUSK = new THREE.Color("#d79c86");
const SKY_NIGHT = new THREE.Color("#0c1428");
const ZENITH_DAY = new THREE.Color("#739aca");
const ZENITH_NIGHT = new THREE.Color("#04091b");
const TWILIGHT = new THREE.Color("#62658e");
const HEMI_DAY = new THREE.Color("#cbdffb");
const HEMI_NIGHT = new THREE.Color("#7f95cf");
const GROUND_DAY = new THREE.Color("#93a5cb");
const GROUND_NIGHT = new THREE.Color("#1d2740");
const SUN_LOW = new THREE.Color("#ffab73");
// Pale winter sun: a little warm, so the shadows the sky fills in read as blue.
const SUN_HIGH = new THREE.Color("#fff2e1");
const MOON = new THREE.Color("#a9bcff");

/** Sky colour, fog, sun and moon, driven by the real position of the sun over Lansdale. */
export function DayNight({ game }: { game: Game }) {
  /** Where the light sits relative to the player it follows. */
  const offset = useMemo(() => new THREE.Vector3(35, 50, 25), []);
  const scene = useThree((s) => s.scene);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const sun = useRef<THREE.DirectionalLight>(null!);
  const sky = useMemo(() => SKY_DAY.clone(), []);
  const fog = useMemo(() => new THREE.Fog(SKY_DAY.clone(), 22, viewDistance), []);
  const skyUniforms = useMemo(() => ({
    horizon: { value: sky },
    overhead: { value: ZENITH_DAY.clone() },
    towardSun: { value: new THREE.Vector3() },
    warmth: { value: 0 },
  }), [sky]);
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
    daylight.weather = weatherAt(game.serverTick(performance.now()), daylight.minutes);
    fog.near = 22 - 17 * daylight.weather.haze;
    fog.far = viewDistance + (35 - viewDistance) * daylight.weather.haze;
    if (clock.elapsedTime < nextUpdate.current) return;
    nextUpdate.current = clock.elapsedTime + 2; // the sun moves slowly

    const date = currentSkyDate();
    const minutes = easternMinutes(date);
    daylight.minutes = minutes;
    daylight.bedtime = bedtimeProgress(minutes);
    daylight.tvNight = minutes >= 22 * 60 || minutes < 2 * 60;
    const s = sunVector(date);
    const el = s.elevation;
    const day = smooth(-6, 8, el);
    daylight.elevation = el;
    daylight.night = 1 - smooth(-5, 3, el);

    // Overcast snow-day sky, a warm band around sunrise and sunset, deep blue at night.
    sky.copy(SKY_NIGHT).lerp(SKY_DAY, day);
    const twilight = Math.max(0, 1 - Math.abs(el - 1) / 8);
    sky.lerp(SKY_DUSK, twilight * 0.55);
    skyUniforms.overhead.value.copy(ZENITH_NIGHT).lerp(ZENITH_DAY, day).lerp(TWILIGHT, twilight);
    skyUniforms.warmth.value = smooth(-6, 2, el) * (1 - smooth(5, 30, el));
    // Rotate the sky and the shadow light together into the street grid.
    const bearing = ((game.world.gridBearing ?? 0) * Math.PI) / 180;
    const x = s.east * Math.cos(bearing) - s.north * Math.sin(bearing);
    const z = -(s.east * Math.sin(bearing) + s.north * Math.cos(bearing));
    skyUniforms.towardSun.value.set(x, s.up, z);
    daylight.sunRay.copy(skyUniforms.towardSun.value);
    fog.color.copy(sky);

    hemi.current.intensity = 0.5 + 1.4 * day + 0.24 * twilight;
    hemi.current.color.copy(HEMI_NIGHT).lerp(HEMI_DAY, day);
    hemi.current.groundColor.copy(GROUND_NIGHT).lerp(GROUND_DAY, day);

    const light = sun.current;
    if (el > -2) {
      offset.set(x, Math.max(0.08, s.up), z).normalize().multiplyScalar(70);
      light.color.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0, 22, el));
      if (minutes > 720) light.color.lerp(SUN_LOW, 0.24 * (1-smooth(8,29,el)));
      light.intensity = 1.8 * smooth(-2, 9, el);
    } else {
      // Moonlight keeps the snow readable at night.
      offset.set(-25, 55, 30);
      light.color.copy(MOON);
      light.intensity = 0.55 * smooth(-2, -8, el);
    }
  });

  return (
    <>
      {/* Ignore camera translation and draw at the far plane behind opaque scenery. */}
      <mesh frustumCulled={false} renderOrder={1000}>
        <boxGeometry />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          uniforms={skyUniforms}
          vertexShader={`
            varying vec3 ray;
            void main() {
              ray = position;
              gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
            }
          `}
          fragmentShader={`
            varying vec3 ray;
            uniform vec3 horizon, overhead, towardSun;
            uniform float warmth;
            void main() {
              vec3 dir = normalize(ray);
              float height = max(dir.y, 0.0);
              vec3 color = mix(horizon, overhead, 1.0 - exp(-4.0 * height));
              float angle = max(0.0, 1.0 - dot(dir, towardSun));
              float halo = exp(-6.0 * angle) + 0.6 * exp(-100.0 * angle);
              color += vec3(0.55, 0.27, 0.10) * halo * warmth * smoothstep(0.0, 0.09, height);
              gl_FragColor = vec4(color, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>
      <hemisphereLight ref={hemi} args={["#f4f8fd", "#a9b4c4", 1.9]} />
      <directionalLight
        ref={sun}
        position={[35, 50, 25]}
        intensity={1.5}
        castShadow={!light}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-50}
        shadow-camera-right={50}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-camera-far={135}
        shadow-bias={-0.0004}
      />
    </>
  );
}

import { snowHit } from "./SnowResponse";
import { daylight } from "./Sky";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { SNOW, TICK_RATE, snowballAt, throwParams } from "@lansdale/shared";
import type { Game } from "../game/Game";

const m = new THREE.Matrix4();

/** Soft round dot, so point sprites read as flakes rather than squares. */
export function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.6, "rgba(255,255,255,0.9)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
const v = { x: 0, y: 0, z: 0 };

/** Snowballs in flight. Each client computes the arc locally from the replicated launch values. */
export function Snowballs({ game }: { game: Game }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  useFrame(() => {
    const tick = game.serverTick(performance.now());
    let i = 0;
    for (const sb of game.snowballs.values()) {
      if (i >= SNOW.maxActive) break;
      const t = Math.max(0, (tick - sb.spawnTick) / TICK_RATE);
      snowballAt(sb, t, v);
      m.makeTranslation(v.x, Math.max(v.y, SNOW.radius), v.z);
      mesh.current.setMatrixAt(i++, m);
    }
    mesh.current.count = i;
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SNOW.maxActive]} frustumCulled={false} castShadow>
      <sphereGeometry args={[SNOW.radius, 12, 10]} />
      <meshStandardMaterial color="#ffffff" roughness={0.9} />
    </instancedMesh>
  );
}

const MAX_PARTICLES = 480;
const PER_BURST = 28;

/** Puffs of snow where snowballs land. Purely cosmetic and local: particles are never synchronized. */
export function Bursts({ game }: { game: Game }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(
    () => Array.from({ length: MAX_PARTICLES }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1 })),
    [],
  );
  const cursor = useRef(0);

  useFrame((_, dt) => {
    for (const ev of game.takeImpacts()) {
      snowHit(game,ev);
      for (let n = 0; n < PER_BURST; n++) {
        const p = parts[cursor.current]!;
        cursor.current = (cursor.current + 1) % MAX_PARTICLES;
        const a = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3.5;
        p.x = ev.x;
        p.y = ev.y;
        p.z = ev.z;
        p.vx = Math.cos(a) * speed;
        p.vz = Math.sin(a) * speed;
        p.vy = 1 + Math.random() * 4;
        p.max = p.life = 0.35 + Math.random() * 0.5;
      }
    }
    let i = 0;
    for (const p of parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.03, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const s = Math.max(0.05, p.life / p.max);
      m.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      mesh.current.setMatrixAt(i++, m);
    }
    mesh.current.count = i;
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_PARTICLES]} frustumCulled={false}>
      <icosahedronGeometry args={[0.09, 0]} />
      <meshStandardMaterial color="#ffffff" roughness={1} />
    </instancedMesh>
  );
}

const MAX_SHARDS = 240;
const PER_WINDOW = 22;

/** Glass flying from a window that has just been broken. Local and cosmetic, like the snow bursts. */
export function Shards({ game }: { game: Game }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(
    () => Array.from({ length: MAX_SHARDS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, life: 0 })),
    [],
  );
  const cursor = useRef(0);
  const euler = useMemo(() => new THREE.Euler(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const scale = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    for (const s of game.takeShatters()) {
      for (let n = 0; n < PER_WINDOW; n++) {
        const p = parts[cursor.current]!;
        cursor.current = (cursor.current + 1) % MAX_SHARDS;
        const a = Math.random() * Math.PI * 2;
        const speed = 0.4 + Math.random() * 2.2;
        p.x = s.x + (Math.random() - 0.5) * 0.7;
        p.y = s.y + (Math.random() - 0.5) * 0.9;
        p.z = s.z + (Math.random() - 0.5) * 0.7;
        p.vx = Math.cos(a) * speed;
        p.vz = Math.sin(a) * speed;
        p.vy = Math.random() * 2;
        p.spin = (Math.random() - 0.5) * 14;
        p.life = 1.1 + Math.random() * 0.6;
      }
    }
    let i = 0;
    for (const p of parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      if (p.y < 0.03) {
        // Lying in the snow.
        p.y = 0.03;
        p.vx = p.vz = p.spin = 0;
      }
      const s = Math.min(1, p.life * 3);
      m.compose(pos.set(p.x, p.y, p.z), quat.setFromEuler(euler.set(p.life * p.spin, p.life * p.spin * 0.7, 0)), scale.set(s, s, s));
      mesh.current.setMatrixAt(i++, m);
    }
    mesh.current.count = i;
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_SHARDS]} frustumCulled={false}>
      <boxGeometry args={[0.16, 0.012, 0.1]} />
      <meshStandardMaterial color="#cfe0ec" roughness={0.25} metalness={0.1} />
    </instancedMesh>
  );
}

const ARC_POINTS = 40;

/** Dotted preview of where a throw will go, shown while the throw button is held. */
export function AimArc({ game }: { game: Game }) {
  const points = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ARC_POINTS * 3), 3));
    const material = new THREE.PointsMaterial({ color: "#ff7a1a", size: 0.2, map: dotTexture(), transparent: true, depthWrite: false });
    const obj = new THREE.Points(geometry, material);
    obj.frustumCulled = false;
    obj.visible = false;
    return obj;
  }, []);

  useFrame(({ gl }) => {
    // A hockey ball goes where you are looking, along the ground: there is no arc to show.
    const aim = gl.xr.isPresenting ? game.vrAim : undefined;
    points.visible = (!gl.xr.isPresenting || !!aim) && game.aiming && !game.carrying;
    if (!points.visible) return;
    const { origin, velocity } = throwParams(game.selfPos, aim?.yaw ?? game.input.yaw, aim?.pitch ?? game.input.throwPitch(), aim?.power ?? game.throwPower, aim?.left);
    const sb = { ox: origin.x, oy: origin.y, oz: origin.z, vx: velocity.x, vy: velocity.y, vz: velocity.z };
    const pos = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    let n = 0;
    for (; n < ARC_POINTS; n++) {
      snowballAt(sb, 0.06 + n * 0.055, v);
      if (v.y < 0) break;
      pos.setXYZ(n, v.x, v.y, v.z);
    }
    points.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
  });

  return <primitive object={points} />;
}

/** A soft, blurred disc: a flake too close to the lens to be in focus. */
function blurTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(0.45, "rgba(255,255,255,0.3)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const NEAR_FLAKES = 26;
const NEAR_AREA = 9;
const NEAR_HEIGHT = 7;

/** The odd big flake drifting past right in front of the camera, out of focus. */
export function NearFlakes() {
  const points = useMemo(() => {
    const data = new Float32Array(NEAR_FLAKES * 3);
    for (let i = 0; i < NEAR_FLAKES; i++) {
      data[i * 3] = (Math.random() - 0.5) * NEAR_AREA;
      data[i * 3 + 1] = Math.random() * NEAR_HEIGHT;
      data[i * 3 + 2] = (Math.random() - 0.5) * NEAR_AREA;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data, 3));
    const material = new THREE.PointsMaterial({ color: "#ffffff", size: 0.34, map: blurTexture(), transparent: true, opacity: 0.75, depthWrite: false, fog: false });
    const obj = new THREE.Points(geometry, material);
    obj.frustumCulled = false;
    return obj;
  }, []);

  useFrame(({ camera }, dt) => {
    const pos = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    points.geometry.setDrawRange(0, Math.round(NEAR_FLAKES * daylight.weather.flakes));
    const half = NEAR_AREA / 2;
    const base = camera.position.y - NEAR_HEIGHT / 2;
    for (let i = 0; i < NEAR_FLAKES; i++) {
      const o = i * 3;
      a[o + 1]! -= (0.9 + (i % 5) * 0.18) * dt;
      a[o]! += (daylight.weather.wind * 0.7 + Math.sin(a[o + 1]! * 1.3 + i) * 0.25) * dt;
      if (a[o + 1]! < base) a[o + 1]! += NEAR_HEIGHT;
      else if (a[o + 1]! > base + NEAR_HEIGHT) a[o + 1]! -= NEAR_HEIGHT;
      const dx = a[o]! - camera.position.x;
      const dz = a[o + 2]! - camera.position.z;
      if (dx > half) a[o]! -= NEAR_AREA;
      else if (dx < -half) a[o]! += NEAR_AREA;
      if (dz > half) a[o + 2]! -= NEAR_AREA;
      else if (dz < -half) a[o + 2]! += NEAR_AREA;
    }
    pos.needsUpdate = true;
  });

  return <primitive object={points} />;
}

const FLAKES = 1400;
const AREA = 70;
const HEIGHT = 26;

/** Falling snow around the camera. Local atmosphere only. */
export function Snowfall() {
  const points = useMemo(() => {
    const data = new Float32Array(FLAKES * 3);
    for (let i = 0; i < FLAKES; i++) {
      data[i * 3] = (Math.random() - 0.5) * AREA;
      data[i * 3 + 1] = Math.random() * HEIGHT;
      data[i * 3 + 2] = (Math.random() - 0.5) * AREA;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data, 3));
    const material = new THREE.PointsMaterial({ color: "#ffffff", size: 0.11, map: dotTexture(), transparent: true, opacity: 0.9, depthWrite: false });
    geometry.setAttribute("flakeScale",new THREE.BufferAttribute(
      Float32Array.from({length:FLAKES},(_,i)=>0.57+(i%7)*0.14),1));
    material.onBeforeCompile = shader => {
      shader.vertexShader = "attribute float flakeScale;\n"+shader.vertexShader.replace(
        "gl_PointSize = size;", "gl_PointSize = size * flakeScale;");
    };
    const obj = new THREE.Points(geometry, material);
    obj.frustumCulled = false;
    return obj;
  }, []);

  useFrame(({ camera }, dt) => {
    const pos = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    points.geometry.setDrawRange(0, Math.round(FLAKES * daylight.weather.flakes));
    const half = AREA / 2;
    for (let i = 0; i < FLAKES; i++) {
      const o = i * 3;
      a[o + 1]! -= (1.6 + (i % 7) * 0.22) * dt;
      const curl = Math.sin(a[o+1]!*0.87+i);
      a[o]! += (daylight.weather.wind+0.36*curl)*dt;
      a[o+2]! += 0.25*curl*dt;
      if (a[o + 1]! < 0) a[o + 1]! += HEIGHT;
      // Keep the volume centered on the camera by wrapping flakes that drift out of it.
      const dx = a[o]! - camera.matrixWorld.elements[12]!;
      const dz = a[o + 2]! - camera.matrixWorld.elements[14]!;
      if (dx > half) a[o]! -= AREA;
      else if (dx < -half) a[o]! += AREA;
      if (dz > half) a[o + 2]! -= AREA;
      else if (dz < -half) a[o + 2]! += AREA;
    }
    pos.needsUpdate = true;
  });

  return <primitive object={points} />;
}

import { daylight } from "./Sky";
import { useHud } from "../game/store";
import { sfx } from "../game/audio";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { alleyAt, Anim, CHARACTER_SIZE, PLAYER, isOnSnow, isOnStreet, snowyWalk, isPlowed } from "@lansdale/shared";
import type { Game } from "../game/Game";
import type { RosterEntry } from "../game/store";
import type { AvatarState } from "./Avatar";
import { printSurface } from "./Snow";

import { bladePass } from "./RunnerTracks";
const UP = new THREE.Vector3(0, 1, 0);

function texture(boot: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  if (boot) {
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.roundRect(26, 5, 76, 73, 28);
    ctx.roundRect(31, 86, 66, 36, 13);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,.55)";
    ctx.lineWidth = 5;
    for (const y of [18, 36, 54, 92, 107]) {
      ctx.beginPath();
      ctx.moveTo(25, y);
      ctx.lineTo(64, y + 10);
      ctx.lineTo(103, y);
      ctx.stroke();
    }
  } else {
    for (const [x, y, r] of [
      [47, 64, 39],
      [74, 53, 51],
      [81, 78, 36],
    ] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,.78)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
  }
  return new THREE.CanvasTexture(canvas);
}

function trail(count:number) {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const positions = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(count * 16), 4);
  const uv = [],
    indices = [];
  for (let i = 0; i < count; i++) {
    uv.push(...g.attributes.uv!.array);
    for (const k of g.index!.array) indices.push(k + i * 4);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", positions);
  mesh.setAttribute("color", colors);
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  mesh.setIndex(indices);
  return {
    mesh,
    g,
    positions,
    colors,
    born: new Float32Array(count).fill(-1000),
    weatherAge: 0, nextFade: 0,
    next: 0,
    last: new THREE.Vector3(),
    stride: 0,
    nextSound: 0,
    cloud: new THREE.Vector3(),
    direction: new THREE.Vector3(),
    exhale: -10,
    nextBreath: 0,
    normal: new THREE.Vector3(),
    vertex: new THREE.Vector3(),
    rotation: new THREE.Quaternion(),
  };
}

export function WinterTrail({
  game,
  entry,
  root,
  state,
}: {
  game: Game;
  entry: RosterEntry;
  root: RefObject<THREE.Group>;
  state: RefObject<AvatarState>;
}) {
  const puff = useRef<THREE.Sprite>(null!);
  const count=entry.self ? 2100 : 384;
  const t=useMemo(()=>trail(count),[count]);
  const maps = useMemo(() => ({ boot: texture(true), breath: texture(false) }), []);
  useEffect(
    () => () => {
      maps.boot.dispose();
      maps.breath.dispose();
      t.mesh.dispose();
      t.g.dispose();
    },
    [maps, t],
  );
  useFrame(({ clock, gl, camera },dt) => {
    t.weatherAge += dt*(0.38+daylight.weather.flakes*1.25);
    const actor = root.current,
      now = clock.elapsedTime;
    const view = entry.self ? game.self : game.remotes.get(entry.id)?.view;
    const active =
      (actor.visible || entry.self) &&
      entry.connected &&
      view &&
      !view.hide &&
      !view.caughtUntil &&
      actor.position.distanceToSquared(game.selfPos) < 32 ** 2;
    const p = actor.position,
      yaw = actor.rotation.y;
    const anim = state.current.anim;
    const running = anim === Anim.Run;
    const dist = p.distanceTo(t.last);
    const walking = active && !(entry.self && game.sledding) && (running || anim === Anim.Walk) && dist < 2;
    if (!walking) t.nextSound = 0;
    t.stride = walking ? t.stride + dist : 0;
    const step = running ? 0.88 : 0.62;
    while (dist > 0 && t.stride >= step) {
      t.stride -= step;
      const fraction = t.stride / dist;
      const side = t.next % 2 ? 0.115 : -0.115;
      const x = p.x + (t.last.x - p.x) * fraction + Math.cos(yaw) * side,
        z = p.z + (t.last.z - p.z) * fraction - Math.sin(yaw) * side;
      const street = isOnStreet(game.world, x, z);
      const walk=!street && snowyWalk(game.world,x,z,game.serverTick(performance.now()));
      const alley = alleyAt(game.world,x,z);
      if (alley ? alley.snowy : walk || street || isOnSnow(game.world, x, z)) {
        t.normal.copy(UP);
        const y = alley ? alley.height : walk ? 0.047 : street ? 0.018 : printSurface(game.world, x, z, t.normal);
        if (y >= 0 && Math.abs(y - p.y) < 0.34 && (!street || !isPlowed(game.world, game.plows, x, z))) {
          // The game moves much faster than a natural walking pace.
          // Keep the prints dense without playing eight crunch sounds a second.
          if (entry.self && now >= t.nextSound) {
            sfx.footstep(running);
            t.nextSound = now + (running ? 0.27 : 0.4);
          }
          const index = t.next++ % count;
          t.born[index] = t.weatherAge;
          t.colors.needsUpdate=true;
          t.rotation.setFromUnitVectors(UP, t.normal);
          for (let k = 0; k < 4; k++) {
            const v = t.vertex.fromBufferAttribute(t.g.attributes.position!, k);
            v.x *= 0.21;
            v.z *= 0.305;
            v.applyAxisAngle(UP, yaw - side * 0.8).applyQuaternion(t.rotation);
            t.colors.setXYZW(index*4+k,1,1,1,0.46);
            t.positions.setXYZ(index * 4 + k, x + v.x, y + v.y + 0.009, z + v.z);
          }
          t.positions.needsUpdate = true;
        }
      }
    }
    t.last.copy(p);
    if (now>=t.nextFade) {
      t.nextFade=now+0.24;
      const swept=bladePass(game);
      for (let i = 0; i < Math.min(count,t.next); i++) {
        if (t.born[i]! < 0) continue;
        if (t.positions.getY(4*i)<0.04 && swept(t.positions.getX(4*i),t.positions.getZ(4*i))) t.born[i]=-1000;
        const alpha = 0.46 * Math.max(0, 1 - (t.weatherAge - t.born[i]!) / 180);
        if (!alpha) t.born[i]=-1000;
        for (let k = 0; k < 4; k++) t.colors.setXYZW(i * 4 + k, 1, 1, 1, alpha);
      }
      t.colors.needsUpdate = true;
    }
    const mist = puff.current;
    const headset = entry.self && gl.xr.isPresenting;
    const exertion = running || (entry.self && !!useHud.getState().chasedBy);
    if ((!actor.visible && !headset) || !active || anim === Anim.Climb) {
      mist.visible = false;
      t.exhale = -10;
      return;
    }
    if (now >= t.nextBreath) {
      t.exhale = now;
      t.nextBreath = now + (exertion ? 0.95 : 2.65) + entry.slot * 0.035;
      t.direction.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      t.cloud.copy(p).addScaledVector(t.direction, 0.16);
      t.cloud.y += PLAYER.height * (CHARACTER_SIZE[entry.character] ?? 1) * 0.86;
    }
    const age = (now - t.exhale) / (exertion ? 0.92 : 1.46);
    if (headset) {
      camera.getWorldDirection(t.direction);
      camera.getWorldPosition(t.cloud);
      t.cloud.addScaledVector(t.direction,0.48);
      t.cloud.y -= 0.18;
    }
    mist.visible = age < 1;
    if (!mist.visible) return;
    mist.position.copy(t.cloud).addScaledVector(t.direction, age * 0.54);
    mist.position.y += age * (headset ? 0.08 : 0.22);
    mist.position.x += age * age * daylight.weather.wind * (headset ? 0.15 : 0.38);
    mist.scale.setScalar((0.18 + age * 0.68)*(headset ? 0.52 : 1));
    mist.material.opacity = Math.sin(Math.PI * age) * (exertion ? 0.72 : 0.47)*(headset ? 0.31 : 1);
  });
  return (
    <>
      <mesh geometry={t.mesh} frustumCulled={false}>
        <meshBasicMaterial color="#40506b" map={maps.boot} vertexColors transparent depthWrite={false} />
      </mesh>
      <sprite ref={puff}>
        <spriteMaterial map={maps.breath} transparent depthWrite={false} />
      </sprite>
    </>
  );
}

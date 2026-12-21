import { complexion, expression } from "./seanFace";
import { winterColors } from "./winterGear";
import * as THREE from "three";
import { Anim, SnowState } from "@lansdale/shared";
import type { AvatarState } from "./Avatar";

export const enhancedSean = new URLSearchParams(location.search).get("sean") !== "classic";

// Sean has a single color atlas. Keep a broad sheen on his navy jacket and a softer
// finish on skin. A cool edge light separates the silhouette from the snow.
export function finishSean(mat: THREE.MeshStandardMaterial, face: THREE.Vector4) {
  mat.emissiveIntensity = 0.17;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.face = { value: face };
    shader.vertexShader = "uniform vec4 face; attribute vec3 restPosition; varying vec3 vRest;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = restPosition;" + expression);
    shader.fragmentShader = "uniform vec4 face; varying vec3 vRest;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", "#include <map_fragment>\n" + winterColors + complexion)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= diffuseColor.rgb;")
      .replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        float nylon = smoothstep(0.015, 0.095, diffuseColor.b - diffuseColor.r);
        roughnessFactor = mix(0.78, 0.49, nylon);
      `)
      .replace("#include <opaque_fragment>", `
        float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += vec3(0.095,0.13,0.19) * edge * edge * edge;
        #include <opaque_fragment>
      `);
  };
}

// Layer the upper body over locomotion. The mixer owns the base pose, including
// both feet. Restore it before each tick so paused clips never accumulate offsets.
export function seanMotion(scene: THREE.Object3D, source: THREE.AnimationClip) {
  const joints = source.tracks.flatMap(track => {
    const name = track.name.split(".")[0]!;
    const bone = scene.getObjectByName(name);
    if (!bone || !track.name.endsWith(".quaternion") || !/(Spine\d*|Head|Neck|Shoulder|Arm|Hand|UpLeg|Foot)$/.test(name)) return [];
    const base = new THREE.Quaternion();
    const target = new THREE.Quaternion();
    const next = new THREE.Quaternion();
    function sample(frame: number) {
      const t = frame / 30;
      let i = 0;
      while (i + 1 < track.times.length && track.times[i + 1]! <= t) i++;
      const j = Math.min(i + 1, track.times.length - 1);
      target.fromArray(track.values, i * 4);
      if (i !== j) target.slerp(next.fromArray(track.values, j * 4), (t - track.times[i]!) / (track.times[j]! - track.times[i]!));
      return target;
    }
    return [{ bone, base, sample, name }];
  });
  let time = 0, idle = 0, aim = 0, carry = 0;
  return (mixer: THREE.AnimationMixer, s: AvatarState, dt: number) => {
    if (time > 0) for (const { bone, base } of joints) bone.quaternion.copy(base);
    mixer.update(dt);
    time += dt;
    const throwing = s.sinceThrow < 0.55;
    const holding = s.snow === SnowState.Holding && !throwing;
    const relaxed = s.anim === Anim.Idle && s.sinceHit >= 0.7 && s.snow !== SnowState.Collecting && !s.greeting;
    idle = THREE.MathUtils.damp(idle, relaxed && !throwing ? 1 : 0, 10, dt);
    carry = THREE.MathUtils.damp(carry, holding ? 1 : 0, 14, dt);
    aim = THREE.MathUtils.damp(aim, holding && s.aiming ? 1 : 0, 9, dt);
    const breath = Math.sin(time * 2.3) * idle;
    const release = THREE.MathUtils.smoothstep(s.sinceThrow, 0, 0.07);
    for (const { bone, base, sample, name } of joints) {
      base.copy(bone.quaternion);
      if (name.endsWith("UpLeg") || name.endsWith("Foot")) {
        // Open the stance only when planted. Keep the full walking/running stride.
        const side = name.includes("Right") ? 1 : -1;
        const spread = side * idle * (0.04 + aim * 0.115);
        if (name.endsWith("Foot")) bone.rotateY(-0.73 * spread).rotateZ(0.67 * spread);
        else bone.rotateZ(spread);
        continue;
      }
      if (name.endsWith("Spine2")) bone.rotateX(-0.033 * breath);
      if (name.endsWith("Head")) {
        bone.rotateY(0.13 * idle * Math.sin(time * 1.2));
        bone.rotateX(0.024 * breath);
      }
      if (name.endsWith("Arm")) bone.rotateX(0.025 * breath);
      if (carry > 0.001 && name.includes("Right")) bone.quaternion.slerp(sample(51), carry * 0.8);
      if (aim > 0.001) bone.quaternion.slerp(sample(66 + 3 * (s.power ?? 0)), aim);
      const bend = aim * (throwing ? 1 - release : 1);
      if (name.endsWith("RightArm")) bone.rotateX(-0.52 * bend);
      if (name.endsWith("LeftForeArm")) bone.rotateZ(-0.36 * bend);
      if (name.endsWith("RightForeArm")) {
        bone.rotateZ(0.83 * bend);
        bone.rotateX(0.54 * bend);
      }
      if (throwing) {
        // Projectile is already live. Reach forward immediately and recover.
        const frame = 70 + Math.min(5, s.sinceThrow * 60) + Math.max(0, s.sinceThrow - 0.09) * 27;
        bone.quaternion.slerp(sample(frame), release * (1 - THREE.MathUtils.smoothstep(s.sinceThrow, 0.22, 0.55)));
      }
    }
  };
}

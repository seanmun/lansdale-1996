import { Anim, SnowState, SNOW } from "@lansdale/shared";
import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import type { AvatarState } from "./Avatar";

const { smoothstep, damp } = MathUtils;

// Pose limbs by direction in model space (+Z forward). This keeps the same
// motion across different bone rolls, sizes and parent rotations.
export function bodyMotion(root: Object3D) {
  const bones = new Map<string, Object3D>();
  root.traverse(b => {
    const key = b.name.match(/(Hips|Spine|Spine2|Head|(?:Left|Right)(?:UpLeg|Leg|Arm|ForeArm|Hand|Foot))$/)?.[0];
    if (key) bones.set(key, b);
  });
  const hips = bones.get("Hips");
  const parent = new Quaternion(), target = new Quaternion();
  const from = new Vector3(), to = new Vector3();
  function point(name: string, end: string, x: number, y: number, z: number, weight: number, keepSwing = false) {
    const b = bones.get(name), child = bones.get(end);
    if (!b || !child || weight < 0.001) return;
    parent.identity();
    for (let p = b.parent; p && p !== root; p = p.parent) parent.premultiply(p.quaternion);
    from.copy(child.position).normalize().applyQuaternion(b.quaternion);
    if (keepSwing) {
      // Limit outward spread without replacing the stride's forward/back swing.
      to.copy(from).applyQuaternion(parent);
      to.x = x * Math.hypot(to.y, to.z);
    } else to.set(x,y,z);
    to.normalize().applyQuaternion(parent.invert());
    target.setFromUnitVectors(from, to).multiply(b.quaternion);
    b.quaternion.slerp(target, weight);
  }
  // Solve the elbow in the plane of the shoulder, grip and outward elbow hint.
  // Targets are in meters relative to the feet, facing model +Z.
  const shoulder = new Vector3(), axis = new Vector3(), elbow = new Vector3(), wrist = new Vector3();
  function grip(side: "Left" | "Right", hand: Vector3) {
    const arm = bones.get(side+"Arm"), fore = bones.get(side+"ForeArm"), palm = bones.get(side+"Hand");
    if (!arm || !fore || !palm) return;
    root.worldToLocal(arm.getWorldPosition(shoulder));
    const a = shoulder.distanceTo(root.worldToLocal(fore.getWorldPosition(elbow)));
    // Aim through the middle of the mitten, a little past the wrist joint.
    const b = elbow.distanceTo(root.worldToLocal(palm.getWorldPosition(wrist))) + 0.09/root.scale.x;
    axis.copy(hand).divide(root.scale).sub(shoulder);
    const d = MathUtils.clamp(axis.length(), Math.abs(a-b)+0.0001, a+b-0.0001);
    axis.normalize();
    const along = (a*a + d*d - b*b)/(2*d);
    elbow.set(side === "Left" ? 1 : -1, -1, -0.65);
    elbow.addScaledVector(axis, -axis.dot(elbow)).normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, a*a-along*along))).addScaledVector(axis, along);
    wrist.copy(axis).multiplyScalar(d).sub(elbow);
    point(side+"Arm", side+"ForeArm", elbow.x, elbow.y, elbow.z, 1);
    point(side+"ForeArm", side+"Hand", wrist.x, wrist.y, wrist.z, 1);
    palm.quaternion.identity();
  }

  // Undo additive changes before the mixer samples its next frame.
  const saved = [...bones.values()].map(b => ({ b, q: new Quaternion() }));
  let originalY = 0, applied = false, pack = 0, wind = 0, carry = 0, time = 0;
  function reset() {
    if (!applied || !hips) return;
    for (const { b, q } of saved) b.quaternion.copy(q);
    hips.position.y = originalY;
    applied = false;
  }
  const hands = (["Left", "Right"] as const).map(side => {
    const bone = bones.get(side+"Hand");
    return {side, bone, rest:bone?.quaternion.clone()};
  });
  const handle = new Vector3();
  const phase = Math.random()*Math.PI*2;
  function pose(s: AvatarState, dt: number, boy: boolean, idle: number) {
    if (!hips) return;
    time += dt;
    const down = s.down ?? 0, dive = s.dive ?? 0, kick = s.kick ?? 0;
    const collecting = boy && s.snow === SnowState.Collecting;
    pack = collecting ? Math.min(1, pack + dt * 30 / SNOW.collectTicks) : 0;
    const scoop = smoothstep(pack, 0, 0.38) * (1 - smoothstep(pack, 0.63, 1));
    const t = s.sinceThrow;
    const throwing = boy && t < 0.55;
    const holding = boy && s.snow === SnowState.Holding && !throwing;
    carry = damp(carry, holding ? 1 : 0, 16, dt);
    wind = damp(wind, holding && s.aiming ? 1 : 0, 12, dt);
    const moving = s.anim === Anim.Walk || s.anim === Anim.Run;
    const free = !s.greeting && !s.shovel && !down && !dive && !kick &&
      s.sinceHit >= 0.7 && s.sinceThrow >= 0.55 && s.snow === SnowState.None;
    if (!boy && s.sinceThrow < 0.55) idle = 0;
    if (!s.carrySled && !s.duck && !s.sledding && !s.riding && !idle && !(moving && free) && !s.dribble && !s.chat && !s.shovel && !throwing && Math.max(scoop, down, dive, kick, carry, wind) < 0.001) return;
    originalY = hips.position.y;
    for (const { b, q } of saved) q.copy(b.quaternion);
    applied = true;
    const spine = bones.get("Spine2");
    if (s.carrySled) {
      point("RightArm","RightForeArm",-0.38,-1,-0.14,1);
      point("RightForeArm","RightHand",0.08,-1,0.4,1);
      bones.get("Spine")?.rotateX(0.13);
      return;
    }
    if (s.sledding) {
      bones.get("Spine")?.rotateX(0.16);
      for (const {side} of hands) {
        const sign = side === "Left" ? 1 : -1;
        point(side+"UpLeg",side+"Leg",sign*0.16,0.42,1,1);
        point(side+"Leg",side+"Foot",0,-0.56,1,1);
        grip(side,handle.set(sign*0.28,0.99,0.51));
      }
      return;
    }
    if (s.riding) {
      bones.get("Spine")?.rotateX(0.31);
      bones.get("Head")?.rotateX(-0.23);
      for (const {side} of hands) {
        const sign = side==="Left" ? 1 : -1;
        point(side+"UpLeg",side+"Leg",sign*0.42,-0.28,1,1);
        point(side+"Leg",side+"Foot",0,-1,-0.38,1);
        grip(side,handle.set(sign*0.29,1.17,0.58));
      }
      return;
    }
    if (moving && free && idle<1) {
      for (const {side} of hands) {
        const sign = side==="Left" ? 1 : -1;
        const run = s.anim===Anim.Run;
        point(side+"Arm",side+"ForeArm",sign*(run?0.31:0.26),0,0,0.8*(1-idle),true);
        point(side+"ForeArm",side+"Hand",sign*(run?-0.19:0.01),0,0,0.75*(1-idle),true);
      }
    }
    if (idle && !s.shovel && !down && !dive && !kick) {
      const breath = Math.sin(phase+time*1.9);
      const lean = Math.sin(phase+time*0.93)*idle;
      spine?.rotateX(-0.019*breath*idle);
      bones.get("Spine")?.rotateZ(0.026*lean);
      bones.get("Head")?.rotateZ(-0.018*lean);
      for (const {side} of hands) {
        const sign = side==="Left" ? 1 : -1;
        if (!boy && side==="Right" && s.snow===SnowState.Holding) continue;
        point(side+"Arm",side+"ForeArm",sign*0.27,-1,-0.12,idle);
        point(side+"ForeArm",side+"Hand",sign*0.015,-1,0.22+0.02*breath,idle);
      }
    }
    if (free && (moving || idle)) {
      for (const {bone,rest} of hands) {
        if (bone && rest) bone.quaternion.slerp(rest,moving ? 0.85 : idle);
      }
    }
    if (s.dribble) {
      spine?.rotateX(0.09);
      grip("Right",s.dribble);
      return;
    }
    if (s.chat) {
      const {gesture,nod} = s.chat;
      spine?.rotateY(gesture*0.18);
      bones.get("Head")?.rotateX(nod*0.14);
      point("RightArm","RightForeArm",-0.42,-0.78,0.42,gesture);
      point("RightForeArm","RightHand",0.25,0.46,0.8,gesture);
      return;
    }
    if (s.shovel) {
      const { bend, turn, shaft } = s.shovel;
      bones.get("Spine")?.rotateX(bend*0.7);
      spine?.rotateX(bend*0.3).rotateY(turn);
      bones.get("Head")?.rotateX(-bend * 0.35);
      grip("Right", s.shovel.grip);
      grip("Left", shaft);
      return;
    }
    if (down || dive || kick) {
      const rock = Math.sin(time * 8);
      spine?.rotateY(0.22 * down * rock);
      spine?.rotateX(0.25 * kick + 0.22*dive);
      bones.get("Head")?.rotateX(-0.43*dive + 0.28*down);
      hips.rotateZ(0.14*down*rock);
      hips.rotateY(-0.19*dive);
      for (const side of [-1, 1]) {
        const p = side > 0 ? "Left" : "Right";
        const bend = down * (0.48 + side * 0.36 * rock);
        point(p+"Arm", p+"ForeArm", side*0.7, 0.6 + bend, 0.28, down || dive);
        point(p+"ForeArm", p+"Hand", -side*0.42, 1, -0.2, down || dive);
        point(p+"Leg", p+"Foot", side*0.15, -1, -bend*2 - dive*0.45, down || dive);
      }
      // A short, playful boot flick toward the snow at the catch.
      point("RightUpLeg", "RightLeg", -0.24, -0.68, 0.66, kick);
      point("RightLeg", "RightFoot", -0.1, -0.65, 0.78, kick);
      return;
    }
    if (s.duck) {
      const k = s.duck;
      hips.position.y *= 1 - 0.51*k;
      hips.rotateX(0.89*k);
      spine?.rotateX(0.42*k);
      for (const {side} of hands) {
        const sign = side === "Left" ? 1 : -1;
        point(side+"UpLeg",side+"Leg",sign*0.36,-0.16,1,k);
        point(side+"Leg",side+"Foot",-sign*0.13,-0.6,-0.8,k);
        point(side+"Arm",side+"ForeArm",sign*0.55,-0.35,1,k);
        point(side+"ForeArm",side+"Hand",-sign*0.32,1,0.25,k);
      }
      return;
    }
    if (scoop) {
      hips.position.y *= 1 - 0.55 * scoop;
      hips.rotateX(0.82 * scoop);
      spine?.rotateX(0.32 * scoop);
      bones.get("Head")?.rotateX(-0.52 * scoop);
      for (const side of [-1, 1]) {
        const p = side > 0 ? "Left" : "Right";
        point(p+"UpLeg", p+"Leg", side*0.46, -0.23, 0.88, scoop);
        point(p+"Leg", p+"Foot", -side*0.18, -0.54, -0.83, scoop);
        point(p+"Arm", p+"ForeArm", side*0.03, -1, 0.1, scoop);
        point(p+"ForeArm", p+"Hand", -side*0.54, -1, 0.35, scoop);
      }
      return;
    }
    const reach = smoothstep(t, 0, 0.075), follow = smoothstep(t, 0.065, 0.36);
    const stroke = throwing ? 1 - smoothstep(t, 0.24, 0.55) : 0;
    const load = throwing ? (1 - reach) * stroke : wind;
    const drive = reach * stroke;
    spine?.rotateY(0.61 * drive - 0.46 * load);
    spine?.rotateX(0.31 * follow * stroke);
    bones.get("Head")?.rotateY(0.4 * load - 0.48 * drive);
    if (s.anim === Anim.Idle) {
      hips.rotateY(0.32 * (drive - load));
      hips.rotateZ(0.12 * load - 0.15 * follow * stroke);
      hips.position.y *= 1 - 0.065 * follow * stroke;
      point("RightLeg","RightFoot",-0.12,-1,-0.58,follow*stroke);
    }
    point("RightArm", "RightForeArm", -0.3, -1, 0.22, carry);
    point("RightForeArm", "RightHand", 0.52, 0.25, 1, carry);
    point("RightArm", "RightForeArm", -1, 0.15, -0.55, load);
    point("RightForeArm", "RightHand", 0.08, 1, -0.4, load);
    point("LeftArm", "LeftForeArm", 0.4, -0.28, 1, load);
    point("LeftForeArm", "LeftHand", -0.18, 0.12, 1, load);
    point("RightArm", "RightForeArm", -0.13 + 0.86*follow, 0.5-follow, 1, drive);
    point("RightForeArm", "RightHand", 0.16+follow, 0.21-follow, 1, drive);
    point("LeftArm", "LeftForeArm", 0.52, -1, -0.7, drive);
  }
  return { reset, pose };
}

import { pulse } from "../game/feedback";
import { VRMirror } from "./VRMirror";
import { VRGuide } from "./VRGuide";
import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Group, Mesh, Quaternion, Vector3, type WebGLRenderer } from "three";
import { SnowState, SNOW, DT } from "@lansdale/shared";
import { useHud } from "../game/store";
import type { Game } from "../game/Game";
import { catchFlight, release, snap, ThrowStroke } from "../game/vr";

export function VRButton({ gl }: { gl: WebGLRenderer }) {
  const [status, set] = useState("hidden");
  useEffect(() => {
    let active = true;
    navigator.xr?.isSessionSupported("immersive-vr").then(ok => {
      if (active && ok) set("Enter VR");
    }).catch(() => {});
    const ended = () => set("Enter VR");
    gl.xr.addEventListener("sessionend", ended);
    return () => {
      active = false;
      gl.xr.removeEventListener("sessionend", ended);
      void gl.xr.getSession()?.end().catch(() => {});
    };
  }, [gl]);
  if (status === "hidden") return null;
  async function enter() {
    set("Starting VR…");
    let session: XRSession | undefined;
    try {
      session = await navigator.xr!.requestSession("immersive-vr", { requiredFeatures: ["local-floor"] });
      await gl.xr.setSession(session);
      set("hidden");
    } catch {
      await session?.end().catch(() => {});
      set("VR unavailable · Retry");
    }
  }
  return <button style={{position:"absolute", top:"20%", left:"50%", transform:"translateX(-50%)", zIndex:10}}
    disabled={status === "Starting VR…"} onClick={enter}>{status}</button>;
}

// Sleeve and trim follow the winter outfit. Keep the mitten silhouette readable in snow.
const sleeves: Record<string, [string,string]> = {
  sean: ["#2149ad","#e84442"], patrick: ["#243358","#c4473e"],
  tom: ["#075449","#b7c0c1"], matt: ["#21212b","#ff7024"],
  anthony: ["#087441","#f2cc47"], kevin: ["#194732","#ffc542"],
  tommy: ["#293764","#eeeeef"], jason: ["#172e53","#959ca5"],
  lisa: ["#fafafa","#132b55"], hanna: ["#b41e32","#171724"],
  gerry: ["#bf2930","#f4f3ea"], sam: ["#f3f3eb","#bd2525"],
};

function Mitten({ side }: { side: number }) {
  const id = useHud(h => h.roster.find(r => r.self)?.character);
  const [coat, trim] = sleeves[id ?? "sean"] ?? sleeves.sean!;
  return <>
    <mesh scale={[0.052,0.065,0.093]}>
      <sphereGeometry args={[1,16,12]} />
      <meshStandardMaterial color="#253858" />
    </mesh>
    <mesh position={[side*0.044,0.036,-0.016]} rotation={[0,0,side*-0.55]}>
      <capsuleGeometry args={[0.023,0.044]} />
      <meshStandardMaterial color="#364f73" />
    </mesh>
    <mesh position={[0,0,0.076]} rotation={[Math.PI/2,0,0]}>
      <cylinderGeometry args={[0.052,0.05,0.045]} />
      <meshStandardMaterial color={trim} />
    </mesh>
    <mesh position={[0,-0.005,0.184]} rotation={[Math.PI/2,0,0]}>
      <cylinderGeometry args={[0.078,0.055,0.18,14]} />
      <meshStandardMaterial color={coat} roughness={0.78} />
    </mesh>
  </>;
}

// The camera and grips share local-floor coordinates. Move their common parent
// with the predicted player, leaving stereo projection and head pose to Three.
export function VRRig({ game }: { game: Game }) {
  const { gl, camera } = useThree();
  const mirror = useRef<VRMirror | null>(null);
  const guide = useRef<VRGuide | null>(null);
  const rig = useRef<Group>(null!);
  const left = useRef<Group>(null!);
  const right = useRef<Group>(null!);
  const ball = useRef<Mesh>(null!);
  const blink = useRef<Mesh>(null!);
  const meter = useRef<Group>(null!);
  const fill = useRef<Mesh>(null!);
  const [state] = useState(() => ({
    caught: false, catchYaw: 0, respawnFade: 0, blinkTime: 1, reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    grab: false, pigTrigger: false,
    snow: SnowState.None as number, packTime: 0, lastHit: 0, lastThrow: 0,
    palm: new Vector3(),
    turn: false, hand: "right" as "left" | "right", throwing: false, origin: new Vector3(), calibrated: false, mounted: false,
    stroke: new ThrowStroke(), leftRay: new Vector3(), rightRay: new Vector3(), head: new Vector3(),
    q: new Quaternion(),
  }));
  const input = game.input;
  useEffect(() => {
    const root = rig.current;
    const end = () => {
      if (camera.parent !== root) return;
      mirror.current?.dispose();
      mirror.current = null;
      guide.current?.dispose();
      guide.current = null;
      root.remove(camera);
      root.visible = false;
      input.resetControls();
      input.pitch = -0.12;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      state.mounted = state.calibrated = state.turn = state.throwing = false;
      state.caught = false;
      state.respawnFade = 0;
      state.grab = state.pigTrigger = false;
      state.stroke.clear();
      game.vrAim = undefined;
    };
    gl.xr.addEventListener("sessionend", end);
    return () => {
      gl.xr.removeEventListener("sessionend", end);
      end();
    };
  }, [camera, gl, input, state, game]);

  useFrame(({ scene }, dt, frame) => {
    if (!gl.xr.isPresenting) return;
    const root = rig.current;
    if (camera.parent !== root) {
      input.resetControls();
      state.lastHit = game.hitAt.get(game.selfId) ?? 0;
      state.lastThrow = game.throwAt.get(game.selfId) ?? 0;
      state.snow = game.self?.snow ?? SnowState.None;
      state.packTime = 0;
      root.add(camera);
      camera.near = 0.035;
    }
    const space = gl.xr.getReferenceSpace();
    const pose = space && frame?.getViewerPose(space);
    root.visible = !!pose;
    left.current.visible = right.current.visible = false;
    let x = 0, z = 0, turn = 0, jump = false, pack = false, skip = false;
    let leftPad: Gamepad | undefined, rightPad: Gamepad | undefined;
    let grab = false;
    let leftTrigger = false, rightTrigger = false, peek = false;
    if (pose && space && frame && frame.session.visibilityState === "visible") {
      const { position, orientation } = pose.transform;
      state.head.set(0,0,-1).applyQuaternion(state.q.copy(orientation));
      const heading = Math.atan2(-state.head.x, -state.head.z);
      if (!state.calibrated) {
        state.origin.set(position.x, position.y - 1.6, position.z);
        root.rotation.y = input.yaw - heading;
        state.calibrated = true;
      }
      for (const source of frame.session.inputSources) {
        const pad = source.gamepad;
        if (!pad || !source.gripSpace || source.handedness === "none") continue;
        const grip = frame.getPose(source.gripSpace, space);
        if (!grip) continue;
        const isLeft = source.handedness === "left";
        const hand = isLeft ? left.current : right.current;
        hand.visible = true;
        hand.position.copy(grip.transform.position);
        hand.quaternion.copy(grip.transform.orientation);
        const ray = frame.getPose(source.targetRaySpace, space);
        (isLeft ? state.leftRay : state.rightRay).set(0,0,-1)
          .applyQuaternion(state.q.copy(ray?.transform.orientation ?? grip.transform.orientation));
        if (pad.buttons[1]?.pressed) {
          pack = true;
          if (!state.throwing && game.self?.snow === SnowState.None) state.hand = source.handedness;
        }
        if (isLeft) {
          x = pad.axes[2] ?? 0;
          z = -(pad.axes[3] ?? 0);
          leftPad = pad;
          leftTrigger = !!pad.buttons[0]?.pressed;
          skip = !!pad.buttons[4]?.pressed;
          grab = !!pad.buttons[5]?.pressed;
        } else {
          turn = pad.axes[2] ?? 0;
          peek = !!pad.buttons[5]?.pressed || !!pad.buttons[3]?.pressed; // B or right stick click.
          jump = !!pad.buttons[4]?.pressed;
          rightPad = pad;
          rightTrigger = !!pad.buttons[0]?.pressed;
        }
      }
      // Require recentering after a tilted stick click so release cannot snap the view.
      const step = snap(turn, peek || state.turn);
      state.turn = step.latched;
      if (step.turn) {
        // Pivot around the headset even if the player has leaned off center.
        const offset = new Vector3(position.x, state.origin.y, position.z);
        state.origin.sub(offset).applyAxisAngle(root.up, -step.turn).add(offset);
        root.rotation.y += step.turn;
      }
      input.yaw = root.rotation.y + heading;
    }
    const moving = Math.hypot(x,z) > 0.2;
    input.touch.mx = moving ? x : 0;
    input.touch.mz = moving ? z : 0;
    input.hold("jump", jump);
    input.hold("collect", pack);
    const carryingPig = useHud.getState().pig === "carry";
    const holding = game.self?.snow === SnowState.Holding;
    // The first trigger owns this throw until release, even if both are squeezed.
    if (!state.throwing && !state.pigTrigger && (holding || carryingPig) && leftTrigger !== rightTrigger) {
      state.hand = leftTrigger ? "left" : "right";
    }
    const useLeft = state.hand === "left";
    const hand = useLeft ? left.current : right.current;
    const trigger = useLeft ? leftTrigger : rightTrigger;
    const ray = useLeft ? state.leftRay : state.rightRay;
    const aiming = holding && trigger && hand.visible;
    const releasing = state.throwing && !trigger && hand.visible && holding;
    const velocity = aiming || releasing ? state.stroke.sample(hand.position, state.head, dt) : null;
    const shot = releasing && velocity
      ? release(velocity, ray, root.rotation.y, game.throwPower, useLeft) : undefined;
    if (!aiming) state.stroke.clear();
    state.throwing = aiming;
    // A missed tracking frame cancels a heave. Only release from the hand that armed it counts.
    const heave = carryingPig && state.pigTrigger && hand.visible && !trigger;
    const pigAction = grab && !state.grab ? "grab" : heave ? "heave" : undefined;
    state.grab = grab;
    state.pigTrigger = carryingPig && hand.visible && trigger && !grab;
    game.frame(Math.min(dt, 0.25), shot, aiming, pigAction);
    game.vrAim = aiming && velocity
      ? release(velocity, ray, root.rotation.y, game.throwPower, useLeft) : undefined;
    const snow = game.self?.snow ?? SnowState.None;
    const pad = useLeft ? leftPad : rightPad;
    const hit = game.hitAt.get(game.selfId) ?? 0;
    const thrown = game.throwAt.get(game.selfId) ?? 0;
    if (snow === SnowState.Collecting && state.snow !== snow) pulse(pad, 0.18, 100);
    if (snow === SnowState.Holding && state.snow !== snow) pulse(pad, 0.36, 55);
    if (thrown > state.lastThrow) pulse(pad, 0.48, 45);
    if (hit > state.lastHit) {
      pulse(leftPad, 0.68, 115);
      pulse(rightPad, 0.68, 115);
    }
    const caught = (game.self?.caughtUntil ?? 0) > 0;
    if (caught && !state.caught) {
      pulse(leftPad, 0.94, 190);
      pulse(rightPad, 0.94, 190);
      state.blinkTime = 0;
      state.catchYaw = input.yaw;
    }
    if (!caught && state.caught && !state.reduce) state.respawnFade = 1;
    state.caught = caught;
    state.blinkTime += dt;
    const remaining = ((game.self?.caughtUntil ?? 0) - game.serverTick(performance.now())) * DT;
    const flight = catchFlight(remaining, !caught || state.reduce);
    const dip = !state.reduce && state.blinkTime < 0.48 ? 0.64 * Math.sin(Math.PI * state.blinkTime / 0.48) ** 2 : 0;
    const opacity = Math.max(dip, flight.fade, state.respawnFade);
    state.respawnFade = Math.max(0, state.respawnFade - dt / 0.65);
    blink.current.visible = !!pose && opacity > 0;
    if (pose && blink.current.visible) {
      blink.current.position.copy(pose.transform.position);
      blink.current.quaternion.copy(pose.transform.orientation);
      blink.current.translateZ(-0.15);
      const mat = blink.current.material;
      if (!Array.isArray(mat)) mat.opacity = opacity;
    }
    state.lastHit = hit;
    state.lastThrow = thrown;
    state.snow = snow;
    state.packTime = snow === SnowState.Collecting ? state.packTime + dt : 0;
    ball.current.position.set(0,0.09,-0.105).applyQuaternion(hand.quaternion).add(hand.position);
    const other = useLeft ? right.current : left.current;
    if (snow === SnowState.Collecting && other.visible) {
      state.palm.set(0,0.09,-0.105).applyQuaternion(other.quaternion).add(other.position);
      const distance = state.palm.distanceTo(ball.current.position);
      ball.current.position.lerp(state.palm, Math.max(0, Math.min(0.5, (0.46 - distance) * 2.5)));
    }
    meter.current.visible = !!game.vrAim;
    if (game.vrAim && pose) {
      meter.current.position.copy(ball.current.position);
      meter.current.position.y += 0.16;
      meter.current.quaternion.copy(pose.transform.orientation);
      fill.current.scale.x = game.vrAim.power;
      fill.current.position.x = (game.vrAim.power - 1) * 0.09;
    }
    if (pose && frame?.session.visibilityState === "visible") {
      guide.current ??= new VRGuide(root, state.head);
      guide.current.update(game, pose.transform.position, state.q.copy(pose.transform.orientation),
        left.current, moving, jump, !!shot, skip);
    }
    // Seat the current headset position, not the spot where VR started.
    // Anchor once so natural leaning and looking around still work during the ride.
    if (!game.sledding) state.mounted = false;
    else if (!state.mounted && pose && frame?.session.visibilityState === "visible") {
      const { x, z } = pose.transform.position;
      state.origin.set(x, state.origin.y, z);
      state.mounted = true;
    }
    root.position.copy(state.origin).applyQuaternion(root.quaternion).negate().add(game.selfPos);
    root.position.y += flight.lift;
    root.position.x += Math.sin(state.catchYaw) * flight.back;
    root.position.z += Math.cos(state.catchYaw) * flight.back;
    if (caught) left.current.visible = right.current.visible = meter.current.visible = false;
    ball.current.visible = hand.visible && (holding || game.self?.snow === SnowState.Collecting);
    ball.current.scale.setScalar(holding ? 1 : 0.22 + 0.78 * Math.min(1, state.packTime / (SNOW.collectTicks * DT)));
    if (peek && pose) {
      mirror.current ??= new VRMirror(root);
      mirror.current.update(gl, scene, pose.transform, input.yaw, performance.now());
    } else mirror.current?.hide();
  });
  return <group ref={rig} visible={false}>
    <mesh ref={blink} visible={false} renderOrder={10000} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial transparent depthTest={false} depthWrite={false} color="black" toneMapped={false} />
    </mesh>
    <group ref={left}><Mitten side={1} /></group>
    <group ref={right}><Mitten side={-1} /></group>
    <mesh ref={ball}>
      <sphereGeometry args={[SNOW.radius,20,14]} />
      <meshStandardMaterial color="#f4faff" />
    </mesh>
    <group ref={meter} visible={false}>
      <mesh>
        <planeGeometry args={[0.19,0.024]} />
        <meshBasicMaterial color="#11243a" toneMapped={false} />
      </mesh>
      <mesh ref={fill} position={[0,0,0.002]}>
        <planeGeometry args={[0.18,0.014]} />
        <meshBasicMaterial color="#ff962f" toneMapped={false} />
      </mesh>
    </group>
  </group>;
}

import { VRGuide } from "./VRGuide";
import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Group, Mesh, Quaternion, Vector3, type WebGLRenderer } from "three";
import { SnowState, SNOW } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { release, snap } from "../game/vr";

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

function Mitten({ side }: { side: number }) {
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
      <meshStandardMaterial color="#a42736" />
    </mesh>
  </>;
}

// The camera and grips share local-floor coordinates. Move their common parent
// with the predicted player, leaving stereo projection and head pose to Three.
export function VRRig({ game }: { game: Game }) {
  const { gl, camera } = useThree();
  const guide = useRef<VRGuide | null>(null);
  const rig = useRef<Group>(null!);
  const left = useRef<Group>(null!);
  const right = useRef<Group>(null!);
  const ball = useRef<Mesh>(null!);
  const [state] = useState(() => ({
    turn: false, throwing: false, origin: new Vector3(), calibrated: false,
    last: new Vector3(), velocity: new Vector3(), ray: new Vector3(), head: new Vector3(),
    q: new Quaternion(), tracked: false,
  }));
  const input = game.input;
  useEffect(() => {
    const root = rig.current;
    const end = () => {
      if (camera.parent !== root) return;
      guide.current?.dispose();
      guide.current = null;
      root.remove(camera);
      root.visible = false;
      input.resetControls();
      input.pitch = -0.12;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      state.calibrated = state.turn = state.throwing = state.tracked = false;
    };
    gl.xr.addEventListener("sessionend", end);
    return () => {
      gl.xr.removeEventListener("sessionend", end);
      end();
    };
  }, [camera, gl, input, state]);

  useFrame((_, dt, frame) => {
    if (!gl.xr.isPresenting) return;
    const root = rig.current;
    if (camera.parent !== root) {
      input.resetControls();
      root.add(camera);
      camera.near = 0.035;
    }
    const space = gl.xr.getReferenceSpace();
    const pose = space && frame?.getViewerPose(space);
    root.visible = !!pose;
    left.current.visible = right.current.visible = false;
    let x = 0, z = 0, turn = 0, jump = false, pack = false, trigger = false, skip = false;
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
        if (isLeft) {
          x = pad.axes[2] ?? 0;
          z = -(pad.axes[3] ?? 0);
          pack = !!pad.buttons[1]?.pressed;
        } else {
          turn = pad.axes[2] ?? 0;
          jump = !!pad.buttons[4]?.pressed;
          skip = !!pad.buttons[5]?.pressed;
          trigger = !!pad.buttons[0]?.pressed;
          const ray = frame.getPose(source.targetRaySpace, space);
          state.ray.set(0,0,-1).applyQuaternion(state.q.copy(ray?.transform.orientation ?? grip.transform.orientation));
          if (state.tracked && dt > 0 && dt < 0.1) {
            state.last.subVectors(hand.position, state.last).divideScalar(dt);
            state.velocity.lerp(state.last, 1 - Math.exp(-dt * 32));
          } else state.velocity.setScalar(0);
          state.last.copy(hand.position);
        }
      }
      const step = snap(turn, state.turn);
      state.turn = step.latched;
      if (step.turn) {
        // Pivot around the headset even if the player has leaned off center.
        const offset = new Vector3(position.x, state.origin.y, position.z);
        state.origin.sub(offset).applyAxisAngle(root.up, -step.turn).add(offset);
        root.rotation.y += step.turn;
      }
      input.yaw = root.rotation.y + heading;
    }
    state.tracked = right.current.visible;
    const moving = Math.hypot(x,z) > 0.2;
    input.touch.mx = moving ? x : 0;
    input.touch.mz = moving ? z : 0;
    input.hold("jump", jump);
    input.hold("collect", pack);
    const holding = game.self?.snow === SnowState.Holding;
    const shot = state.throwing && !trigger && state.tracked && holding
      ? release(state.velocity, state.ray, root.rotation.y, game.throwPower) : undefined;
    state.throwing = trigger && holding;
    game.frame(Math.min(dt, 0.25), shot, state.throwing);
    if (pose && frame?.session.visibilityState === "visible") {
      guide.current ??= new VRGuide(root, state.head);
      guide.current.update(game, pose.transform.position, state.q.copy(pose.transform.orientation),
        left.current, moving, jump, !!shot, skip);
    }
    root.position.copy(state.origin).applyQuaternion(root.quaternion).negate().add(game.selfPos);
    ball.current.visible = holding || game.self?.snow === SnowState.Collecting;
    ball.current.scale.setScalar(holding ? 1 : 0.55);
  });
  return <group ref={rig} visible={false}>
    <group ref={left}><Mitten side={1} /></group>
    <group ref={right}>
      <Mitten side={-1} />
      <mesh ref={ball} position={[0,0.09,-0.105]}>
        <sphereGeometry args={[SNOW.radius,20,14]} />
        <meshStandardMaterial color="#f4faff" />
      </mesh>
    </group>
  </group>;
}

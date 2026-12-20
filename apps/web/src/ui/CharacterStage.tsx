import { Suspense, useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Anim, CHARACTER_SIZE, SnowState } from "@lansdale/shared";
import type { AvatarState } from "../scene/Avatar";
import { CharacterModel } from "../scene/CharacterModel";

/** The character on a little mound of snow, turning slowly from side to side. */
function Figure({ character, onReady }: { character: string; onReady: () => void }) {
  const root = useRef<THREE.Group>(null!);
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 1e9, sinceHit: 1e9, aiming: false });
  useFrame(({ clock }) => {
    // Players face -Z; half a turn brings them round to the camera.
    root.current.rotation.y = Math.PI + Math.sin(clock.elapsedTime * 0.6) * 0.5;
  });
  return (
    <group ref={root}>
      <CharacterModel character={character} state={state} faded={false} onReady={onReady} />
    </group>
  );
}

/** How near the lobby camera comes (the face) and how far it backs off (the whole kid), in meters. */
const NEAR = 1.3;
const FAR = 4.8;
const START = 2.7;

/**
 * The mouse wheel, or two fingers pinching, brings the camera in to the face or back out to the
 * whole figure. It looks higher the closer it is, so the face stays in the frame.
 */
function Zoom({ size }: { size: number }) {
  const { camera, gl } = useThree();
  const want = useRef(START);
  const now = useRef(START);
  useEffect(() => {
    const el = gl.domElement;
    const clamp = (d: number) => Math.max(NEAR, Math.min(FAR, d));
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      want.current = clamp(want.current * Math.exp(e.deltaY * 0.0015));
    };
    let pinch = 0;
    const spread = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch = spread(e);
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const s = spread(e);
      want.current = clamp((want.current * pinch) / s);
      pinch = s;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
    };
  }, [gl]);
  useFrame((_, dt) => {
    now.current += (want.current - now.current) * (1 - Math.exp(-dt * 10));
    const d = now.current;
    // Up close it looks at the face, which sits higher or lower with the kid's height.
    const t = (d - NEAR) / (FAR - NEAR);
    const look = 1.42 * size * (1 - t) + 0.92 * t;
    camera.position.set(0, look + 0.16, d);
    camera.lookAt(0, look, 0);
  });
  return null;
}

/** The lobby's 3D preview of one character, close in to begin with; the wheel or a pinch zooms. `onReady` fires once that character's model is on screen. */
export function CharacterStage({ character, onReady }: { character: string; onReady: (character: string) => void }) {
  return (
    <Canvas shadows flat dpr={[1, 1.75]} camera={{ fov: 30, near: 0.1, far: 30, position: [0, 1.4, START] }}>
      <Zoom size={CHARACTER_SIZE[character] ?? 1} />
      <hemisphereLight args={["#eaf2ff", "#9aa7b8", 1.5]} />
      <directionalLight position={[2.5, 4, 3]} intensity={2} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh position={[0, -0.06, 0]} scale={[1, 0.12, 1]} receiveShadow>
        <sphereGeometry args={[1.15, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#f7fafd" roughness={1} />
      </mesh>
      <Suspense fallback={null}>
        {/* Keyed, so switching character swaps the whole figure instead of re-skinning the old one. */}
        <Figure key={character} character={character} onReady={() => onReady(character)} />
      </Suspense>
    </Canvas>
  );
}

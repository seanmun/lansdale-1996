import { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Anim, SnowState } from "@lansdale/shared";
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

/** The lobby's 3D preview of one character, close in: from about the knees up, so the face can be seen. `onReady` fires once that character's model is on screen. */
export function CharacterStage({ character, onReady }: { character: string; onReady: (character: string) => void }) {
  return (
    <Canvas shadows flat dpr={[1, 1.75]} camera={{ fov: 30, near: 0.1, far: 30, position: [0, 1.3, 2.7] }} onCreated={({ camera }) => camera.lookAt(0, 1.12, 0)}>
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

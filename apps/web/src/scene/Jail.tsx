import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { FightPhase } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { useHud } from "../game/store";

const ORANGE = "#ff7a1a";
const POST = 0.9;

/** The jail, while a man hunt is on: a rope round the yard the prisoners are kept in, and a sign over it. */
export function Jail({ game }: { game: Game }) {
  const on = useHud((s) => s.hunt && s.fightPhase !== FightPhase.Idle && s.fightPhase !== FightPhase.Over);
  const sign = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 80, 20);
    ctx.fill();
    ctx.fillStyle = "#1a1206";
    ctx.font = "800 56px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("JAIL", 128, 52);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
  useEffect(() => () => sign.dispose(), [sign]);

  const r = game.world.hunt?.yard;
  if (!on || !r) return null;
  // Just inside the fences, where it can be seen.
  const w = r.maxX - r.minX - 0.2;
  const d = r.maxZ - r.minZ - 0.2;
  const rope = <meshStandardMaterial color={ORANGE} emissive={ORANGE} emissiveIntensity={0.6} />;
  return (
    <group position={[(r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2]}>
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <mesh key={`${x}${z}`} position={[(x * w) / 2, POST / 2, (z * d) / 2]} castShadow>
            <boxGeometry args={[0.07, POST, 0.07]} />
            <meshStandardMaterial color="#6b4a2f" />
          </mesh>
        )),
      )}
      {[-1, 1].map((s) => (
        <mesh key={`x${s}`} position={[0, POST - 0.12, (s * d) / 2]}>
          <boxGeometry args={[w, 0.04, 0.04]} />
          {rope}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`z${s}`} position={[(s * w) / 2, POST - 0.12, 0]}>
          <boxGeometry args={[0.04, 0.04, d]} />
          {rope}
        </mesh>
      ))}
      <sprite position={[0, 3.6, 0]} scale={[1.6, 0.6, 1]}>
        <spriteMaterial map={sign} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}

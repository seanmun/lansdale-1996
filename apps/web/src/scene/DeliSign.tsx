import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { DELI, houseFrame } from "@lansdale/world";
import type { Game } from "../game/Game";

/** The lettering on the deli's red board: cream script, as on the real one. */
function signTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 392;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#a3202e";
  ctx.fillRect(0, 0, 1024, 392);
  // The board's notched corners.
  ctx.fillStyle = "#b7b0a0";
  for (const [x, y] of [[0, 0], [1024, 0], [0, 392], [1024, 392]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#f1dfb4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const script = '"Snell Roundhand", "Apple Chancery", "Edwardian Script ITC", "Lucida Handwriting", "Brush Script MT", cursive';
  ctx.font = `italic 170px ${script}`;
  ctx.fillText("Giuliano\u2019s", 512, 130, 900);
  ctx.fillText("Deli", 560, 290, 900);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** The sign on Giuliano's Deli. The board itself is part of the building (see Deli.ts). */
export function DeliSign({ game }: { game: Game }) {
  const tex = useMemo(signTexture, []);
  useEffect(() => () => tex.dispose(), [tex]);
  const look = game.world.decor?.find((b) => b.variant === "deli-e");
  if (!look) return null;
  const f = houseFrame({ minX: look.x - look.hx, maxX: look.x + look.hx, minZ: look.z - look.hz, maxZ: look.z + look.hz }, "e");
  const [x, z] = f.at((DELI.sign[0] + DELI.sign[1]) / 2, -0.075);
  return (
    <mesh position={[x, (DELI.signY[0] + DELI.signY[1]) / 2, z]} rotation-y={Math.PI / 2}>
      <planeGeometry args={[DELI.sign[1] - DELI.sign[0], DELI.signY[1] - DELI.signY[0]]} />
      <meshStandardMaterial map={tex} roughness={0.9} />
    </mesh>
  );
}

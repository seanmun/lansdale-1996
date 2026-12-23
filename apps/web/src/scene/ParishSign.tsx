import { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import type { WorldBox } from "@lansdale/shared";

// Painted plywood Christmas display and interchangeable marquee letters.
function paint(angels: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 400;
  const c = canvas.getContext("2d")!;
  c.textAlign = "center";
  if (!angels) {
    c.fillStyle = "#ac3025";
    c.fillRect(0,0,1024,400);
    c.fillStyle = "#ffe7ae";
    c.font = "bold 92px sans-serif";
    c.fillText("Saint Stanislaus",512,94,960);
    c.font = "bold 38px serif";
    c.fillText("ROMAN CATHOLIC COMMUNITY",512,151);
    c.font = "bold 26px serif";
    c.fillText("F O U N D E D   1 8 7 6",512,190);
    c.fillStyle = "#f3ead7";
    c.fillRect(12,210,1000,181);
    c.fillStyle = "#2a2d2f";
    c.font = "bold 64px monospace";
    c.fillText("K AND PRE-K CHRISTMAS SHOW",512,282,970);
    c.fillText("DECEMBER 12   2 PM",512,365);
  } else {
    for (const flip of [false,true]) {
      c.save();
      if (flip) { c.translate(1024,0); c.scale(-1,1); }
      c.fillStyle = "#fff1b9";
      c.fill(new Path2D("M182 167 Q25 -65 27 82 Q33 253 158 283 Z"));
      c.fillStyle = "#acdbcd";
      c.fill(new Path2D("M158 112 Q205 91 232 136 L344 178 L317 221 L226 178 L271 387 L65 381 Z"));
      c.fillStyle = "#f7ce99";
      c.beginPath(); c.arc(186,82,43,0,Math.PI*2); c.fill();
      c.fillStyle = "#c19762";
      c.fill(new Path2D("M226 69 Q164 12 173 124 L116 167 Q104 22 180 32 Q221 29 226 69"));
      c.strokeStyle = "#ffe071"; c.lineWidth = 11;
      c.beginPath(); c.ellipse(178,29,49,13,0,0,2*Math.PI); c.stroke();
      c.restore();
    }
    c.fillStyle = "#527b70";
    c.fill(new Path2D("M308 142 Q512 200 716 142 L716 226 Q512 284 308 226 Z"));
    c.fillStyle = "#fff2bd"; c.font = "italic bold 48px serif";
    c.fillText("Peace on Earth",512,218);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function ParishSign({box}:{box:WorldBox}) {
  const [board,display] = useMemo(()=>[paint(false),paint(true)] as const,[]);
  useEffect(()=>()=>{board.dispose(); display.dispose();},[board,display]);
  return <>
    <mesh position={[box.x-0.215,1.36,box.z]} rotation-y={-Math.PI/2}>
      <planeGeometry args={[5.38,1.86]}/><meshStandardMaterial map={board}/>
    </mesh>
    <mesh position={[box.x+3,1.06,908.9]} rotation-y={-Math.PI/2}>
      <planeGeometry args={[5.2,2.04]}/><meshStandardMaterial map={display} alphaTest={0.5}/>
    </mesh>
  </>;
}

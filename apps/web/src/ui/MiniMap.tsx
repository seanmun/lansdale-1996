import { useEffect, useRef, useState } from "react";
import { boxesIn } from "@lansdale/shared";
import type { Game } from "../game/Game";

/** Meters across the small map, and across the big one. */
const SMALL_SPAN = 240;
const BIG_SPAN = 520;

/**
 * A map of the streets around the player, up Broad St at the top like
 * docs/neighborhood-map.svg. Click it or press M for a large one with street
 * names and building numbers.
 */
export function MiniMap({ game }: { game: Game }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [big, setBig] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyM" && !e.repeat && !game.input.suspended && !(e.target instanceof HTMLInputElement)) setBig((b) => !b);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game]);

  useEffect(() => {
    const draw = () => {
      const el = canvas.current;
      if (!el) return;
      const size = el.clientWidth;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (el.width !== Math.round(size * dpr)) el.width = el.height = Math.round(size * dpr);
      const ctx = el.getContext("2d")!;
      const world = game.world;
      const span = big ? BIG_SPAN : SMALL_SPAN;
      const k = (size * dpr) / span;
      const { x: px, z: pz } = game.selfPos;
      const view = { minX: px - span / 2, maxX: px + span / 2, minZ: pz - span / 2, maxZ: pz + span / 2 };
      const X = (x: number) => (x - view.minX) * k;
      const Z = (z: number) => (z - view.minZ) * k;
      const seen = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
        r.maxX > view.minX && r.minX < view.maxX && r.maxZ > view.minZ && r.minZ < view.maxZ;
      const fill = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
        ctx.fillRect(X(r.minX), Z(r.minZ), (r.maxX - r.minX) * k, (r.maxZ - r.minZ) * k);

      ctx.fillStyle = "#eef2f6";
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.fillStyle = "#a9a39a";
      for (const r of world.paved ?? []) if (seen(r)) fill(r);
      ctx.fillStyle = "#6b7078";
      for (const r of world.roads) if (seen(r)) fill(r);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const numbers: [string, number, number][] = [];
      for (const b of boxesIn(world, view.minX, view.maxX, view.minZ, view.maxZ)) {
        if (b.kind !== "house" && b.kind !== "building") continue;
        ctx.fillStyle = b.color ?? "#9a8f85";
        ctx.fillRect(X(b.x - b.hx), Z(b.z - b.hz), b.hx * 2 * k, b.hz * 2 * k);
        const m = /^b0*(\d+)$/.exec(b.id);
        if (m) numbers.push([m[1]!, X(b.x), Z(b.z)]);
        else if (b.id === "bank") numbers.push(["BANK", X(b.x), Z(b.z)]);
      }
      if (big) {
        ctx.font = `600 ${9 * dpr}px system-ui, sans-serif`;
        ctx.lineWidth = 2.5 * dpr;
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.fillStyle = "#111";
        // Row houses are too tight for every number; skip one that would sit on another.
        const taken: [number, number][] = [];
        for (const [label, x, z] of numbers) {
          if (taken.some(([tx, tz]) => Math.abs(tx - x) < 17 * dpr && Math.abs(tz - z) < 9 * dpr)) continue;
          taken.push([x, z]);
          ctx.strokeText(label, x, z);
          ctx.fillText(label, x, z);
        }
      }

      // Street names, written along each street where it crosses the view.
      ctx.font = `700 ${(big ? 11 : 9) * dpr}px system-ui, sans-serif`;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = "rgba(30,36,46,0.9)";
      ctx.fillStyle = "#fff";
      const done = new Set<string>();
      for (const r of world.roads) {
        if (!r.name || !seen(r) || done.has(r.name)) continue;
        const w = r.maxX - r.minX;
        const d = r.maxZ - r.minZ;
        if (Math.max(w, d) < Math.min(w, d) * 3) continue;
        const alongX = w > d;
        // The middle of the part of the street that is on the map.
        const cx = alongX ? (Math.max(r.minX, view.minX) + Math.min(r.maxX, view.maxX)) / 2 : (r.minX + r.maxX) / 2;
        const cz = alongX ? (r.minZ + r.maxZ) / 2 : (Math.max(r.minZ, view.minZ) + Math.min(r.maxZ, view.maxZ)) / 2;
        const visible = alongX ? Math.min(r.maxX, view.maxX) - Math.max(r.minX, view.minX) : Math.min(r.maxZ, view.maxZ) - Math.max(r.minZ, view.minZ);
        if (visible < span * 0.3) continue;
        done.add(r.name);
        ctx.save();
        ctx.translate(X(cx), Z(cz));
        if (!alongX) ctx.rotate(-Math.PI / 2);
        ctx.strokeText(r.name, 0, 0);
        ctx.fillText(r.name, 0, 0);
        ctx.restore();
      }

      // The player: an arrow pointing where the camera looks.
      ctx.save();
      ctx.translate(X(px), Z(pz));
      ctx.rotate(-game.input.yaw);
      const a = 7 * dpr;
      ctx.beginPath();
      ctx.moveTo(0, -a * 1.3);
      ctx.lineTo(a * 0.8, a * 0.8);
      ctx.lineTo(0, a * 0.35);
      ctx.lineTo(-a * 0.8, a * 0.8);
      ctx.closePath();
      ctx.fillStyle = "#e23d3d";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5 * dpr;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    draw();
    const id = setInterval(draw, 150);
    return () => clearInterval(id);
  }, [game, big]);

  return (
    <canvas
      ref={canvas}
      className={big ? "minimap big" : "minimap"}
      data-testid="minimap"
      onClick={() => setBig((b) => !b)}
      onTouchEnd={(e) => {
        e.preventDefault();
        setBig((b) => !b);
      }}
    />
  );
}

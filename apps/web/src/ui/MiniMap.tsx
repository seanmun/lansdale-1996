import { stStans } from "@lansdale/world";
import { SoloRoom } from "../net/solo";
import { useEffect, useRef, useState } from "react";
import { boxesIn, huntOn } from "@lansdale/shared";
import type { Game } from "../game/Game";
import { isTouch } from "./Touch";
import { usePanel } from "./usePanel";

/** Meters across the small map, and across the big one. */
const SMALL_SPAN = 240;
const BIG_SPAN = 520;

/**
 * A map of the streets around the player, up Broad St at the top like
 * docs/neighborhood-map.svg. Click it or press M for a large one with street
 * names and building numbers. It shrinks to an icon; M works from there too.
 */
export function MiniMap({ game }: { game: Game }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [big, setBig] = useState(false);
  const { open, choose } = usePanel("map", !isTouch); // a phone has no room to spare;
  const shown = open || big;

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
      // Screen position of a world point. Some worlds are drawn with +X at the top.
      const turned = world.mapUpX === true;
      const sx = (x: number, z: number) => (turned ? z - view.minZ : x - view.minX) * k;
      const sy = (x: number, z: number) => (turned ? view.maxX - x : z - view.minZ) * k;
      type R = { minX: number; maxX: number; minZ: number; maxZ: number };
      const seen = (r: R) => r.maxX > view.minX && r.minX < view.maxX && r.maxZ > view.minZ && r.minZ < view.maxZ;
      const fill = (r: R) => {
        const x0 = sx(r.minX, r.minZ);
        const x1 = sx(r.maxX, r.maxZ);
        const y0 = sy(r.minX, r.minZ);
        const y1 = sy(r.maxX, r.maxZ);
        ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      };

      ctx.fillStyle = "#eef2f6";
      ctx.fillRect(0, 0, el.width, el.height);
      for (const r of world.paved ?? []) {
        if (!seen(r)) continue;
        ctx.fillStyle = r.color === "#77736c" ? "#a9a39a" : (r.color ?? "#a9a39a");
        fill(r);
      }
      ctx.fillStyle = "#6b7078";
      for (const r of world.roads) if (seen(r)) fill(r);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const numbers: [string, number, number][] = [];
      for (const b of boxesIn(world, view.minX, view.maxX, view.minZ, view.maxZ)) {
        if (b.kind !== "house" && b.kind !== "building") continue;
        ctx.fillStyle = b.color ?? "#9a8f85";
        fill({ minX: b.x - b.hx, maxX: b.x + b.hx, minZ: b.z - b.hz, maxZ: b.z + b.hz });
        const m = /^b0*(\d+)$/.exec(b.id);
        if (m) numbers.push([b.address ? b.address.split(" ")[0]! : `#${m[1]}`, sx(b.x, b.z), sy(b.x, b.z)]);
        else if (b.id === "bank") numbers.push(["BANK", sx(b.x, b.z), sy(b.x, b.z)]);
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
        ctx.translate(sx(cx, cz), sy(cx, cz));
        if (alongX === turned) ctx.rotate(-Math.PI / 2);
        ctx.strokeText(r.name, 0, 0);
        ctx.fillText(r.name, 0, 0);
        ctx.restore();
      }

      // While a man hunt is on: how far you may go, and where the jail is.
      if (world.hunt && huntOn(game.huntState)) {
        const { area, yard: jail } = world.hunt;
        const outline = (r: R) => ctx.strokeRect(Math.min(sx(r.minX, r.minZ), sx(r.maxX, r.maxZ)), Math.min(sy(r.minX, r.minZ), sy(r.maxX, r.maxZ)), Math.abs(sx(r.maxX, r.maxZ) - sx(r.minX, r.minZ)), Math.abs(sy(r.maxX, r.maxZ) - sy(r.minX, r.minZ)));
        ctx.strokeStyle = "#ff7a1a";
        ctx.lineWidth = 3 * dpr;
        outline(area);
        // Kept on the edge of the map when it is further off than that.
        const jx = Math.max(16 * dpr, Math.min(el.width - 16 * dpr, sx((jail.minX + jail.maxX) / 2, (jail.minZ + jail.maxZ) / 2)));
        const jy = Math.max(9 * dpr, Math.min(el.height - 9 * dpr, sy((jail.minX + jail.maxX) / 2, (jail.minZ + jail.maxZ) / 2)));
        ctx.fillStyle = "#ff7a1a";
        ctx.beginPath();
        ctx.roundRect(jx - 15 * dpr, jy - 7 * dpr, 30 * dpr, 14 * dpr, 4 * dpr);
        ctx.fill();
        ctx.fillStyle = "#1a1206";
        ctx.font = `800 ${9 * dpr}px system-ui, sans-serif`;
        ctx.fillText("JAIL", jx, jy + 0.5 * dpr);
      }

      if (game.room instanceof SoloRoom && game.room.activity.guests.length) {
        const court = game.room.activity.guests[0]!;
        ctx.save();
        ctx.translate(sx(court.x,court.z),sy(court.x,court.z));
        ctx.scale(dpr,dpr);
        ctx.fillStyle="#ee8632";
        ctx.strokeStyle="#382516";
        ctx.lineWidth=1.2;
        ctx.beginPath();
        ctx.arc(0,0,6,0,Math.PI*2);
        ctx.fill();
        ctx.moveTo(-6,0); ctx.lineTo(6,0);
        ctx.moveTo(0,-6); ctx.lineTo(0,6);
        ctx.stroke();
        if (big) {
          ctx.font="bold 12px system-ui";
          ctx.textAlign="center";
          ctx.fillStyle="white";
          ctx.lineWidth=3;
          ctx.strokeText("Miller & Stine",0,-12);
          ctx.fillText("Miller & Stine",0,-12);
        }
        ctx.restore();
      }

      if (big && game.world.id === "lansdale") {
        const {x,z} = stStans.hoop;
        ctx.save();
        ctx.translate(sx(x,z),sy(x,z));
        ctx.scale(dpr,dpr);
        ctx.textAlign="center";
        ctx.font="bold 12px system-ui";
        ctx.lineWidth=3;
        ctx.strokeStyle="#312522";
        ctx.fillStyle="#fff5dd";
        ctx.strokeText("St. Stan’s",0,-9);
        ctx.fillText("St. Stan’s",0,-9);
        ctx.restore();
      }

      // The player: an arrow pointing where the camera looks.
      ctx.save();
      ctx.translate(sx(px, pz), sy(px, pz));
      ctx.rotate(turned ? -game.input.yaw - Math.PI / 2 : -game.input.yaw);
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
  }, [game, big, shown]);

  if (!shown) {
    return (
      <button className="corner-icon map-icon" onClick={() => choose(true)} aria-label="Open map" title="Map" data-testid="map-open">
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />
        </svg>
      </button>
    );
  }
  return (
    <div className={big ? "minimap big" : "minimap"} data-testid="minimap">
      <canvas
        ref={canvas}
        onClick={() => setBig((b) => !b)}
        onTouchEnd={(e) => {
          e.preventDefault();
          setBig((b) => !b);
        }}
      />
      {!big && (
        <button className="corner-close" onClick={() => choose(false)} aria-label="Minimize map" title="Minimize" data-testid="map-close">
          &#8211;
        </button>
      )}
    </div>
  );
}

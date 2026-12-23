import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { FightPhase, SnowState } from "@lansdale/shared";
import type { Action } from "../game/controls";
import type { Game } from "../game/Game";
import { useHud } from "../game/store";

/** True on phones and tablets: show on-screen controls instead of keyboard hints. */
export const isTouch =
  typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);

/** Keep receiving this finger's events even when it slides off the control. */
function capture(e: ReactPointerEvent): void {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // Not capturable (rare): the control still works while the finger stays on it.
  }
}

const STICK_RADIUS = 52;
const DEADZONE = 0.22;

/** Left thumb: a stick that appears to move under the finger. */
function Stick({ game }: { game: Game }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);

  const move = (e: ReactPointerEvent) => {
    if (pointer.current !== e.pointerId || !base.current) return;
    const r = base.current.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / STICK_RADIUS;
    let y = (e.clientY - (r.top + r.height / 2)) / STICK_RADIUS;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    setKnob({ x, y });
    const live = len >= DEADZONE;
    game.input.touch.mx = live ? x : 0;
    game.input.touch.mz = live ? -y : 0;
  };
  const end = (e: ReactPointerEvent) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    setKnob({ x: 0, y: 0 });
    game.input.touch.mx = 0;
    game.input.touch.mz = 0;
  };

  return (
    <div
      ref={base}
      className="stick"
      onPointerDown={(e) => {
        pointer.current = e.pointerId;
        capture(e);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="knob" style={{ transform: `translate(${knob.x * STICK_RADIUS}px, ${knob.y * STICK_RADIUS}px)` }} />
    </div>
  );
}

function HoldButton({ game, action, label, className }: { game: Game; action: Action; label: string; className: string }) {
  const up = () => game.input.hold(action, false);
  return (
    <button
      className={`touch-btn ${className}`}
      onPointerDown={(e) => {
        capture(e);
        game.input.hold(action, true);
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

/** On-screen controls: stick to move, drag anywhere else to look, buttons for the rest. */
export function TouchControls({ game }: { game: Game }) {
  const snow = useHud((s) => s.snow);
  const onSnow = useHud((s) => s.onSnow);
  const hiding = useHud((s) => s.hiding);
  const nearSled = useHud(s => s.nearSled);
  const nearDoor = useHud(s => s.nearDoor);
  const nearSpot = useHud((s) => s.nearSpot);
  const seeking = useHud((s) => s.hunt && s.fightPhase === FightPhase.Playing && s.roster.find((p) => p.self)?.team === s.seekers);
  const holding = snow === SnowState.Holding;
  const hockey = useHud((s) => s.hockey && (s.fightPhase === FightPhase.Countdown || s.fightPhase === FightPhase.Playing));
  const carrying = useHud((s) => s.carrying);
  const pig = useHud((s) => s.pig);
  return (
    <>
      <Stick game={game} />
      <div className="touch-buttons">
        {pig && !hiding ? (
          <HoldButton game={game} action="hide" label={pig === "near" ? "Grab pig" : "Let go"} className="hide ready" />
        ) : null}
        {nearSled && <HoldButton game={game} action="hide" label="Sled" className="hide ready" />}
        {nearDoor && <HoldButton game={game} action="hide" label="Knock" className="hide ready" />}
        {(hiding || (nearSpot && !pig)) && <HoldButton game={game} action="hide" label={hiding ? "Get out" : seeking ? "Search" : nearSpot === "tree" || nearSpot === "pine" ? "Climb" : "Hide"} className="hide ready" />}
        <HoldButton game={game} action="lookBack" label="Look back" className="back" />
        <HoldButton game={game} action="jump" label="Jump" className="jump" />
        {hockey ? (
          <HoldButton key="shoot" game={game} action="throw" label="Shoot" className={`main ${carrying ? "ready" : ""}`} />
        ) : pig === "carry" ? (
          <HoldButton key="heave" game={game} action="throw" label="Heave" className="main ready" />
        ) : holding ? (
          <HoldButton key="throw" game={game} action="throw" label="Throw" className="main ready" />
        ) : (
          <HoldButton key="pack" game={game} action="collect" label="Pack" className={`main ${onSnow ? "ready" : ""}`} />
        )}
      </div>
    </>
  );
}

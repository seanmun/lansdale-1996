import { useEffect, useRef, useState } from "react";
import { FIGHT, FightPhase, MAX_PLAYERS, SnowState, TEAMS, boxesIn } from "@lansdale/shared";
import { ACTIONS, DEFAULT_BINDINGS, keyLabel, saveBindings, type Action } from "../game/controls";
import type { Game } from "../game/Game";
import { useHud, type RosterEntry } from "../game/store";
import { MiniMap } from "./MiniMap";
import { usePanel } from "./usePanel";
import { TouchControls, isTouch } from "./Touch";
import { clockLabel } from "../game/sun";
import { currentSkyDate } from "../scene/Sky";

/** One per player slot. */
const DOTS = ["#d64545", "#3b7dd8", "#3fa35c", "#e39a2d", "#a05bd6", "#35b7b0", "#e56aa5", "#b7c43a", "#8a6a4f", "#c9d2de"];
/** A team colour, light enough to read as text on the dark panels. */
const lighter = (color: string) => `color-mix(in srgb, ${color} 55%, white)`;

function Key({ children }: { children: string }) {
  return <kbd>{children}</kbd>;
}

/** Lansdale's time of day, which the sky and street lamps follow. */
function Clock() {
  const [label, setLabel] = useState(() => clockLabel(currentSkyDate()));
  useEffect(() => {
    const id = setInterval(() => setLabel(clockLabel(currentSkyDate())), 15_000);
    return () => clearInterval(id);
  }, []);
  return <span className="tag">{label}</span>;
}

/**
 * Where the player is: the nearest street, and the number of the nearest
 * generated building (the same numbers as docs/neighborhood-map.svg), so a
 * building can be named when asking for a change.
 */
function Where({ game }: { game: Game }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const update = () => {
      const { x, z } = game.selfPos;
      const gap = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
        Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
      let street = "";
      let best = 45;
      for (const r of game.world.roads) {
        if (!r.name) continue;
        const d = gap(r);
        if (d < best) [best, street] = [d, r.name];
      }
      let building = "";
      best = 14;
      for (const b of boxesIn(game.world, x - 14, x + 14, z - 14, z + 14)) {
        const m = /^b0*(\d+)/.exec(b.id);
        if (!m) continue;
        const d = gap({ minX: b.x - b.hx, maxX: b.x + b.hx, minZ: b.z - b.hz, maxZ: b.z + b.hz });
        if (d < best) [best, building] = [d, b.address ?? `#${m[1]}`];
      }
      // An address already names its street.
      setLabel(/^\d/.test(building) ? building : [street, building].filter(Boolean).join(" \u00b7 "));
    };
    update();
    const id = setInterval(update, 400);
    return () => clearInterval(id);
  }, [game]);
  return label ? <div className="where" data-testid="where">{label}</div> : null;
}

/** How far the throw is wound up, shown under the crosshair while the throw button is held. */
function PowerBar({ game }: { game: Game }) {
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  // Driven straight from the game each frame: it changes too fast to go through React state.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (!bar.current || !fill.current) return;
      bar.current.style.opacity = game.aiming ? "1" : "0";
      fill.current.style.width = `${Math.round(game.throwPower * 100)}%`;
      fill.current.classList.toggle("full", game.throwPower >= 1);
      bar.current.setAttribute("aria-valuenow", String(Math.round(game.throwPower * 100)));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [game]);
  return (
    <div ref={bar} className="power" role="progressbar" aria-label="Throw power" aria-valuemin={0} aria-valuemax={100} data-testid="power">
      <div ref={fill} className="power-fill" />
    </div>
  );
}

function Prompt({ game }: { game: Game }) {
  const snow = useHud((s) => s.snow);
  const onSnow = useHud((s) => s.onSnow);
  useHud((s) => s.bindingsVersion);
  const b = game.input.bindings;
  if (isTouch) {
    if (snow === SnowState.Holding) return <>Hold Throw to wind up, let go to throw</>;
    if (snow === SnowState.Collecting) return <>Packing a snowball...</>;
    return onSnow ? <>Tap Pack to make a snowball</> : <>No snow here. Find some snow.</>;
  }
  if (snow === SnowState.Holding) {
    return (
      <>
        Hold <Key>Left mouse</Key> or <Key>{keyLabel(b.throw)}</Key> to wind up, release to throw
      </>
    );
  }
  if (snow === SnowState.Collecting) return <>Packing a snowball...</>;
  if (onSnow) {
    return (
      <>
        Press <Key>{keyLabel(b.collect)}</Key> to pack a snowball
      </>
    );
  }
  return <>The sidewalks and plowed lanes are cleared. Find some snow.</>;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Starting a fight, either kind, and picking a side for a team one. */
function FightButtons({ game }: { game: Game }) {
  const roster = useHud((s) => s.roster);
  const enough = roster.length >= FIGHT.minPlayers;
  const other = TEAMS[1 - (roster.find((p) => p.self)?.team ?? 0)]!;
  const rules = `${FIGHT.roundTicks / 1800} minutes, one point per hit`;
  const lonely = "Needs at least two players in the room";
  return (
    <div className="fight-buttons">
      <button data-testid="start-fight" disabled={!enough} title={enough ? `Everyone for themselves, ${rules}` : lonely} onClick={() => game.startFight(false)}>
        Free-for-all
      </button>
      <button data-testid="start-teams" disabled={!enough} title={enough ? `Two teams, ${rules}` : lonely} onClick={() => game.startFight(true)}>
        Red vs Blue
      </button>
      <button className="switch" data-testid="switch-team" onClick={() => game.switchTeam()}>
        Switch me to <b style={{ color: lighter(other.color) }}>{other.name}</b>
      </button>
    </div>
  );
}

/** How many names the scoreboard has room for while a fight is on. */
const LIVE_ROWS = 5;

/** The snowball fight: the countdown, then the clock and scores, then who won. */
function Fight({ game }: { game: Game }) {
  const phase = useHud((s) => s.fightPhase);
  const seconds = useHud((s) => s.fightSeconds);
  const roster = useHud((s) => s.roster);
  const teams = useHud((s) => s.fightTeams);
  const teamScores = useHud((s) => s.teamScores);
  if (phase === FightPhase.Idle) return null;
  const me = roster.find((p) => p.self);
  if (phase === FightPhase.Countdown) {
    return (
      <div className="fight fight-big" data-testid="fight">
        Snowball fight in <strong>{seconds}</strong>
        {teams && me && (
          <div className="your-team" style={{ background: TEAMS[me.team]!.color }} data-testid="your-team">
            You&rsquo;re on the {TEAMS[me.team]!.name} team
          </div>
        )}
      </div>
    );
  }
  const ranked = [...roster].sort((a, b) => b.score - a.score || a.slot - b.slot);
  const list = (players: RosterEntry[]) => (
    <ol className={players.length > LIVE_ROWS + 1 ? "scores wide" : "scores"} data-testid="scores">
      {players.map((p) => (
        <li key={p.id} className={p.self ? "me" : ""}>
          <span className="dot" style={{ background: teams ? TEAMS[p.team]!.color : DOTS[p.slot % DOTS.length] }} />
          <span className="who">{p.name}</span>
          <strong>{p.score}</strong>
        </li>
      ))}
    </ol>
  );
  const totals = teams && (
    <div className="team-scores" data-testid="team-scores">
      {TEAMS.map((t, i) => (
        <div key={t.name} style={{ background: t.color }}>
          {t.name} <strong>{teamScores[i]}</strong>
        </div>
      ))}
    </div>
  );
  if (phase === FightPhase.Playing) {
    // Only the leaders fit in the corner, and you, wherever you stand.
    const shown = ranked.filter((p, i) => i < LIVE_ROWS || p.self);
    return (
      <div className={`fight fight-live${seconds <= 10 ? " last" : ""}`} data-testid="fight">
        <div className="clock">{mmss(seconds)}</div>
        {totals}
        {list(shown)}
      </div>
    );
  }
  let headline: string;
  if (teams) {
    const [red, blue] = teamScores;
    headline = red === blue ? (red ? "It's a tie" : "Nobody landed a hit") : `${TEAMS[red > blue ? 0 : 1].name} team wins!`;
  } else {
    const best = ranked[0]?.score ?? 0;
    const winners = ranked.filter((p) => p.score === best);
    headline =
      best === 0 ? "Nobody landed a hit" : winners.length > 1 ? `Tie: ${winners.map((p) => p.name).join(" and ")}` : winners[0]!.self ? "You win!" : `${winners[0]!.name} wins!`;
  }
  return (
    <div className="fight fight-over panel" data-testid="fight">
      <h2>{headline}</h2>
      {totals}
      {list(ranked)}
      <p className="hint">Play again:</p>
      <FightButtons game={game} />
    </div>
  );
}

function Controls({ game, onClose }: { game: Game; onClose: () => void }) {
  const [bindings, setBindings] = useState(game.input.bindings);
  const [capturing, setCapturing] = useState<Action | null>(null);
  const apply = (next: Record<Action, string>) => {
    game.input.bindings = next;
    saveBindings(next);
    setBindings(next);
    useHud.getState().set({ bindingsVersion: useHud.getState().bindingsVersion + 1 });
  };

  // While waiting for a key, game input is suspended so the key press is not also an action.
  useEffect(() => {
    game.input.suspended = capturing !== null;
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape") {
        apply({ ...bindings, [capturing]: e.code });
      }
      setCapturing(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      game.input.suspended = false;
    };
  }, [capturing, bindings, game]);

  const reset = () => apply({ ...DEFAULT_BINDINGS });

  return (
    <div className="panel controls" role="dialog" aria-label="Controls">
      <h2>Controls</h2>
      <table>
        <tbody>
          <tr>
            <td>Move</td>
            <td>
              <Key>Arrow keys</Key> (always), or the letter keys below
            </td>
          </tr>
          <tr>
            <td>Camera</td>
            <td>Hold a mouse button and drag. Wheel zooms</td>
          </tr>
          {ACTIONS.map(({ action, label }) => (
            <tr key={action}>
              <td>{label}</td>
              <td>
                <button className="bind" onClick={() => setCapturing(action)} title="Click, then press a key to rebind">
                  {capturing === action ? "Press a key..." : keyLabel(bindings[action])}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Click a key to change it.</p>
      <div className="row">
        <button onClick={reset}>Reset to defaults</button>
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export function Hud({ game, onLeave }: { game: Game; onLeave: () => void }) {
  const roomCode = useHud((s) => s.roomCode);
  const roster = useHud((s) => s.roster);
  const status = useHud((s) => s.status);
  const locked = useHud((s) => s.pointerLocked);
  const toast = useHud((s) => s.toast);
  const showHelp = useHud((s) => s.showHelp);
  const set = useHud((s) => s.set);
  const fightPhase = useHud((s) => s.fightPhase);
  useHud((s) => s.bindingsVersion);
  const [copied, setCopied] = useState(false);
  const solo = roomCode === "SOLO";
  // Open at first in a room, where the invite link is; playing alone there is little in it.
  const { open: menuOpen, choose: setMenuOpen, setOpen: showMenu } = usePanel("menu", !solo);
  // A fight needs the whole screen. That is not the player's choice, so it is not remembered.
  useEffect(() => {
    if (fightPhase === FightPhase.Countdown) showMenu(false);
  }, [fightPhase, showMenu]);

  const invite = `${location.origin}${location.pathname}?room=${encodeURIComponent(roomCode)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt("Copy this invite link:", invite);
    }
  };

  return (
    <div className="hud">
      {!(solo && isTouch) && !menuOpen && (
        <button className="corner-icon menu-icon" onClick={() => setMenuOpen(true)} aria-label="Open menu" title="Menu" data-testid="menu-open">
          &#9776;
        </button>
      )}
      {!(solo && isTouch) && (
      <div className="panel top-left" hidden={!menuOpen}>
        <button className="corner-close" onClick={() => setMenuOpen(false)} aria-label="Minimize menu" title="Minimize" data-testid="menu-close">
          &#8211;
        </button>
        <div className="title">LANSDALE &rsquo;96 <span className="tag">{game.world.name}</span> <Clock /></div>
{!solo && (
<>
        <div className="row">
          <span>
            Room <strong data-testid="room-code">{roomCode}</strong>
          </span>
          <button onClick={copy}>{copied ? "Copied!" : "Copy invite link"}</button>
        </div>
        <ul className="roster" data-testid="roster">
          {roster.map((p) => (
            <li key={p.id} className={p.connected ? "" : "away"}>
              <span className="dot" style={{ background: DOTS[p.slot % DOTS.length] }} />
              {p.name}
              {p.self && <span className="you"> (you)</span>}
              {!p.connected && <span className="you"> reconnecting...</span>}
              <span className="team" style={{ color: lighter(TEAMS[p.team]!.color) }}>{TEAMS[p.team]!.name}</span>
            </li>
          ))}
        </ul>
        <div className="count">
          {roster.length} / {MAX_PLAYERS} players
        </div>
        {fightPhase === FightPhase.Idle && (
          <>
            <div className="count">Start a snowball fight:</div>
            <FightButtons game={game} />
          </>
        )}
</>
)}
        <div className="row">
          {!isTouch && <button onClick={() => set({ showHelp: !showHelp })}>Controls ({keyLabel(game.input.bindings.help)})</button>}
          {!solo && <button onClick={onLeave}>Leave</button>}
        </div>
      </div>
      )}

      <Where game={game} />
      <MiniMap game={game} />
      <div className="crosshair" />
      <PowerBar game={game} />
      <Fight game={game} />
      {status === "reconnecting" && <div className="banner">Connection lost. Reconnecting...</div>}
      {toast && <div className="toast" data-testid="toast">{toast}</div>}
      {!showHelp && isTouch && <div className="click-hint">Left stick moves. Drag anywhere else to look around.</div>}
      {!showHelp && !isTouch && (
        <div className="click-hint">
          <Key>Arrow keys</Key> move &nbsp;&middot;&nbsp; drag the mouse to turn the camera &nbsp;&middot;&nbsp; <Key>M</Key> map
        </div>
      )}
      <div className="prompt" data-testid="prompt">
        <Prompt game={game} />
      </div>
      {isTouch && <TouchControls game={game} />}
      {showHelp && <Controls game={game} onClose={() => set({ showHelp: false })} />}
    </div>
  );
}

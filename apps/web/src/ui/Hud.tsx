import { useEffect, useRef, useState } from "react";
import { FIGHT, FightPhase, HOCKEY, HUNT, MAX_PLAYERS, SnowState, TEAMS, TICK_RATE, boxesIn, huntWinner, type HideKind } from "@lansdale/shared";
import { ACTIONS, DEFAULT_BINDINGS, keyLabel, saveBindings, type Action } from "../game/controls";
import type { Game } from "../game/Game";
import { useHud, type RosterEntry } from "../game/store";
import { MiniMap } from "./MiniMap";
import { usePanel } from "./usePanel";
import { TouchControls, isTouch } from "./Touch";
import { clockLabel, currentSkyDate } from "../game/sun";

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
        // A fence or a trash can out the back is not the building itself.
        if (!m || (!b.address && b.id.includes("-"))) continue;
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

/** "Press Q to", or "Tap the button to" on a phone. */
function HideKey({ game }: { game: Game }) {
  return isTouch ? <>Tap the button to</> : <>Press <Key>{keyLabel(game.input.bindings.hide)}</Key> to</>;
}

const GET_IN: Record<HideKind, string> = { trashcan: "hide in the trash can", bush: "hide in the bush", pine: "climb up and hide", tree: "climb the tree" };
const LOOK_IN: Record<HideKind, string> = { trashcan: "look in the trash can", bush: "search the bush", pine: "search the tree", tree: "reach up into the tree" };
const HIDDEN: Record<HideKind, string> = {
  trashcan: "You're in the trash can. Nobody can see you.",
  bush: "You're in the bush. Nobody can see you.",
  pine: "You're up in the tree. Nobody can see you.",
  tree: "You're up the tree. Anyone who looks up can see you.",
};

/** Hiding, in a man hunt or just for fun. Null when there is nothing to say about it. */
function HidePrompt({ game }: { game: Game }) {
  const hiding = useHud((s) => s.hiding);
  const near = useHud((s) => s.nearSpot);
  const seeking = useHud((s) => s.hunt && s.fightPhase === FightPhase.Playing && s.roster.find((p) => p.self)?.team === s.seekers);
  if (useHud(s => s.nearSled)) return <><HideKey game={game} /> Ride sled</>;
  if (hiding) return <>{HIDDEN[hiding]} <HideKey game={game} /> get out</>;
  if (near) return <><HideKey game={game} /> {(seeking ? LOOK_IN : GET_IN)[near]}</>;
  return null;
}

/** The ceramic pig by the pool. */
function PigPrompt({ game }: { game: Game }) {
  const pig = useHud((s) => s.pig);
  useHud((s) => s.bindingsVersion);
  if (pig === "near") return <><HideKey game={game} /> grab the pig. It takes two to lift.</>;
  if (pig === "wait") return <>It won&rsquo;t budge. Get a friend to grab the other side. <HideKey game={game} /> let go</>;
  if (isTouch) return <>Carry it to the pool together, then tap Heave to throw it in</>;
  return (
    <>
      Carry it to the pool together. <Key>Left mouse</Key> or <Key>{keyLabel(game.input.bindings.throw)}</Key> to heave it in, <Key>{keyLabel(game.input.bindings.hide)}</Key> to let go
    </>
  );
}

/** What to do with the ball, or how to get it. */
function HockeyPrompt({ game }: { game: Game }) {
  const carrying = useHud((s) => s.carrying);
  const waiting = useHud((s) => s.fightPhase === FightPhase.Countdown);
  useHud((s) => s.bindingsVersion);
  if (waiting) return <>Wait for the ball to drop</>;
  if (!carrying) return <>Run into the ball to take it. Touch theirs to steal it, or stand in the way of a shot.</>;
  if (isTouch) return <>Hold Shoot to wind up, let go to shoot. A tap is a pass.</>;
  return (
    <>
      Hold <Key>Left mouse</Key> or <Key>{keyLabel(game.input.bindings.throw)}</Key> to wind up, release to shoot. A tap is a pass.
    </>
  );
}

function Prompt({ game }: { game: Game }) {
  const hockey = useHud((s) => s.hockey && (s.fightPhase === FightPhase.Countdown || s.fightPhase === FightPhase.Playing));
  const door = useHud(s => s.nearDoor);
  const hide = useHud((s) => s.nearSled || s.hiding !== "" || (s.nearSpot !== "" && s.snow === SnowState.None));
  const jailed = useHud((s) => s.roster.find((p) => p.self)?.jailed);
  const caught = useHud((s) => s.caughtSeconds);
  const chasedBy = useHud((s) => s.chasedBy);
  const pig = useHud((s) => s.pig);
  const knowsSnow = useHud((s) => s.knowsSnow);
  if (useHud(s => s.sledding)) return null;
  if (caught) return <>The driver tackled you. You&rsquo;re out for {caught} more {caught === 1 ? "second" : "seconds"}, then it&rsquo;s back home.</>;
  if (chasedBy) return <>The {chasedBy} driver is after you. Run, hide or get over a fence!</>;
  if (jailed) return <>You&rsquo;re in jail. If a teammate gets into the yard and touches you, everyone gets out.</>;
  if (hockey) return <HockeyPrompt game={game} />;
  if (pig) return <PigPrompt game={game} />;
  if (door) return <><HideKey game={game} /> Knock on door</>;
  if (hide) return <HidePrompt game={game} />;
  // How to pack and throw is only worth saying until they have done it.
  return knowsSnow ? null : <SnowPrompt game={game} />;
}

function SnowPrompt({ game }: { game: Game }) {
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
  const hunting = `One team hides while the other counts to ${HUNT.countTicks / 1800} minutes in the back yard of ${game.world.hunt?.home ?? ""}`;
  const rinks = game.world.hockey ?? [];
  return (
    <div className="fight-buttons">
      <button data-testid="start-fight" disabled={!enough} title={enough ? `Everyone for themselves, ${rules}` : lonely} onClick={() => game.startFight(false)}>
        Free-for-all
      </button>
      <button data-testid="start-teams" disabled={!enough} title={enough ? `Two teams, ${rules}` : lonely} onClick={() => game.startFight(true)}>
        Red vs Blue
      </button>
      {game.world.hunt && (
        <button className="switch" data-testid="start-hunt" disabled={!enough} title={enough ? hunting : lonely} onClick={() => game.startHunt()}>
          Man hunt
        </button>
      )}
      {rinks.map((rink, i) => (
        <button
          key={rink.label}
          className="switch"
          data-testid={i ? `start-hockey-${i}` : "start-hockey"}
          disabled={!enough}
          title={enough ? `Red vs Blue on ${rink.name}. No goalies. First to ${HOCKEY.goalsToWin}, or ${HOCKEY.roundTicks / 1800} minutes` : lonely}
          onClick={() => game.startHockey(i)}
        >
          Hockey: {rink.label}
        </button>
      ))}
      <button className="switch" data-testid="switch-team" onClick={() => game.switchTeam()}>
        Switch me to <b style={{ color: lighter(other.color) }}>{other.name}</b>
      </button>
    </div>
  );
}

/** How many names the scoreboard has room for while a fight is on. */
const LIVE_ROWS = 5;

/** Man hunt: the count, the hunt against the clock, the time each team set, and who won. */
function Hunt({ game }: { game: Game }) {
  const phase = useHud((s) => s.fightPhase);
  const seconds = useHud((s) => s.fightSeconds);
  const roster = useHud((s) => s.roster);
  const seekers = useHud((s) => s.seekers);
  const ticks = useHud((s) => s.huntTicks);
  const points = useHud((s) => s.huntPoints);
  const me = roster.find((p) => p.self);
  if (!me) return null;
  const seeking = me.team === seekers;
  const ground = game.world.hunt;
  const times = (
    <div className="team-scores" data-testid="hunt-times">
      {TEAMS.map((t, i) => (
        <div key={t.name} style={{ background: t.color }}>
          {t.name} <strong>{points[i]}</strong>
          <small>{ticks[i]! < HUNT.roundTicks ? `caught all in ${mmss(Math.floor(ticks[i]! / TICK_RATE))}` : "didn't catch all"}</small>
        </div>
      ))}
    </div>
  );
  const team = (
    <div className="your-team" style={{ background: TEAMS[me.team]!.color }} data-testid="your-team">
      {TEAMS[me.team]!.name} team: {seeking ? "you're seeking" : "you're hiding"}
    </div>
  );
  if (phase === FightPhase.Countdown && seeking) {
    return (
      <div className="counting" data-testid="counting">
        <div className="count-title">Eyes shut. No peeking.</div>
        <div className="count-left">{mmss(seconds)}</div>
        {team}
        <p>
          The {TEAMS[1 - seekers]!.name} team is hiding. Tag them all before {HUNT.roundTicks / TICK_RATE / 60} minutes are up: they score{" "}
          {HUNT.pointsPerFree} for each one still free. This yard is the jail, so guard it: if one of them gets in and touches a prisoner,
          everyone gets out.
        </p>
      </div>
    );
  }
  if (phase === FightPhase.Countdown || phase === FightPhase.Playing) {
    const hiders = roster.filter((p) => p.team !== seekers);
    const counting = phase === FightPhase.Countdown;
    const free = hiders.filter((p) => !p.jailed).length;
    // In the second round, what the seekers scored when it was their turn to hide.
    const toBeat = ticks[1 - seekers]! > 0 ? points[seekers]! : 0;
    return (
      <div className={`fight fight-live${counting && seconds <= 10 ? " last" : ""}`} data-testid="fight">
        <div className="hunt-role">{counting ? "Go hide!" : seeking ? "Find them" : "Stay free"}</div>
        <div className="clock">{mmss(counting ? seconds : Math.max(0, HUNT.roundTicks / 30 - seconds))}</div>
        <div className="hunt-count" data-testid="hunt-count">
          {hiders.length - free} of {hiders.length} in jail
        </div>
        {!counting && (
          <div className="hunt-worth" data-testid="hunt-worth">
            {free} free = {free * HUNT.pointsPerFree} points
          </div>
        )}
        {toBeat > 0 && <div className="hunt-count">{toBeat} to beat</div>}
        <ol className="scores">
          {hiders.slice(0, LIVE_ROWS).map((p) => (
            <li key={p.id} className={p.self ? "me" : ""}>
              <span className="dot" style={{ background: TEAMS[p.team]!.color }} />
              <span className="who">{p.name}</span>
              {p.jailed && <span className="in-jail">jail</span>}
            </li>
          ))}
        </ol>
        {counting && ground && <p className="hunt-bounds">Stay inside {ground.areaName}</p>}
      </div>
    );
  }
  if (phase === FightPhase.Flip) {
    const name = TEAMS[seekers]!.name;
    const all = ticks[seekers]! < HUNT.roundTicks;
    return (
      <div className="fight fight-big" data-testid="fight">
        {all ? `${name} caught everyone in ${mmss(Math.floor(ticks[seekers]! / TICK_RATE))}` : `Time's up! ${TEAMS[1 - seekers]!.name} scores ${points[1 - seekers]}`}
        <div className="hunt-next">
          Swapping sides in {seconds}. {seeking ? "Your turn to hide!" : "Your turn to seek!"}
        </div>
      </div>
    );
  }
  const winner = huntWinner(points, ticks);
  return (
    <div className="fight fight-over panel" data-testid="fight">
      <h2>{winner < 0 ? "It's a tie" : `${TEAMS[winner]!.name} team wins!`}</h2>
      {times}
      <p className="hint">{HUNT.pointsPerFree} points for each player still free when time ran out. A tie goes to the faster catch. Play again:</p>
      <FightButtons game={game} />
    </div>
  );
}

/** Street hockey: the face-off, the clock and the goals, then who won. */
function Hockey({ game }: { game: Game }) {
  const phase = useHud((s) => s.fightPhase);
  const seconds = useHud((s) => s.fightSeconds);
  const roster = useHud((s) => s.roster);
  const goals = useHud((s) => s.teamScores);
  const me = roster.find((p) => p.self);
  const totals = (
    <div className="team-scores" data-testid="team-scores">
      {TEAMS.map((t, i) => (
        <div key={t.name} style={{ background: t.color }}>
          {t.name} <strong>{goals[i]}</strong>
        </div>
      ))}
    </div>
  );
  if (phase === FightPhase.Countdown) {
    return (
      <div className="fight fight-big" data-testid="fight">
        Face-off in <strong>{seconds}</strong>
        {totals}
        {me && (
          <div className="your-team" style={{ background: TEAMS[me.team]!.color }} data-testid="your-team">
            You&rsquo;re on the {TEAMS[me.team]!.name} team. Your net is behind you.
          </div>
        )}
      </div>
    );
  }
  if (phase === FightPhase.Playing) {
    return (
      <div className={`fight fight-live${seconds <= 10 ? " last" : ""}`} data-testid="fight">
        <div className="clock">{mmss(seconds)}</div>
        {totals}
        <div className="hunt-count">First to {HOCKEY.goalsToWin}</div>
      </div>
    );
  }
  const [red, blue] = goals;
  const scorers = roster.filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.slot - b.slot);
  return (
    <div className="fight fight-over panel" data-testid="fight">
      <h2>{red === blue ? "It's a tie" : `${TEAMS[red > blue ? 0 : 1].name} team wins!`}</h2>
      {totals}
      <ol className="scores" data-testid="scores">
        {scorers.map((p) => (
          <li key={p.id} className={p.self ? "me" : ""}>
            <span className="dot" style={{ background: TEAMS[p.team]!.color }} />
            <span className="who">{p.name}</span>
            <strong>{p.score}</strong>
          </li>
        ))}
      </ol>
      <p className="hint">Play again:</p>
      <FightButtons game={game} />
    </div>
  );
}

/** The snowball fight: the countdown, then the clock and scores, then who won. */
function Fight({ game }: { game: Game }) {
  const phase = useHud((s) => s.fightPhase);
  const seconds = useHud((s) => s.fightSeconds);
  const roster = useHud((s) => s.roster);
  const teams = useHud((s) => s.fightTeams);
  const teamScores = useHud((s) => s.teamScores);
  const hunt = useHud((s) => s.hunt);
  const hockey = useHud((s) => s.hockey);
  if (phase === FightPhase.Idle) return null;
  if (hockey) return <Hockey game={game} />;
  if (hunt) return <Hunt game={game} />;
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
            <div className="count">Start a game:</div>
            <FightButtons game={game} />
          </>
        )}
</>
)}
        <div className="row">
          {!isTouch && <button onClick={() => set({ showHelp: !showHelp })}>Controls ({keyLabel(game.input.bindings.help)})</button>}
          <a href="/audio/credits.txt" style={{ color: "inherit" }} target="_blank" rel="noreferrer">Sound credits</a>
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

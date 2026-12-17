import type { Room } from "@colyseus/sdk";
import {
  wrapAngle,
  Anim,
  DT,
  FightPhase,
  Msg,
  Predictor,
  SNOW,
  TEAMS,
  SnowState,
  TICK_RATE,
  INTERP_DELAY_MS,
  canPackAt,
  trafficPlan,
  type ActionRejected,
  type ImpactEvent,
  type StartFightMessage,
  type ThrowMessage,
  type WorldManifest,
} from "@lansdale/shared";
/** How fast (rad/s at most) the camera drifts behind a player running sideways. */
const CAMERA_FOLLOW = 1.5;

import { DEFAULT_WORLD_ID, getWorld } from "@lansdale/world";
import { sfx } from "./audio";
import { InputController } from "./input";
import { SnapshotBuffer, type Pose } from "./interp";
import { useHud, type RosterEntry } from "./store";

/** Client-side views of the replicated state (see apps/server/src/rooms/schema.ts). */
export interface PlayerView {
  name: string;
  character: string;
  slot: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  grounded: boolean;
  anim: number;
  snow: number;
  seq: number;
  connected: boolean;
  /** Side in a team fight: an index into TEAMS. */
  team?: number;
  /** Hits landed in the current snowball fight, or the last one. */
  score?: number;
  dazedUntil?: number;
}
export interface SnowballView {
  owner: string;
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
  spawnTick: number;
}
export interface PlowView {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  mode: number;
  /** Meters driven since the room opened. */
  odo: number;
}
export interface StateView {
  tick: number;
  worldId: string;
  players: Map<string, PlayerView>;
  car: { x: number; z: number; yaw: number; speed: number; mode: number };
  plows: Iterable<PlowView>;
  /** The rest of the traffic, in the order of the shared traffic plan. */
  traffic?: Iterable<{ x: number; z: number; yaw: number; speed: number; mode: number }>;
  snowballs: Map<string, SnowballView>;
  /** Where snowballs have struck walls, oldest first. */
  wallHits?: Iterable<WallHitView>;
  /** The snowball fight: one of FightPhase, and the tick the current phase ends. */
  phase?: number;
  phaseEndTick?: number;
  /** Whether it is Red against Blue, and each side's hits. */
  teams?: boolean;
  redScore?: number;
  blueScore?: number;
}

export interface WallHitView {
  x: number;
  y: number;
  z: number;
  tick: number;
}

export interface Remote {
  view: PlayerView;
  buffer: SnapshotBuffer;
}

/**
 * Everything about a running session that is not rendering: the network room,
 * local prediction, remote interpolation buffers and effects waiting to be
 * shown. The 3D scene reads from this every frame; React state is only used
 * for the HUD.
 */
export class Game {
  world: WorldManifest = getWorld(DEFAULT_WORLD_ID);
  readonly input = new InputController();
  readonly remotes = new Map<string, Remote>();
  readonly carBuffer = new SnapshotBuffer();
  carMode = 0;
  /** Snow plows, in the order the server lists them. */
  readonly plows: { buffer: SnapshotBuffer; odo: number; speed: number; mode: number }[] = [];
  /** Pickups, Jeeps and snowmobiles, in the order of trafficPlan(world). */
  readonly traffic: { buffer: SnapshotBuffer; speed: number; mode: number }[] = [];
  snowballs: Map<string, SnowballView> = new Map();
  predictor: Predictor | null = null;
  self: PlayerView | null = null;
  /** Rendered position of the local player (predicted and smoothed). */
  readonly selfPos = { x: 0, y: 0, z: 0 };
  selfAnim: number = Anim.Idle;
  /** Direction the local player faces (sent to the server), and the eased value that is drawn. */
  facing = 0;
  facingShown = 0;
  aiming = false;
  /** How far the throw is wound up while aiming, 0 to 1; and when the wind-up began. */
  throwPower = 0;
  private aimSince = 0;
  /** When each player last started a throw, for the arm animation (performance.now ms). */
  readonly throwAt = new Map<string, number>();
  /** When each player was last hit by a snowball, for the flinch animation. */
  readonly hitAt = new Map<string, number>();
  /** Set once the local player's character model has loaded; or could not, and a stand-in is drawn. */
  modelReady = false;
  modelFailed = false;
  /** Diagnostics, also read by the end-to-end tests. */
  impactCount = 0;
  lastImpact: ImpactEvent | null = null;
  /** Resolves when the first state has arrived and the world is known. */
  readonly ready: Promise<void>;
  onClosed: ((message: string) => void) | null = null;

  /** Wall hits the room remembers, and a number that changes whenever the list does. */
  wallHits: WallHitView[] = [];
  wallHitsVersion = 0;
  private wallHitsKey = "";
  private pendingShatters: { x: number; y: number; z: number }[] = [];
  private pendingImpacts: ImpactEvent[] = [];
  private seenEvents: number[] = [];
  private knownSnowballs = new Set<string>();
  private acc = 0;
  private tickOffset = Number.NaN;
  private connected = true;
  private disposed = false;
  private rosterKey = "";
  private fightKey = "";
  private countedDown = -1;
  private phase: number = FightPhase.Idle;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly room: Room<any, StateView>) {
    let markReady!: () => void;
    this.ready = new Promise((r) => (markReady = r));

    room.onStateChange((state) => {
      this.onState(state);
      markReady();
    });
    room.onMessage(Msg.SnowballImpact, (ev: ImpactEvent) => this.onImpact(ev));
    room.onMessage(Msg.ActionRejected, (r: ActionRejected) => {
      if (r.action === "startFight" || r.action === "switchTeam") this.toast(`${r.reason[0]!.toUpperCase()}${r.reason.slice(1)}.`);
      if (r.action === "collectSnow") this.toast(r.reason === "no snow here" ? "No snow here. Try a lawn or an unplowed street." : `Can't pack snow: ${r.reason}.`);
    });
    room.onDrop(() => {
      this.connected = false;
      useHud.getState().set({ status: "reconnecting" });
    });
    room.onReconnect(() => {
      this.connected = true;
      // Inputs sent just before the drop may never have arrived; do not replay them.
      if (this.predictor) this.predictor.pending.length = 0;
      useHud.getState().set({ status: "connected" });
    });
    room.onLeave((code) => {
      if (!this.disposed) this.onClosed?.(`Disconnected from the room (code ${code}).`);
    });

    this.input.onLockChange = (locked) => useHud.getState().set({ pointerLocked: locked });
    useHud.getState().set({ roomCode: room.roomId, status: "connected", toast: "", showHelp: false, roster: [], fightPhase: FightPhase.Idle, fightSeconds: 0, fightTeams: false, teamScores: [0, 0] });
  }

  get selfId(): string {
    return this.room.sessionId;
  }

  /** Estimated current server tick, as a fraction, for placing snowballs on their arcs. */
  serverTick(nowMs: number): number {
    return (nowMs * TICK_RATE) / 1000 + this.tickOffset;
  }

  /** Where to draw a remote player right now. Returns false until we have heard about them. */
  remotePose(id: string, nowMs: number, out: Pose): boolean {
    const r = this.remotes.get(id);
    return r ? r.buffer.sample(nowMs - INTERP_DELAY_MS, out) : false;
  }

  /** Impacts that arrived since the last call; the scene turns them into snow bursts. */
  takeImpacts(): ImpactEvent[] {
    const out = this.pendingImpacts;
    this.pendingImpacts = [];
    return out;
  }

  /** A window just broke here: glass flies and everyone in earshot hears it. */
  shatter(x: number, y: number, z: number): void {
    this.pendingShatters.push({ x, y, z });
    sfx.shatter(this.distanceTo(x, z));
  }

  /** Windows broken since the last call; the scene turns them into flying glass. */
  takeShatters(): { x: number; y: number; z: number }[] {
    const out = this.pendingShatters;
    this.pendingShatters = [];
    return out;
  }

  toast(text: string): void {
    useHud.getState().set({ toast: text });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => useHud.getState().set({ toast: "" }), 2600);
  }

  /** Ask the room to start a snowball fight. The server decides. */
  startFight(teams: boolean): void {
    if (this.connected) this.room.send(Msg.StartFight, { teams } satisfies StartFightMessage);
  }

  /** Ask to change sides. Only between fights. */
  switchTeam(): void {
    if (this.connected) this.room.send(Msg.SwitchTeam);
  }

  /** Advance the local simulation. Called once per rendered frame. */
  frame(dt: number): void {
    const input = this.input;
    const p = this.predictor;
    const self = this.self;
    if (!p || !self) return;

    if (this.connected) {
      // Fixed-step prediction at the server's tick rate, independent of frame rate.
      this.acc = Math.min(this.acc + dt, DT * 5);
      while (this.acc >= DT) {
        this.acc -= DT;
        const axes = input.axes();
        const moving = axes.mx !== 0 || axes.mz !== 0;
        const squaringUp = input.aiming && self.snow === SnowState.Holding;
        let { mx, mz } = axes;
        if (squaringUp) {
          // Aiming: face where the camera looks and sidestep around it.
          this.facing = input.yaw;
        } else if (moving) {
          // Otherwise run in the pressed direction (relative to the camera) and face that way.
          this.facing = input.yaw + Math.atan2(-mx, mz);
          mx = 0;
          mz = 1;
        }
        this.room.send(Msg.Input, p.step({ mx, mz, jump: axes.jump, sprint: axes.sprint, yaw: this.facing }));
        if (p.state.climbing) this.selfAnim = Anim.Climb;
        else if (!p.state.grounded) this.selfAnim = Anim.Air;
        else if (moving) this.selfAnim = axes.sprint ? Anim.Run : Anim.Walk;
        else this.selfAnim = Anim.Idle;
        // Keyboard-only play: the camera drifts round behind a player running sideways,
        // so holding left or right steers. Running at the camera leaves it alone.
        if (moving && !squaringUp && !input.steeringCamera) {
          input.yaw += Math.sin(this.facing - input.yaw) * CAMERA_FOLLOW * DT;
        }
      }
    }
    this.facingShown += wrapAngle(this.facing - this.facingShown) * (1 - Math.exp(-dt * 12));
    p.decayError(dt);
    p.renderPosition(this.acc / DT, this.selfPos);

    const hud = useHud.getState();
    const onSnow = p.state.grounded && p.state.y < 0.01 && canPackAt(this.world, this.plows, p.state.x, p.state.z);
    if (hud.onSnow !== onSnow || hud.snow !== self.snow) hud.set({ onSnow, snow: self.snow });

    if (input.consume("help")) hud.set({ showHelp: !hud.showHelp });
    if (input.consume("collect") && self.snow === SnowState.None && this.connected) {
      // The server decides; this local check just avoids a pointless round trip.
      if (onSnow) this.room.send(Msg.CollectSnow);
      else this.toast("No snow here. Try a lawn.");
    }
    const released = input.consumeThrow();
    const holding = self.snow === SnowState.Holding;
    if (released && holding && this.connected) {
      this.facing = input.yaw;
      // The button is already up, so the wind-up is whatever it reached while it was down. A tap that
      // came and went between two frames never started one: that is the weakest throw.
      this.room.send(Msg.ThrowSnowball, { yaw: input.yaw, pitch: input.throwPitch(), power: this.aiming ? this.throwPower : 0 } satisfies ThrowMessage);
      this.throwAt.set(this.selfId, performance.now());
    }
    const aiming = holding && input.aiming;
    const now = performance.now();
    if (aiming && !this.aiming) this.aimSince = now;
    this.aiming = aiming;
    this.throwPower = aiming ? Math.min(1, (now - this.aimSince) / (SNOW.chargeSeconds * 1000)) : 0;
  }

  dispose(): void {
    this.disposed = true;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.input.detach();
    this.room.removeAllListeners();
    void this.room.leave().catch(() => {});
  }

  private distanceTo(x: number, z: number): number {
    return Math.hypot(x - this.selfPos.x, z - this.selfPos.z);
  }

  private nameOf(id: string): string {
    return id === this.selfId ? "You" : (this.remotes.get(id)?.view.name ?? "Someone");
  }

  private teamOf(id: string): number | undefined {
    return id === this.selfId ? this.self?.team : this.remotes.get(id)?.view.team;
  }

  private onState(state: StateView): void {
    const now = performance.now();
    if (state.worldId && state.worldId !== this.world.id) this.world = getWorld(state.worldId);

    // Track the server clock, smoothing out jitter in when patches arrive.
    const offset = state.tick - (now * TICK_RATE) / 1000;
    if (Number.isNaN(this.tickOffset) || Math.abs(offset - this.tickOffset) > 6) this.tickOffset = offset;
    else this.tickOffset += (offset - this.tickOffset) * 0.05;

    const roster: RosterEntry[] = [];
    for (const [id, view] of state.players) {
      const self = id === this.selfId;
      roster.push({ id, name: view.name, character: view.character, slot: view.slot, connected: view.connected, self, team: view.team ?? 0, score: view.score ?? 0 });
      if (self) {
        if (this.self && this.self.snow !== view.snow && view.snow === SnowState.Collecting) sfx.pack();
        if (!this.predictor) {
          this.predictor = new Predictor(this.world, view);
          this.input.yaw = view.yaw;
          this.facing = this.facingShown = view.yaw;
          this.selfPos.x = view.x;
          this.selfPos.y = view.y;
          this.selfPos.z = view.z;
        } else {
          this.predictor.reconcile(view, view.seq);
        }
        this.self = view;
      } else {
        let remote = this.remotes.get(id);
        if (!remote) {
          remote = { view, buffer: new SnapshotBuffer() };
          this.remotes.set(id, remote);
        }
        remote.view = view;
        remote.buffer.push(now, view.x, view.y, view.z, view.yaw);
      }
    }
    for (const id of this.remotes.keys()) {
      if (!state.players.has(id)) {
        this.remotes.delete(id);
        this.throwAt.delete(id);
        this.hitAt.delete(id);
      }
    }
    roster.sort((a, b) => a.slot - b.slot);
    const key = roster.map((r) => `${r.id}:${r.name}:${r.character}:${r.slot}:${r.connected}:${r.team}:${r.score}`).join("|");
    if (key !== this.rosterKey) {
      this.rosterKey = key;
      useHud.getState().set({ roster });
    }

    const phase = state.phase ?? FightPhase.Idle;
    const seconds = phase === FightPhase.Idle ? 0 : Math.max(0, Math.ceil(((state.phaseEndTick ?? 0) - state.tick) / TICK_RATE));
    const teams = state.teams ?? false;
    const teamScores = [state.redScore ?? 0, state.blueScore ?? 0] as const;
    const fightKey = `${phase}:${seconds}:${teams}:${teamScores}`;
    if (fightKey !== this.fightKey) {
      this.fightKey = fightKey;
      useHud.getState().set({ fightPhase: phase, fightSeconds: seconds, fightTeams: teams, teamScores });
      if (phase === FightPhase.Countdown && seconds !== this.countedDown) sfx.pack();
      this.countedDown = phase === FightPhase.Countdown ? seconds : -1;
    }
    if (phase !== this.phase) {
      if (phase === FightPhase.Playing) this.toast(teams ? `Go, ${TEAMS[this.self?.team ?? 0]!.name} team!` : "Snowball fight! Go!");
      this.phase = phase;
    }

    this.carBuffer.push(now, state.car.x, 0, state.car.z, state.car.yaw);
    this.carMode = state.car.mode;
    let n = 0;
    for (const p of state.plows ?? []) {
      const plow = (this.plows[n++] ??= { buffer: new SnapshotBuffer(), odo: 0, speed: 0, mode: 0 });
      plow.buffer.push(now, p.x, 0, p.z, p.yaw);
      plow.odo = p.odo;
      plow.speed = p.speed;
      plow.mode = p.mode;
    }
    this.plows.length = n;
    n = 0;
    for (const v of state.traffic ?? []) {
      const other = (this.traffic[n++] ??= { buffer: new SnapshotBuffer(), speed: 0, mode: 0 });
      other.buffer.push(now, v.x, 0, v.z, v.yaw);
      other.speed = v.speed;
      other.mode = v.mode;
    }
    this.traffic.length = n;

    if (state.wallHits) {
      let n = 0;
      let last: WallHitView | undefined;
      for (const h of state.wallHits) {
        n++;
        last = h;
      }
      const key = `${n}:${last?.tick}:${last?.x}:${last?.z}`;
      if (key !== this.wallHitsKey) {
        this.wallHitsKey = key;
        this.wallHits = Array.from(state.wallHits, (h) => ({ x: h.x, y: h.y, z: h.z, tick: h.tick }));
        this.wallHitsVersion++;
      }
    }

    this.snowballs = state.snowballs;
    for (const [id, sb] of state.snowballs) {
      if (this.knownSnowballs.has(id)) continue;
      this.knownSnowballs.add(id);
      sfx.whoosh(this.distanceTo(sb.ox, sb.oz));
      if (sb.owner !== this.selfId) this.throwAt.set(sb.owner, now);
    }
    for (const id of this.knownSnowballs) {
      if (!state.snowballs.has(id)) this.knownSnowballs.delete(id);
    }
  }

  private onImpact(ev: ImpactEvent): void {
    // Event ids are unique per room; anything seen before is a duplicate.
    if (this.seenEvents.includes(ev.eventId)) return;
    this.seenEvents.push(ev.eventId);
    if (this.seenEvents.length > 64) this.seenEvents.shift();

    this.pendingImpacts.push(ev);
    this.impactCount++;
    this.lastImpact = ev;
    const d = this.distanceTo(ev.x, ev.z);
    sfx.impact(d);
    if (ev.kind === "car") sfx.honk(d);
    if (ev.kind === "player") {
      this.hitAt.set(ev.target, performance.now());
      // In a fight a hit only scores if the target was not still shaking off the last one.
      const fighting = this.phase === FightPhase.Playing;
      const friendly = useHud.getState().fightTeams && this.teamOf(ev.by) === this.teamOf(ev.target);
      const points = ev.score === undefined ? (fighting ? (friendly ? " Same team: no point." : " No point: too soon.") : "") : ` ${ev.score} ${ev.score === 1 ? "point" : "points"}.`;
      if (ev.target === this.selfId) this.toast(`${this.nameOf(ev.by)} got you!`);
      else if (ev.by === this.selfId) this.toast(`You got ${this.nameOf(ev.target)}!${points}`);
    } else if (ev.kind === "car" && ev.by === this.selfId) {
      const n = Number(ev.target.slice(ev.target.indexOf("-") + 1)) - 1;
      const kind = ev.target.startsWith("traffic-") ? trafficPlan(this.world)[n]?.kind : undefined;
      const what = kind === "jeep" ? "Jeep" : (kind ?? (ev.target.startsWith("plow") ? "plow" : "car"));
      this.toast(`Direct hit on the ${what}!`);
    }
  }
}

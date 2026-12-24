import { SoloRoom } from "../net/solo";
import { visitors, shovelers } from "./visitors";
import type { Room } from "@colyseus/sdk";
import {
  CHARACTER_SIZE, PLAYER, wrapAngle,
  Anim,
  DT,
  DriverMode,
  driverOut,
  FightPhase,
  Msg,
  Predictor,
  SNOW,
  TEAMS,
  SnowState,
  TICK_RATE,
  INTERP_DELAY_MS,
  canPackAt,
  carriedAt,
  hideSpotNear,
  hideSpots,
  hockeyOn,
  huntOn,
  PIG,
  PigMode,
  pigInReach,
  pigPace,
  type PigNews,
  playArea,
  playPace,
  rinkOf,
  trafficPlan,
  type ActionRejected,
  type DriverNews,
  type HockeyNews,
  type HuntNews,
  type ImpactEvent,
  type ShootMessage,
  type StartHockeyMessage,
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
import { setHuntNight } from "./sun";
import { learn, useHud, type RosterEntry } from "./store";

/** Client-side views of the replicated state (see apps/server/src/rooms/schema.ts). */
export interface PlayerView {
  ducking?: boolean;
  aiming?: boolean;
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
  /** The hiding place they are in, plus one; and whether they are in jail. */
  hide?: number;
  jailed?: boolean;
  /** A driver has hold of them until this tick, or 0. */
  caughtUntil?: number;
}
export interface DriverView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** One of DriverMode. */
  mode: number;
  target: string;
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
  dryUntil?: number;
  coveredUntil?: number;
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
  /** The car's driver, then one for each of the traffic. */
  drivers?: Iterable<DriverView>;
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
  /** Man hunt: see HudState. */
  hunt?: boolean;
  seekers?: number;
  redTicks?: number;
  blueTicks?: number;
  redPoints?: number;
  bluePoints?: number;
  /** Street hockey, and its ball: on `carrier`'s stick, or loose at x, z. */
  hockey?: boolean;
  rink?: number;
  ball?: { x: number; z: number; carrier: string };
  /** The ceramic pig: see PigState. */
  pig?: { x: number; y: number; z: number; mode: number; holders: string; holeX: number; holeZ: number };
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
  readonly plows: { buffer: SnapshotBuffer; dryUntil?: number; coveredUntil?: number; odo: number; speed: number; mode: number }[] = [];
  /** Pickups, Jeeps and snowmobiles, in the order of trafficPlan(world). */
  readonly traffic: { buffer: SnapshotBuffer; speed: number; mode: number }[] = [];
  /** The drivers, in the server's order: the car's, then the traffic's. */
  readonly drivers: { buffer: SnapshotBuffer; mode: number; target: string }[] = [];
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
  readonly doors = new Map<string, {x:number; y:number; z:number; yaw:number; knock:()=>void; hit:(event:ImpactEvent)=>void}>();
  vrAim?: Required<ThrowMessage>;
  private aimSince = 0;
  /** When each player last started a throw, for the arm animation (performance.now ms). */
  readonly throwAt = new Map<string, number>();
  /** When each player was last hit by a snowball, for the flinch animation. */
  readonly jacketHits = new Map<string, {time:number; back:boolean}>();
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
  /** The man hunt, as of the latest state. */
  huntState = { hunt: false, hockey: false, rink: 0, phase: FightPhase.Idle as number, seekers: 0 };
  /** The hockey ball when it is loose, and who has it when it is not. */
  readonly ballBuffer = new SnapshotBuffer();
  ballCarrier = "";
  /** The ceramic pig: who has hold of it, and where it went through the ice. */
  readonly pig = { x: 0, y: 0, z: 0, mode: PigMode.Resting as number, holders: [] as string[], holeX: 0, holeZ: 0 };
  pigBuffer = new SnapshotBuffer();
  private huntKey = "";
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
      if (r.action !== "collectSnow" && r.action !== "throwSnowball") this.toast(`${r.reason[0]!.toUpperCase()}${r.reason.slice(1)}.`);
      if (r.action === "collectSnow") this.toast(r.reason === "no snow here" ? "No snow here. Try a lawn, a snow pile or an unplowed street." : `Can't pack snow: ${r.reason}.`);
    });
    room.onMessage(Msg.HuntNews, (n: HuntNews) => this.onNews(n));
    room.onMessage(Msg.HockeyNews, (n: HockeyNews) => this.onHockeyNews(n));
    room.onMessage(Msg.DriverNews, (n: DriverNews) => this.onDriverNews(n));
    room.onMessage(Msg.PigNews, (n: PigNews) => this.onPigNews(n));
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
    useHud.getState().set({ roomCode: room.roomId, status: "connected", toast: "", showHelp: false, roster: [], fightPhase: FightPhase.Idle, fightSeconds: 0, fightTeams: false, teamScores: [0, 0], hunt: false, hockey: false, carrying: false, hiding: "", nearSpot: "", nearDoor: false, caughtSeconds: 0, chasedBy: "", pig: "" });
    setHuntNight(false);
  }

  /** Whether the local player has the hockey ball on their stick. */
  get carrying(): boolean {
    return this.ballCarrier === this.selfId && hockeyOn(this.huntState);
  }

  /** Where to draw the hockey ball right now. Returns false when there is no game. */
  ballPos(nowMs: number, out: { x: number; z: number }): boolean {
    const ground = rinkOf(this.world, this.huntState);
    if (!ground || !this.huntState.hockey || this.huntState.phase === FightPhase.Idle) return false;
    const pose = this.scratch;
    if (this.ballCarrier === this.selfId) {
      carriedAt(ground, this.selfPos.x, this.selfPos.z, this.facingShown, out);
    } else if (this.ballCarrier && this.remotePose(this.ballCarrier, nowMs, pose)) {
      carriedAt(ground, pose.x, pose.z, pose.yaw, out);
    } else {
      if (!this.ballBuffer.sample(nowMs - INTERP_DELAY_MS, pose)) return false;
      out.x = pose.x;
      out.z = pose.z;
    }
    return true;
  }
  private readonly scratch: Pose = { x: 0, y: 0, z: 0, yaw: 0 };

  /** Where to draw the pig right now: between whoever is carrying it, or where the server last had it. */
  pigPos(nowMs: number, out: { x: number; y: number; z: number }): boolean {
    if (!this.world.pig) return false;
    const pose = this.scratch;
    if (this.pig.mode === PigMode.Held && this.pig.holders.length >= PIG.lift) {
      let x = 0;
      let y = Infinity;
      let z = 0;
      let n = 0;
      for (const id of this.pig.holders) {
        if (id === this.selfId) pose.x = this.selfPos.x, pose.y = this.selfPos.y, pose.z = this.selfPos.z;
        else if (!this.remotePose(id, nowMs, pose)) continue;
        x += pose.x;
        z += pose.z;
        y = Math.min(y, pose.y);
        n++;
      }
      if (n === this.pig.holders.length) {
        out.x = x / n;
        out.y = y + PIG.carryHeight;
        out.z = z / n;
        return true;
      }
    }
    if (!this.pigBuffer.sample(nowMs - INTERP_DELAY_MS, pose)) return false;
    out.x = pose.x;
    out.y = pose.y;
    out.z = pose.z;
    return true;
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

  toast(text: string, duration = 2600): void {
    useHud.getState().set({ toast: text });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => useHud.getState().set({ toast: "" }), duration);
  }

  /** Ask the room to start a snowball fight. The server decides. */
  startFight(teams: boolean): void {
    if (this.connected) this.room.send(Msg.StartFight, { teams } satisfies StartFightMessage);
  }

  /** Ask the room to start a man hunt. */
  startHunt(): void {
    if (this.connected) this.room.send(Msg.StartHunt);
  }

  /** Ask the room to start a game of street hockey. */
  startHockey(rink: number): void {
    if (this.connected) this.room.send(Msg.StartHockey, { rink } satisfies StartHockeyMessage);
  }

  /** Ask to change sides. Only between fights. */
  switchTeam(): void {
    if (this.connected) this.room.send(Msg.SwitchTeam);
  }

  /** Advance the local simulation. Called once per rendered frame. */
  get activeRun() { return this.room instanceof SoloRoom && this.sledding ? this.room.sledRun : undefined; }
  get sledding() { return this.room instanceof SoloRoom && this.room.sledTime !== null; }

  frame(dt: number, shot?: ThrowMessage, vrAiming?: boolean, pigAction?: "grab" | "heave"): void {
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
        const moving = !p.frozen && !this.sledding && (axes.mx !== 0 || axes.mz !== 0);
        const squaringUp = input.aiming && (self.snow === SnowState.Holding || this.carrying);
        let { mx, mz } = axes;
        if (this.sledding) { mx = mz = 0; const run=this.activeRun!; this.facing = Math.atan2(-run.dx,-run.dz); }
        else if (squaringUp) {
          // Aiming: face where the camera looks and sidestep around it.
          this.facing = input.yaw;
        } else if (moving) {
          // Otherwise run in the pressed direction (relative to the camera) and face that way.
          this.facing = input.yaw + Math.atan2(-mx, mz);
          mx = 0;
          mz = 1;
        }
        this.room.send(Msg.Input, p.step({ mx, mz, jump: !this.sledding && axes.jump, sprint: axes.sprint, yaw: this.facing }));
        if (p.frozen) this.selfAnim = Anim.Idle;
        else if (p.state.climbing) this.selfAnim = Anim.Climb;
        else if (!p.state.grounded) this.selfAnim = Anim.Air;
        else if (moving) this.selfAnim = axes.sprint ? Anim.Run : Anim.Walk;
        else this.selfAnim = Anim.Idle;
        // Keyboard-only play: the camera drifts round behind a player running sideways,
        // so holding left or right steers. Running at the camera leaves it alone.
        if (vrAiming === undefined && moving && !squaringUp && !input.steeringCamera) {
          input.yaw += Math.sin(this.facing - input.yaw) * CAMERA_FOLLOW * DT;
        }
      }
    }
    this.facingShown += wrapAngle(this.facing - this.facingShown) * (1 - Math.exp(-dt * 12));
    p.decayError(dt);
    p.renderPosition(this.acc / DT, this.selfPos);

    const hud = useHud.getState();
    const onSnow = p.state.grounded && canPackAt(this.world, this.plows, p.state.x, p.state.z, p.state.y, this.serverTick(performance.now()));
    if (hud.onSnow !== onSnow || hud.snow !== self.snow) hud.set({ onSnow, snow: self.snow });

    const spots = hideSpots(this.world);
    const hiding = self.hide ? (spots[self.hide - 1]?.kind ?? "") : "";
    const near = hiding || self.jailed || !p.state.grounded ? 0 : hideSpotNear(this.world, p.state.x, p.state.y, p.state.z);
    const nearSled = this.room instanceof SoloRoom && this.room.canSled;
    if (hud.nearSled !== nearSled || hud.sledding !== this.sledding) hud.set({nearSled, sledding: this.sledding});
    const nearSpot = near ? spots[near - 1]!.kind : "";
    if (hud.hiding !== hiding || hud.nearSpot !== nearSpot) hud.set({ hiding, nearSpot });
    // Jumping also gets you out: it is what a kid in a hurry will press.
    // The pig: a hand on it, waiting for help, or carrying it.
    const holdingPig = this.pig.holders.includes(this.selfId);
    const pig = !this.world.pig || hiding ? "" : holdingPig ? (this.pig.mode === PigMode.Held ? "carry" : "wait") : pigInReach(this.pig, p.state.x, p.state.y, p.state.z) && this.pig.holders.length < PIG.hands ? "near" : "";
    if (hud.pig !== pig) hud.set({ pig });
    let door;
    let closest = 2.1;
    if (!pig && !nearSled && !hiding && !near && !self.caughtUntil && !self.jailed) {
      for (const entry of this.doors.values()) {
        const dx = p.state.x-entry.x, dz = p.state.z-entry.z;
        const distance = dx*dx + dz*dz;
        if (distance < closest*closest && Math.abs(p.state.y-entry.y)<0.85 &&
            dx*Math.sin(entry.yaw)+dz*Math.cos(entry.yaw)>-0.1) {
          door = entry;
          closest = Math.sqrt(distance);
        }
      }
    }
    if (hud.nearDoor !== !!door) hud.set({nearDoor:!!door});
    if (input.consume("hide") || (input.consume("jump") && hiding) || (pigAction === "grab" && (pig || nearSled || door))) {
      if (door) door.knock();
      else if (this.connected && (hiding || near || pig || nearSled)) this.room.send(Msg.Use);
    }

    if (input.consume("help")) hud.set({ showHelp: !hud.showHelp });
    if (input.consume("collect") && !hiding && !holdingPig && self.snow === SnowState.None && this.connected) {
      // The server decides; this local check just avoids a pointless round trip.
      if (onSnow) this.room.send(Msg.CollectSnow);
      else this.toast("No snow here. Try a lawn or a snow pile.");
    }
    const released = input.consumeThrow();
    if ((released || pigAction === "heave") && pig === "carry" && this.connected) {
      this.room.send(Msg.Heave, { yaw: input.yaw });
      this.throwAt.set(this.selfId, performance.now());
      sfx.whoosh(0);
    }
    const carrying = this.carrying;
    if (hud.carrying !== carrying) hud.set({ carrying });
    if (released && carrying && this.connected && this.huntState.phase === FightPhase.Playing) {
      this.facing = input.yaw;
      this.room.send(Msg.Shoot, { yaw: input.yaw, power: this.aiming ? this.throwPower : 0 } satisfies ShootMessage);
      this.throwAt.set(this.selfId, performance.now());
      sfx.whoosh(0);
    }
    const holding = self.snow === SnowState.Holding || carrying;
    if ((shot || released) && self.snow === SnowState.Holding && this.connected) {
      this.facing = shot?.yaw ?? input.yaw;
      // The button is already up, so the wind-up is whatever it reached while it was down. A tap that
      // came and went between two frames never started one: that is the weakest throw.
      this.room.send(Msg.ThrowSnowball, shot ?? { yaw: input.yaw, pitch: input.throwPitch(), power: this.aiming ? this.throwPower : 0 } satisfies ThrowMessage);
      this.throwAt.set(this.selfId, performance.now());
      // Packed one and thrown it: they know how now.
      if (!hud.knowsSnow) {
        hud.set({ knowsSnow: true });
        learn("snow");
      }
    }
    const aiming = holding && (vrAiming ?? input.aiming);
    const now = performance.now();
    if (aiming && !this.aiming) this.aimSince = now;
    this.aiming = aiming;
    this.throwPower = aiming ? Math.min(1, (now - this.aimSince) / (SNOW.chargeSeconds * 1000)) : 0;
  }

  dispose(): void {
    this.disposed = true;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    setHuntNight(false);
    this.input.detach();
    this.room.removeAllListeners();
    void this.room.leave().catch(() => {});
  }

  private distanceTo(x: number, z: number): number {
    return Math.hypot(x - this.selfPos.x, z - this.selfPos.z);
  }

  private nameOf(id: string): string {
    const guest = (this.room instanceof SoloRoom ? this.room.activity.guests : visitors).find(v => v.id === id);
    if (guest) return guest.name;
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

    this.huntState = { hunt: state.hunt ?? false, hockey: state.hockey ?? false, rink: state.rink ?? 0, phase: state.phase ?? FightPhase.Idle, seekers: state.seekers ?? 0 };
    if (state.ball) {
      if (state.ball.carrier !== this.ballCarrier && state.ball.carrier && this.huntState.phase === FightPhase.Playing) sfx.pack();
      this.ballCarrier = state.ball.carrier;
      this.ballBuffer.push(now, state.ball.x, 0, state.ball.z, 0);
    }
    if (state.pig) {
      const g = this.pig;
      // Back from the bottom of the pool, or just thrown: nothing to blend from.
      if ((g.mode === PigMode.Sunk) !== (state.pig.mode === PigMode.Sunk)) this.pigBuffer = new SnapshotBuffer();
      Object.assign(g, { x: state.pig.x, y: state.pig.y, z: state.pig.z, mode: state.pig.mode, holeX: state.pig.holeX, holeZ: state.pig.holeZ });
      g.holders = state.pig.holders ? state.pig.holders.split(",") : [];
      this.pigBuffer.push(now, g.x, g.y, g.z, 0);
    }
    const roster: RosterEntry[] = [];
    // Replay pending inputs against this snapshot’s plowed lanes.
    let n = 0;
    for (const p of state.plows ?? []) {
      const plow = (this.plows[n++] ??= { buffer: new SnapshotBuffer(), odo: 0, speed: 0, mode: 0 });
      plow.buffer.push(now, p.x, 0, p.z, p.yaw);
      plow.odo = p.odo;
      plow.dryUntil = p.dryUntil;
      plow.coveredUntil = p.coveredUntil;
      plow.speed = p.speed;
      plow.mode = p.mode;
    }
    this.plows.length = n;

    for (const [id, view] of state.players) {
      const self = id === this.selfId;
      roster.push({ id, name: view.name, character: view.character, slot: view.slot, connected: view.connected, self, team: view.team ?? 0, score: view.score ?? 0, jailed: view.jailed ?? false });
      if (self) {
        if (this.self && this.self.snow !== view.snow && view.snow === SnowState.Collecting) sfx.pack();
        if (!this.predictor) {
          this.predictor = new Predictor(this.world, view);
          this.predictor.plows = this.plows;
          this.input.yaw = view.yaw;
          this.facing = this.facingShown = view.yaw;
          this.selfPos.x = view.x;
          this.selfPos.y = view.y;
          this.selfPos.z = view.z;
        }
        this.predictor.area = playArea(this.world, this.huntState, { team: view.team ?? 0, jailed: view.jailed ?? false });
        this.predictor.pace = playPace(this.huntState, { team: view.team ?? 0 }, this.ballCarrier === id) * pigPace(this.pig, id);
        this.predictor.held = (view.hide ?? 0) > 0;
        this.predictor.frozen = (view.caughtUntil ?? 0) > 0;
        if (this.self) {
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
        this.jacketHits.delete(id);
      }
    }
    roster.sort((a, b) => a.slot - b.slot);
    const key = roster.map((r) => `${r.id}:${r.name}:${r.character}:${r.slot}:${r.connected}:${r.team}:${r.score}:${r.jailed}`).join("|");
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
    const hunt = this.huntState.hunt;
    const seekers = this.huntState.seekers;
    const huntTicks = [state.redTicks ?? 0, state.blueTicks ?? 0] as const;
    const huntPoints = [state.redPoints ?? 0, state.bluePoints ?? 0] as const;
    const hockey = this.huntState.hockey;
    const huntKey = `${hunt}:${seekers}:${huntTicks}:${huntPoints}:${hockey}:${this.huntState.rink}`;
    if (huntKey !== this.huntKey) {
      this.huntKey = huntKey;
      useHud.getState().set({ hunt, seekers, huntTicks, huntPoints, hockey, rink: this.huntState.rink });
    }
    setHuntNight(huntOn(this.huntState));
    if (phase !== this.phase) {
      const rink = rinkOf(this.world, this.huntState);
      if (phase === FightPhase.Countdown && hockey && rink && this.self) {
        // Line up for the face-off looking up the rink, with your own net behind you.
        const { net } = rink.goals[(this.self.team ?? 0) as 0 | 1];
        this.input.yaw = Math.atan2((net.minX + net.maxX) / 2 - rink.centre.x, (net.minZ + net.maxZ) / 2 - rink.centre.z);
        this.facing = this.input.yaw;
      }
      if (phase === FightPhase.Playing && hockey) this.toast("Game on!");
      else if (phase === FightPhase.Playing && hunt) this.toast(this.self?.team === seekers ? "Ready or not, here you come!" : "Ready or not, here they come!");
      else if (phase === FightPhase.Playing) this.toast(teams ? `Go, ${TEAMS[this.self?.team ?? 0]!.name} team!` : "Snowball fight! Go!");
      this.phase = phase;
    }

    this.carBuffer.push(now, state.car.x, 0, state.car.z, state.car.yaw);
    this.carMode = state.car.mode;
    n = 0;
    for (const v of state.traffic ?? []) {
      const other = (this.traffic[n++] ??= { buffer: new SnapshotBuffer(), speed: 0, mode: 0 });
      other.buffer.push(now, v.x, 0, v.z, v.yaw);
      other.speed = v.speed;
      other.mode = v.mode;
    }
    this.traffic.length = n;
    n = 0;
    let chasedBy = "";
    for (const d of state.drivers ?? []) {
      const driver = (this.drivers[n] ??= { buffer: new SnapshotBuffer(), mode: 0, target: "" });
      // Fresh out of the door: nothing to blend from.
      if (driverOut(d) && !driverOut(driver)) driver.buffer = new SnapshotBuffer();
      if (driverOut(d)) driver.buffer.push(now, d.x, d.y, d.z, d.yaw);
      driver.mode = d.mode;
      driver.target = d.target;
      if (d.mode === DriverMode.Chasing && d.target === this.selfId) chasedBy = this.vehicleName(n);
      n++;
    }
    this.drivers.length = n;
    const caughtUntil = this.self?.caughtUntil ?? 0;
    const caughtSeconds = caughtUntil ? Math.max(1, Math.ceil((caughtUntil - state.tick) / TICK_RATE)) : 0;
    const hud = useHud.getState();
    if (hud.caughtSeconds !== caughtSeconds || hud.chasedBy !== chasedBy) hud.set({ caughtSeconds, chasedBy });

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

  /** What driver `i` drives: "car", "pickup", "Jeep" or "snowmobile". */
  private vehicleName(i: number): string {
    const kind = i > 0 ? trafficPlan(this.world)[i - 1]?.kind : undefined;
    return kind === "jeep" ? "Jeep" : (kind ?? "car");
  }

  private onDriverNews(n: DriverNews): void {
    const mine = n.target === this.selfId;
    const who = `The ${this.vehicleName(n.driver)} driver`;
    if (n.kind === "out") {
      if (this.vehicleName(n.driver)==="snowmobile") {
        this.toast(mine ? "Fast rider! Break line of sight or get a friend to hit him!" :
          `Rider chasing ${this.nameOf(n.target)}! Hit him to help!`);
      } else this.toast(mine ? `${who} is coming after you. Run!` : `${who} is after ${this.nameOf(n.target)}!`);
      sfx.honk(mine ? 0 : 25);
      if (mine) sfx.callOut(n.driver % 2 ? "Hey! Get back here!" : "I saw that! Stop right there!", 3);
    } else if (n.kind === "caught") {
      this.toast(mine ? `${who} tackled you!` : `${who} tackled ${this.nameOf(n.target)}.`);
      if (mine) sfx.impact(0);
    } else if (mine) {
      this.toast(n.kind === "lost" ? "You lost him. He's going back." : "He's had enough. He's going back.");
    }
  }

  private onPigNews(n: PigNews): void {
    const mine = n.by.includes(this.selfId);
    const d = this.distanceTo(this.pig.x, this.pig.z);
    if (n.kind === "splash") {
      const who = n.by.map((id) => this.nameOf(id)).join(" and ");
      this.toast(mine ? "CRASH! The pig went straight through the ice." : `CRASH! ${who || "Somebody"} threw the pig in the pool.`);
      sfx.shatter(d);
      sfx.impact(d);
      // The splash: a few bursts of spray where it went in.
      for (let i = 0; i < 4; i++) this.pendingImpacts.push({ eventId: 0, snowballId: 0, by: "", kind: "ground", target: "", x: this.pig.holeX || this.pig.x, y: 0.3 + i * 0.3, z: this.pig.holeZ || this.pig.z });
    } else if (d > 40) {
      return;
    } else if (n.kind === "up") {
      if (mine) this.toast("Up it comes. It weighs a ton. Get it to the pool!");
      sfx.pack();
    } else if (n.kind === "down") {
      if (mine) this.toast("The pig is down. It takes two to lift.");
      sfx.impact(d);
    } else if (n.kind === "thud") {
      if (mine) this.toast("Thud. It has to land on the pool to break the ice.");
      sfx.impact(d);
    } else if (n.kind === "back") {
      this.toast("Somebody fished the pig out. It is back in its corner, and the pool has frozen over.");
    }
  }

  private onHockeyNews(n: HockeyNews): void {
    if (n.kind === "off") return this.toast("The game is off: one team has nobody left.");
    const team = TEAMS[n.team]!.name;
    this.toast(n.by ? `GOAL! ${this.nameOf(n.by)} ${n.by === this.selfId ? "score" : "scores"} for ${team}.` : `Own goal! One for ${team}.`);
    sfx.honk(0);
  }

  private onNews(n: HuntNews): void {
    const me = this.selfId;
    if (n.kind === "empty") {
      if (n.by === me) this.toast("Nobody in there.");
    } else if (n.kind === "free") {
      const mine = this.self?.team !== this.huntState.seekers;
      this.toast(`${mine ? "Jailbreak!" : "Jailbreak! Get after them!"} ${this.nameOf(n.by)} let everyone out.`);
      sfx.honk(0);
    } else if (n.kind === "off") {
      this.toast("Man hunt is off: one team has nobody left.");
    } else {
      const target = n.target ?? "";
      const how = n.kind === "found" ? "found" : "caught";
      if (target === me) this.toast(`${this.nameOf(n.by)} ${how} you! Off to jail.`);
      else this.toast(`${this.nameOf(n.by)} ${how} ${this.nameOf(target)}.`);
      sfx.pack();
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
    const victim = ev.kind === "player" ? (ev.target === this.selfId ? this.self : this.remotes.get(ev.target)?.view) : undefined;
    const height = victim ? PLAYER.height * (CHARACTER_SIZE[victim.character] ?? 1) : 1.8;
    const above = ev.y - (victim?.y ?? 0);
    const face = above > height * 0.79;
    if (victim && !face && above > 0.4*height) {
      const back = (ev.x-victim.x)*Math.sin(victim.yaw) + (ev.z-victim.z)*Math.cos(victim.yaw) > 0;
      this.jacketHits.set(ev.target,{time:performance.now(),back});
    }
    sfx.impact(d,ev.kind === "player" ? face ? "face" : "coat" : ev.kind === "car" ? "metal" : "snow");
    if (ev.kind === "object" && d < 48) this.doors.get(ev.target)?.hit(ev);
    if (ev.kind === "car") sfx.honk(d);
    if (ev.kind === "player") {
      this.hitAt.set(ev.target, performance.now());
      // In a fight a hit only scores if the target was not still shaking off the last one.
      const fighting = this.phase === FightPhase.Playing && !this.huntState.hunt && !this.huntState.hockey;
      const friendly = useHud.getState().fightTeams && this.teamOf(ev.by) === this.teamOf(ev.target);
      const points = ev.score === undefined ? (fighting ? (friendly ? " Same team: no point." : " No point: too soon.") : "") : ` ${ev.score} ${ev.score === 1 ? "point" : "points"}.`;
      if (ev.target.startsWith("chat-") || ev.target.startsWith("brush-")) {
        if (ev.by === this.selfId) this.toast(ev.target.startsWith("chat-") ? "We’re talking here!" : "I just cleared that windshield!");
      } else if (ev.target.startsWith("digger-")) {
        if (ev.by === this.selfId) this.toast("Hey! I just dug that out!");
      } else if (ev.target.startsWith("drive-") || shovelers.some(h => h.id === ev.target)) {
        if (ev.by === this.selfId) this.toast("Hey! I just cleared that!");
      } else if (ev.target.startsWith("driver-")) {
        if (ev.by === this.selfId) {
          const index = Number(ev.target.slice(7))-1;
          this.toast(this.vehicleName(index)==="snowmobile" ? "Rider hit! Only a friend can knock down your pursuer." :
            "Right in the driver's face! He's flat on his back for 10 seconds. Run!");
        }
      } else if (ev.target === this.selfId) this.toast(`${this.nameOf(ev.by)} got you!`);
      else if (ev.by === this.selfId) this.toast(`You got ${this.nameOf(ev.target)}!${points}`);
    } else if (ev.kind === "car" && ev.by === this.selfId) {
      const n = Number(ev.target.slice(ev.target.indexOf("-") + 1)) - 1;
      const kind = ev.target.startsWith("traffic-") ? trafficPlan(this.world)[n]?.kind : undefined;
      const what = kind === "jeep" ? "Jeep" : (kind ?? (ev.target.startsWith("plow") ? "plow" : "car"));
      this.toast(`Direct hit on the ${what}!`);
    }
  }
}

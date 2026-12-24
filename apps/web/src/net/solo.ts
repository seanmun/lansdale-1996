import { weatherAt } from "../game/weather";
import { stStans } from "@lansdale/world";
import { currentSkyDate, easternMinutes, sunVector } from "../game/sun";
import { PoolFight, poolFightView } from "./poolFight";
import { playSchedule, schoolPlayers, drivewayCrews, conversations, brushCrews, carDiggers, shovelers, soloVisitors, neighborhoodAt, shovelView } from "../game/visitors";
import { DriverMode, hill, rideDuration, sledPoint, sledRuns, pileHeight, SnowState, DT, GameSim, Msg, parseHeave, parseInput, parseStartFight, parseThrow, type ActionRejected, type SimPlayer, type WorldManifest } from "@lansdale/shared";
import { DEFAULT_WORLD_ID, getWorld, hasWorld } from "@lansdale/world";
import type { PlayerView, SnowballView, StateView } from "../game/Game";

type Handler = (payload: any) => void;

const SELF = "solo";

function view(p: SimPlayer): PlayerView {
  return {
    name: p.name,
    character: p.character,
    slot: p.slot,
    x: p.state.x,
    y: p.state.y,
    z: p.state.z,
    yaw: p.yaw,
    vy: p.state.vy,
    grounded: p.state.grounded,
    anim: p.anim,
    snow: p.snow,
    seq: p.lastSeq,
    connected: true,
    team: p.team,
    score: p.score,
    dazedUntil: p.dazedUntil,
    hide: p.hide,
    jailed: p.jailed,
    caughtUntil: p.caughtUntil,
  };
}

/**
 * Single-player session: the same simulation the server runs, stepped in the
 * browser, behind the small part of the room interface that Game uses.
 * No network and no server are involved.
 */
/**
 * ?at= starts somewhere other than the bank: "x,z" in meters, or the start of a
 * street name ("?at=fairview"), which puts you in the middle of that street.
 */
function startPoint(world: WorldManifest, at: string | null): { x: number; z: number } | null {
  if (!at) return null;
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(at.trim());
  let point: { x: number; z: number } | null = null;
  if (m) point = { x: Number(m[1]), z: Number(m[2]) };
  else {
    const want = at.trim().toLowerCase();
    const road = world.roads
      .filter((r) => r.name?.toLowerCase().startsWith(want))
      .sort((p, q) => (q.maxX - q.minX) * (q.maxZ - q.minZ) - (p.maxX - p.minX) * (p.maxZ - p.minZ))[0];
    if (road) point = { x: (road.minX + road.maxX) / 2, z: (road.minZ + road.maxZ) / 2 };
  }
  if (!point) return null;
  const b = world.bounds;
  return { x: Math.min(b.maxX - 2, Math.max(b.minX + 2, point.x)), z: Math.min(b.maxZ - 2, Math.max(b.minZ + 2, point.z)) };
}

export class SoloRoom {
  readonly roomId = "SOLO";
  readonly sessionId = SELF;
  readonly solo = true;

  activity!: ReturnType<typeof neighborhoodAt>;
  private readonly guests: ReturnType<typeof soloVisitors>;
  private readonly workers: typeof shovelers;
  private readonly school: ReturnType<typeof schoolPlayers>;
  private fightSize = 3;
  private nextCheck = 0;

  private updateActivity() {
    this.nextCheck = performance.now() + 1000;
    const date = currentSkyDate(), minutes = easternMinutes(date);
    const {flakes} = weatherAt(this.sim.tick, minutes);
    this.fightSize = playSchedule(minutes, sunVector(date).elevation, flakes).fightSize;
    const next = neighborhoodAt(date, this.guests, this.workers, flakes, this.school);
    const pos = this.sim.players.get(SELF)!.state;
    next.neighbors = next.neighbors.filter(h => Math.hypot(pos.x-h.x,pos.z-h.z) < 44);
    next.guests = next.guests.filter(g => Math.hypot(pos.x-g.x,pos.z-g.z)<75);
    const prev = this.activity;
    if (prev && prev.poolFight === next.poolFight && prev.guests.length === next.guests.length && prev.guests.every((g,i)=>g===next.guests[i]) &&
        prev.neighbors.length === next.neighbors.length && prev.neighbors.every((h,i) => h === next.neighbors[i])) return;
    this.activity = next;
    this.sim.visitors = [...next.guests, ...next.neighbors];
  }

  private sim: GameSim;
  sledRun = sledRuns[0]!;
  private get launch() {
    const p=this.sim.players.get(SELF)?.state;
    return p && sledRuns.find(r=>Math.hypot(p.x-r.x,p.z-r.z)<0.95);
  }
  private get slope() { return this.sim.world.boxes.find(b => b.id === this.sledRun.id); }
  sledTime: number | null = null;

  get canSled() {
    const p = this.sim.players.get(SELF);
    return !!p && this.sledTime === null && p.state.grounded &&
      !!this.launch &&
      this.sim.world.id === "lansdale" && !p.hide && !p.caughtUntil &&
      !this.sim.drivers.some(d => d.mode === DriverMode.Chasing && d.target === SELF) &&
      !this.sim.pig.holders.includes(SELF) && p.snow === SnowState.None && !!this.slope;
  }

  private ride(t: number) {
    const p = this.sim.players.get(SELF)!;
    if (p.caughtUntil) { this.sledTime = null; return; }
    const {x,z} = sledPoint(this.sledRun,t);
    Object.assign(p.state, { x, z, y: pileHeight(this.slope!, x, z), grounded: true, vy: 0 });
    p.yaw = Math.atan2(-this.sledRun.dx,-this.sledRun.dz);
    this.sledTime = t >= rideDuration ? null : t;
  }

  private poolFight = new PoolFight();
  private onState: ((state: StateView) => void) | null = null;
  private handlers = new Map<string, Handler>();
  private timer: ReturnType<typeof setInterval>;
  private last = performance.now();
  private acc = 0;

  constructor(name: string, world: string | null, character?: string) {
    this.sim = new GameSim(getWorld(world && hasWorld(world) ? world : DEFAULT_WORLD_ID));
    this.guests = soloVisitors(this.sim.world.id);
    const town = this.sim.world.id === "lansdale";
    this.workers = town ? [...shovelers, ...drivewayCrews(this.sim.world), ...carDiggers(this.sim.world.boxes), ...brushCrews(this.sim.world.boxes), ...conversations()] : [];
    const me = this.sim.addPlayer(SELF, name, character);
    this.school = schoolPlayers(me.character);
    const at = new URLSearchParams(location.search).get("at");
    const start = town && at === "stans" ? stStans.start : town && at === "sled" ? hill : town && at === "poolfight" ? poolFightView
      : town && at === "court" ? {x:14.5,z:702.2}
      : town && at === "shovel" ? shovelView : startPoint(this.sim.world, at);
    if (start === stStans.start) me.yaw = 0;
    if (start === hill) { this.ride(0); this.sledTime = null; }
    if (start === poolFightView) me.yaw = poolFightView.yaw;
    if (start === shovelView) me.yaw = shovelView.yaw;
    if (start) {
      me.state.x = start.x;
      me.state.z = start.z;
    }
    if (new URLSearchParams(location.search).has("samhouse")) me.yaw = -Math.PI / 2;
    if (town) this.updateActivity();
    else this.activity = { neighbors: [], guests: [], poolFight: false };
    const range = (g: {x:number; z:number}) => Math.hypot(me.state.x-g.x,me.state.z-g.z);
    const guest = [...this.activity.guests].sort((a,b)=>range(a)-range(b))[0];
    if (town && at==="court") me.yaw = Math.PI;
    else if (at !== "stans" && guest && start && range(guest)<10) me.yaw = Math.atan2(me.state.x - guest.x, me.state.z - guest.z);
    this.timer = setInterval(() => this.pump(), 1000 / 60);
  }

  onStateChange(cb: (state: StateView) => void): void {
    // The first state arrives on the next tick, as it would from a server.
    this.onState = cb;
  }
  onMessage(type: string, cb: Handler): void {
    this.handlers.set(type, cb);
  }
  onDrop(): void {}
  onReconnect(): void {}
  onLeave(): void {}
  removeAllListeners(): void {
    this.onState = null;
    this.handlers.clear();
  }
  async leave(): Promise<void> {
    clearInterval(this.timer);
  }

  send(type: string, payload?: unknown): void {
    if (type === Msg.Input) {
      const input = parseInput(payload);
      if (input) this.sim.queueInput(SELF, input);
    } else if (this.sledTime !== null) {
      return;
    } else if (type === Msg.Use && this.canSled) {
      this.sledRun=this.launch!;
      this.ride(0);
    } else if (type === Msg.CollectSnow) {
      this.reject("collectSnow", this.sim.requestCollect(SELF));
    } else if (type === Msg.ThrowSnowball) {
      const msg = parseThrow(payload);
      if (msg) this.reject("throwSnowball", this.sim.requestThrow(SELF, msg.yaw, msg.pitch, msg.power, msg.left));
    } else if (type === Msg.Use) {
      this.reject("use", this.sim.requestUse(SELF));
    } else if (type === Msg.Heave) {
      const msg = parseHeave(payload);
      if (msg) this.reject("heave", this.sim.requestHeave(SELF, msg.yaw));
    } else if (type === Msg.StartFight) {
      this.reject("startFight", this.sim.requestStartFight(SELF, parseStartFight(payload).teams));
    }
  }

  private reject(action: ActionRejected["action"], reason: string | null): void {
    if (reason !== null) this.handlers.get(Msg.ActionRejected)?.({ action, reason } satisfies ActionRejected);
  }

  private pump(): void {
    const now = performance.now();
    if (now >= this.nextCheck && this.sim.world.id === "lansdale") this.updateActivity();
    this.acc = Math.min(this.acc + (now - this.last) / 1000, DT * 5);
    this.last = now;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.poolFight.step(this.sim, this.sim.players.get(SELF)!, this.activity.poolFight, this.fightSize);
      this.sim.step();
      if (this.sledTime !== null) this.ride(this.sledTime + DT);
      this.emit();
      for (const ev of this.sim.events) this.handlers.get(Msg.SnowballImpact)?.({ ...ev });
      for (const n of this.sim.takeDriverNews()) this.handlers.get(Msg.DriverNews)?.(n);
      for (const n of this.sim.takePigNews()) this.handlers.get(Msg.PigNews)?.(n);
    }
  }

  private emit(): void {
    if (!this.onState) return;
    const { sim } = this;
    const players = new Map<string, PlayerView>();
    for (const p of sim.players.values()) players.set(p.id, { ...view(p), ducking: p.ducking, aiming: this.poolFight.aiming(p.id) });
    const snowballs = new Map<string, SnowballView>();
    for (const sb of sim.snowballs.values()) snowballs.set(String(sb.id), { ...sb });
    this.onState({
      tick: sim.tick,
      worldId: sim.world.id,
      players,
      car: { x: sim.car.x, z: sim.car.z, yaw: sim.car.yaw, speed: sim.car.speed, mode: sim.car.mode },
      plows: sim.plows.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, speed: p.speed, mode: p.mode, odo: p.odo, dryUntil: p.dryUntil, coveredUntil: p.coveredUntil })),
      traffic: sim.vehicles.map(({ state: v }) => ({ x: v.x, z: v.z, yaw: v.yaw, speed: v.speed, mode: v.mode })),
      drivers: sim.drivers.map((d) => ({ x: d.state.x, y: d.state.y, z: d.state.z, yaw: d.yaw, mode: d.mode, target: d.target })),
      snowballs,
      wallHits: sim.wallHits,
      phase: sim.phase,
      phaseEndTick: sim.phaseEndTick,
      teams: sim.teams,
      redScore: sim.teamScores[0],
      blueScore: sim.teamScores[1],
      hockey: sim.hockey,
      rink: sim.rink,
      ball: sim.ball,
      pig: { x: sim.pig.x, y: sim.pig.y, z: sim.pig.z, mode: sim.pig.mode, holders: sim.pig.holders.join(","), holeX: sim.pig.holeX, holeZ: sim.pig.holeZ },
    });
  }
}

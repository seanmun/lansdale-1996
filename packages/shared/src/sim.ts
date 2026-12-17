import {
  Anim,
  CAR,
  DEFAULT_CHARACTER,
  PLOW,
  DT,
  FIGHT,
  FightPhase,
  INPUT,
  MAX_PLAYERS,
  SNOW,
  SnowState,
  WINDOWS,
  createCar,
  createPlows,
  createTraffic,
  VEHICLES,
  type VehicleKind,
  canPackAt,
  stepVehicle,
  stepPlayer,
  throwParams,
  traceSnowball,
  type CarSimState,
  type Traffic,
  type ImpactEvent,
  type PlayerInput,
  type PlayerSimState,
  type Snowball,
  type WorldManifest,
} from "./index";

export interface SimPlayer {
  id: string;
  name: string;
  /** Which kid they play as: an id from CHARACTERS. */
  character: string;
  /** 0..MAX_PLAYERS-1: spawn point and avatar colour. */
  slot: number;
  state: PlayerSimState;
  yaw: number;
  anim: number;
  snow: number;
  /** Sequence number of the last input applied; echoed to the client for reconciliation. */
  lastSeq: number;
  connected: boolean;
  queue: PlayerInput[];
  lastQueuedSeq: number;
  budget: number;
  starve: number;
  collectEndTick: number;
  collectX: number;
  collectZ: number;
  nextThrowTick: number;
  /** Which side they are on in a team fight: an index into TEAMS. */
  team: number;
  /** Hits landed in the current snowball fight, or the last one. */
  score: number;
  /** Until this tick the player is shaking off a hit: no packing, and no points for hitting them. */
  dazedUntil: number;
}

/** Where a snowball struck the wall of a house or building, and when. */
export interface WallHit {
  x: number;
  y: number;
  z: number;
  tick: number;
}

/**
 * The authoritative game simulation. Knows nothing about networking or
 * rendering, so it can be stepped directly in tests.
 */
export class GameSim {
  tick = 0;
  readonly players = new Map<string, SimPlayer>();
  readonly snowballs = new Map<number, Snowball>();
  readonly car: CarSimState;
  readonly plows: CarSimState[];
  /** The neighbours' pickups, Jeeps and snowmobiles. The nth is always the same kind: see trafficPlan. */
  readonly vehicles: { kind: VehicleKind; state: CarSimState }[];
  /** Every vehicle, in order of right of way: the plows, the car, then the rest. */
  private readonly traffic: Traffic[];
  /** Impacts produced by the latest step(); the room broadcasts and clears them. */
  readonly events: ImpactEvent[] = [];
  /** Snowballs that struck a house or building, oldest first: what windows are broken follows from these. */
  readonly wallHits: WallHit[] = [];
  /** How many wall hits have ever been recorded, including ones since forgotten. */
  wallHitCount = 0;
  /** The snowball fight: one of FightPhase, and the tick the current phase ends (0 when idle). */
  phase: number = FightPhase.Idle;
  phaseEndTick = 0;
  /** Whether the current fight, or the last one, is Red against Blue; and each side's hits. */
  teams = false;
  /** Kept apart from the players' scores so a side keeps its points when someone leaves. */
  readonly teamScores = [0, 0];
  private readonly walls = new Set<string>();
  private nextSnowballId = 1;
  private nextEventId = 1;

  constructor(readonly world: WorldManifest) {
    for (const b of world.boxes) if (b.kind === "house" || b.kind === "building") this.walls.add(b.id);
    this.car = createCar(world);
    this.plows = createPlows(world);
    const others = createTraffic(world);
    this.vehicles = others.map(({ kind, state }) => ({ kind, state }));
    this.traffic = [
      ...this.plows.map((state) => ({ state, spec: PLOW, route: world.plowRoute! })),
      { state: this.car, spec: CAR, route: world.carRoute },
      ...others.map(({ state, spec, route }) => ({ state, spec, route })),
    ];
  }

  addPlayer(id: string, name: string, character: string = DEFAULT_CHARACTER): SimPlayer {
    if (this.players.has(id)) throw new Error(`player ${id} already exists`);
    const used = new Set([...this.players.values()].map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    if (slot >= MAX_PLAYERS) throw new Error("room is full");
    const spawn = this.world.spawns[slot]!;
    const reds = [...this.players.values()].filter((p) => p.team === 0).length;
    const player: SimPlayer = {
      id,
      name,
      character,
      slot,
      state: { x: spawn.x, y: 0, z: spawn.z, vy: 0, grounded: true },
      yaw: spawn.yaw,
      anim: Anim.Idle,
      snow: SnowState.None,
      lastSeq: 0,
      connected: true,
      queue: [],
      lastQueuedSeq: 0,
      budget: 0,
      starve: 0,
      collectEndTick: 0,
      collectX: 0,
      collectZ: 0,
      nextThrowTick: 0,
      // Newcomers even up the sides.
      team: reds <= this.players.size - reds ? 0 : 1,
      score: 0,
      dazedUntil: 0,
    };
    this.players.set(id, player);
    return player;
  }

  removePlayer(id: string): void {
    this.players.delete(id);
  }

  /** Queue an already-validated input. Returns false if it was dropped. */
  queueInput(id: string, input: PlayerInput): boolean {
    const p = this.players.get(id);
    if (!p) return false;
    // Stale or replayed sequence numbers are ignored.
    if (input.seq <= p.lastQueuedSeq) return false;
    if (p.queue.length >= INPUT.maxQueue) return false;
    p.lastQueuedSeq = input.seq;
    p.queue.push(input);
    return true;
  }

  /** Returns null on success or the reason the request was refused. */
  requestCollect(id: string): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (p.snow !== SnowState.None) return "already holding or packing a snowball";
    if (this.tick < p.dazedUntil) return "still shaking off that hit";
    if (!p.state.grounded || p.state.y > 0.01) return "must be standing on the ground";
    if (!canPackAt(this.world, this.plows, p.state.x, p.state.z)) return "no snow here";
    p.snow = SnowState.Collecting;
    p.collectEndTick = this.tick + SNOW.collectTicks;
    p.collectX = p.state.x;
    p.collectZ = p.state.z;
    return null;
  }

  /** Returns null on success or the reason the request was refused. */
  requestThrow(id: string, yaw: number, pitch: number, power = 1): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (p.snow !== SnowState.Holding) return "no snowball";
    if (this.tick < p.nextThrowTick) return "throwing too fast";
    if (this.snowballs.size >= SNOW.maxActive) return "too many snowballs in the air";
    const { origin, velocity } = throwParams(p.state, yaw, pitch, power);
    // Rounded to float32 so the server simulates exactly the numbers clients receive.
    const f = Math.fround;
    const sb: Snowball = {
      id: this.nextSnowballId++,
      owner: id,
      ox: f(origin.x),
      oy: f(origin.y),
      oz: f(origin.z),
      vx: f(velocity.x),
      vy: f(velocity.y),
      vz: f(velocity.z),
      spawnTick: this.tick,
    };
    this.snowballs.set(sb.id, sb);
    p.snow = SnowState.None;
    p.nextThrowTick = this.tick + SNOW.throwCooldownTicks;
    return null;
  }

  /** Start a snowball fight: a countdown, then a timed round, for teams or everyone for themselves. Returns null on success or why not. */
  requestStartFight(id: string, teams = false): string | null {
    if (!this.players.has(id)) return "unknown player";
    if (this.phase === FightPhase.Countdown || this.phase === FightPhase.Playing) return "a snowball fight is already on";
    if (this.players.size < FIGHT.minPlayers) return `it takes ${FIGHT.minPlayers} to have a snowball fight`;
    const players = [...this.players.values()];
    if (teams && players.every((p) => p.team === players[0]!.team)) return "both teams need at least one player";
    this.teams = teams;
    this.teamScores.fill(0);
    for (const p of this.players.values()) {
      p.score = 0;
      p.dazedUntil = 0;
    }
    this.phase = FightPhase.Countdown;
    this.phaseEndTick = this.tick + FIGHT.countdownTicks;
    return null;
  }

  /** Change sides between fights. Returns null on success or why not. */
  requestSwitchTeam(id: string): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (this.phase === FightPhase.Countdown || this.phase === FightPhase.Playing) return "no changing sides during a fight";
    p.team = 1 - p.team;
    return null;
  }

  private stepFight(): void {
    if (this.phase === FightPhase.Idle || this.tick < this.phaseEndTick) return;
    if (this.phase === FightPhase.Countdown) {
      this.phase = FightPhase.Playing;
      this.phaseEndTick = this.tick + FIGHT.roundTicks;
    } else if (this.phase === FightPhase.Playing) {
      this.phase = FightPhase.Over;
      this.phaseEndTick = this.tick + FIGHT.resultsTicks;
    } else {
      this.phase = FightPhase.Idle;
      this.phaseEndTick = 0;
    }
  }

  /** A snowball from `by` struck `target`. In a fight that scores, unless the target is a teammate or still dazed from the last one. */
  private scoreHit(by: string, target: string): number | undefined {
    if (this.phase !== FightPhase.Playing) return undefined;
    const thrower = this.players.get(by);
    const hit = this.players.get(target);
    if (!hit || this.tick < hit.dazedUntil) return undefined;
    // Someone who has left has no side any more, so nothing they threw can count for one.
    if (this.teams && (!thrower || thrower.team === hit.team)) return undefined;
    hit.dazedUntil = this.tick + FIGHT.dazedTicks;
    hit.snow = SnowState.None;
    // The thrower may have left the room while the snowball was in the air.
    if (!thrower) return undefined;
    if (this.teams) this.teamScores[thrower.team]!++;
    return ++thrower.score;
  }

  step(): void {
    this.tick++;
    this.events.length = 0;
    this.stepFight();

    for (const p of this.players.values()) this.stepPlayer(p);

    for (const v of this.traffic) stepVehicle(v, this.playerPositions(), this.traffic, DT);

    const traffic = this.vehicles.map((v) => ({ kind: v.kind, x: v.state.x, z: v.state.z, yaw: v.state.yaw }));
    const targets = { world: this.world, car: this.car, plows: this.plows, traffic, players: this.playerTargets() };
    for (const sb of this.snowballs.values()) {
      const age = this.tick - sb.spawnTick;
      const hit = traceSnowball(sb, (age - 1) * DT, age * DT, targets);
      if (hit) {
        this.snowballs.delete(sb.id);
        if (hit.kind === "car") {
          const n = Number(hit.target.slice(hit.target.indexOf("-") + 1)) - 1;
          const other = hit.target.startsWith("traffic-") ? this.vehicles[n] : undefined;
          const plow = hit.target.startsWith("plow-") ? this.plows[n] : undefined;
          if (other) other.state.startled = VEHICLES[other.kind].startledTicks;
          else if (plow) plow.startled = PLOW.startledTicks;
          else this.car.startled = CAR.startledTicks;
        }
        if (hit.kind === "object" && this.walls.has(hit.target)) this.recordWallHit(hit.x, hit.y, hit.z);
        const score = hit.kind === "player" ? this.scoreHit(sb.owner, hit.target) : undefined;
        this.events.push({
          eventId: this.nextEventId++,
          snowballId: sb.id,
          by: sb.owner,
          kind: hit.kind,
          target: hit.target,
          x: hit.x,
          y: hit.y,
          z: hit.z,
          ...(score === undefined ? {} : { score }),
        });
      } else if (age >= SNOW.lifetimeTicks) {
        this.snowballs.delete(sb.id);
      }
    }
  }

  private recordWallHit(x: number, y: number, z: number): void {
    const r = WINDOWS.mergeRadius;
    if (this.wallHits.some((h) => Math.abs(h.x - x) < r && Math.abs(h.y - y) < r && Math.abs(h.z - z) < r)) return;
    // Rounded to float32 so every client places the hit exactly where the server did.
    this.wallHits.push({ x: Math.fround(x), y: Math.fround(y), z: Math.fround(z), tick: this.tick });
    this.wallHitCount++;
    if (this.wallHits.length > WINDOWS.maxHits) this.wallHits.shift();
  }

  private stepPlayer(p: SimPlayer): void {
    // One input is one fixed step. The budget caps how many a client can have
    // applied per tick, so sending inputs faster does not move a player faster.
    p.budget = Math.min(p.budget + INPUT.budgetPerTick, INPUT.burst);
    let last: PlayerInput | null = null;
    while (p.budget >= 1 && p.queue.length > 0) {
      last = p.queue.shift()!;
      stepPlayer(p.state, last, this.world, DT);
      p.lastSeq = last.seq;
      p.yaw = last.yaw;
      p.budget -= 1;
    }
    if (last) {
      p.starve = 0;
    } else if (++p.starve > INPUT.starveGraceTicks) {
      // No input for a while (tab hidden, connection dropped): stand still, but keep falling.
      stepPlayer(p.state, { seq: 0, mx: 0, mz: 0, yaw: p.yaw, jump: false, sprint: false }, this.world, DT);
    }

    if (p.state.climbing) p.anim = Anim.Climb;
    else if (!p.state.grounded) p.anim = Anim.Air;
    else if (last && (last.mx !== 0 || last.mz !== 0)) p.anim = last.sprint ? Anim.Run : Anim.Walk;
    else if (last || p.starve > INPUT.starveGraceTicks) p.anim = Anim.Idle;

    if (p.snow === SnowState.Collecting) {
      const moved = Math.hypot(p.state.x - p.collectX, p.state.z - p.collectZ);
      if (moved > SNOW.collectLeash || !p.state.grounded) p.snow = SnowState.None;
      else if (this.tick >= p.collectEndTick) p.snow = SnowState.Holding;
    }
  }

  private *playerPositions(): Iterable<PlayerSimState> {
    for (const p of this.players.values()) yield p.state;
  }

  private playerTargets(): { id: string; x: number; y: number; z: number }[] {
    const out = [];
    for (const p of this.players.values()) out.push({ id: p.id, x: p.state.x, y: p.state.y, z: p.state.z });
    return out;
  }
}

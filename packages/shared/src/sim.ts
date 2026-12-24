import { boxesAt } from "./spatial";
import {
  Anim,
  CAR,
  DEFAULT_CHARACTER,
  DRIVER,
  DriverMode,
  clearSight,
  createDriver,
  doorOf,
  driverOut,
  dive,
  runToward,
  stood,
  type Driver,
  type DriverNews,
  PLOW,
  PIG,
  PigMode,
  createPig,
  onPoolIce,
  pigInReach,
  pigPace,
  stepFlyingPig,
  type Pig,
  type PigNews,
  DT, TICK_RATE,
  FIGHT,
  FightPhase,
  HOCKEY,
  HUNT,
  INPUT,
  MAX_PLAYERS,
  PLAYER,
  SNOW,
  SnowState,
  WINDOWS,
  createCar,
  ageTrack, createPlows,
  createTraffic,
  VEHICLES,
  type VehicleKind,
  canPackAt,
  carriedAt,
  hideSpotNear,
  hideSpots,
  hockeyOn,
  huntOn,
  inRect,
  playArea,
  playPace,
  stepBall,
  stepVehicle,
  stepPlayer,
  throwParams,
  traceSnowball,
  type CarSimState,
  type Traffic,
  type Ball,
  type HockeyGround,
  type HockeyNews,
  type HuntNews,
  type ImpactEvent,
  type PlayerInput,
  type PlayerSimState,
  type Snowball,
  type WorldManifest,
} from "./index";

export interface SimPlayer {
  ducking?: boolean;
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
  /** The hiding place they are in (see hideSpots), plus one. 0 when they are not hiding. */
  hide: number;
  /** Where they were standing when they got in, which is where they get out. */
  exit: { x: number; y: number; z: number };
  /** Caught, in a man hunt. */
  jailed: boolean;
  /** A seeker cannot tag or search again before this tick. */
  nextTagTick: number;
  /** In hockey, they cannot take the ball before this tick: they have just lost it, or hit it. */
  nextBallTick: number;
  /** A driver has hold of them until this tick. 0 when nobody has. */
  caughtUntil: number;
  /** Where they came in, and where a driver sends them back to. */
  start: { x: number; z: number; yaw: number };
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
  private readonly tracks: number[][];
  readonly plows: CarSimState[];
  /** The neighbours' pickups, Jeeps and snowmobiles. The nth is always the same kind: see trafficPlan. */
  readonly vehicles: { kind: VehicleKind; state: CarSimState }[];
  /** Every vehicle, in order of right of way: the plows, the car, then the rest. */
  private readonly traffic: Traffic[];
  /** The drivers who get out when their vehicle is hit: the car's, then one for each of `vehicles`. */
  readonly drivers: Driver[];
  private driverNews: DriverNews[] = [];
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
  /** Whether the current game, or the last one, is a man hunt rather than a snowball fight. */
  hunt = false;
  /**
   * The team that is seeking, and for each team the ticks it took to
   * catch everyone (0 until it has sought) and the points it scored by staying free. */
  seekers = 0;
  readonly huntTicks = [0, 0];
  readonly huntPoints = [0, 0];
  private huntRound = 0;
  /** What has happened in the hunt since the room last asked. */
  private news: HuntNews[] = [];
  /** Whether the current game, or the last one, is street hockey. Goals are the team scores. */
  hockey = false;
  /** Which of the world's rinks it is on. */
  rink = 0;
  readonly ball: Ball = { x: 0, z: 0, vx: 0, vz: 0, carrier: "" };
  /** Nobody can steal the ball before this tick; who touched it last; and the playing time left when the clock was stopped. */
  private ballSafeUntil = 0;
  private ballLastBy = "";
  private hockeyLeft = 0;
  private hockeyNews: HockeyNews[] = [];
  /** The ceramic pig by the pool, in worlds that have one. */
  readonly pig: Pig;
  private pigNews: PigNews[] = [];
  private readonly walls = new Set<string>();
  private nextSnowballId = 1;
  private nextEventId = 1;

  constructor(readonly world: WorldManifest) {
    for (const b of world.boxes) if (b.kind === "house" || b.kind === "building") this.walls.add(b.id);
    this.car = createCar(world);
    this.plows = createPlows(world);
    this.tracks = this.plows.map(() => [0]);
    const others = createTraffic(world);
    this.vehicles = others.map(({ kind, state }) => ({ kind, state }));
    this.traffic = [
      ...this.plows.map((state) => ({ state, spec: PLOW, route: world.plowRoute! })),
      { state: this.car, spec: CAR, route: world.carRoute },
      ...others.map(({ state, spec, route }) => ({ state, spec, route })),
    ];
    this.drivers = [this.car, ...this.vehicles].map(() => createDriver());
    this.pig = createPig(world);
  }

  addPlayer(id: string, name: string, character: string = DEFAULT_CHARACTER): SimPlayer {
    if (this.players.has(id)) throw new Error(`player ${id} already exists`);
    const used = new Set([...this.players.values()].map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    if (slot >= MAX_PLAYERS) throw new Error("room is full");
    const spawn = this.startOf(character, slot);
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
      hide: 0,
      exit: { x: 0, y: 0, z: 0 },
      jailed: false,
      nextTagTick: 0,
      nextBallTick: 0,
      caughtUntil: 0,
      start: spawn,
    };
    this.players.set(id, player);
    if (hockeyOn(this)) this.toFaceoff(player);
    // A seeker who turns up while the others count joins them in the yard.
    if (this.phase === FightPhase.Countdown && this.hunt && player.team === this.seekers) this.toStart(player);
    return player;
  }

  /** Outside their own house if this world has it, at the first place nobody is standing; otherwise where the world starts everyone. */
  private startOf(character: string, slot: number): { x: number; z: number; yaw: number } {
    const taken = (s: { x: number; z: number }) => [...this.players.values()].some((p) => Math.hypot(p.state.x - s.x, p.state.z - s.z) < 0.9);
    return (this.world.homes?.[character] ?? []).find((s) => !taken(s)) ?? this.world.spawns[slot]!;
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
    if (p.hide) return "not while you are hiding";
    if (p.caughtUntil) return "the driver has hold of you";
    if (hockeyOn(this)) return "no snowballs during hockey";
    if (this.pig.holders.includes(id)) return "your hands are full of pig";
    if (p.snow !== SnowState.None) return "already holding or packing a snowball";
    if (this.tick < p.dazedUntil) return "still shaking off that hit";
    if (!p.state.grounded) return "must be standing on the ground";
    if (!canPackAt(this.world, this.plows, p.state.x, p.state.z, p.state.y, this.tick)) return "no snow here";
    p.snow = SnowState.Collecting;
    p.collectEndTick = this.tick + SNOW.collectTicks;
    p.collectX = p.state.x;
    p.collectZ = p.state.z;
    return null;
  }

  /** Returns null on success or the reason the request was refused. */
  requestThrow(id: string, yaw: number, pitch: number, power = 1, left = false): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (p.snow !== SnowState.Holding) return "no snowball";
    if (this.tick < p.nextThrowTick) return "throwing too fast";
    if (this.snowballs.size >= SNOW.maxActive) return "too many snowballs in the air";
    const { origin, velocity } = throwParams(p.state, yaw, pitch, power, left);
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
    if (this.busy) return this.alreadyOn;
    if (this.players.size < FIGHT.minPlayers) return `it takes ${FIGHT.minPlayers} to have a snowball fight`;
    const players = [...this.players.values()];
    if (teams && players.every((p) => p.team === players[0]!.team)) return "both teams need at least one player";
    this.teams = teams;
    this.hunt = false;
    this.hockey = false;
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
    if (this.busy) return `no changing sides during a ${this.hockey ? "game" : this.hunt ? "man hunt" : "fight"}`;
    p.team = 1 - p.team;
    return null;
  }

  /** A game is being played, so another cannot start. */
  private get busy(): boolean {
    return this.phase === FightPhase.Countdown || this.phase === FightPhase.Playing || this.phase === FightPhase.Flip;
  }
  private get alreadyOn(): string {
    return this.hockey ? "a hockey game is already on" : this.hunt ? "a man hunt is already on" : "a snowball fight is already on";
  }

  /** Start a game of street hockey: Red against Blue, first to five. Returns null on success or why not. */
  requestStartHockey(id: string, rink = 0): string | null {
    if (!this.players.has(id)) return "unknown player";
    if (this.busy) return this.alreadyOn;
    if (!this.world.hockey?.[rink]) return "there is nowhere to play hockey here";
    if (this.players.size < HOCKEY.minPlayers) return `it takes ${HOCKEY.minPlayers} to play hockey`;
    if (this.onTeam(0).length === 0 || this.onTeam(1).length === 0) return "both teams need at least one player";
    this.hockey = true;
    this.rink = rink;
    this.hunt = false;
    this.teams = true;
    this.teamScores.fill(0);
    for (const p of this.players.values()) p.score = 0;
    this.hockeyLeft = HOCKEY.roundTicks;
    this.faceoff(HOCKEY.countdownTicks);
    return null;
  }

  /** Hit the ball you are carrying, the way you are facing. Returns null on success or why not. */
  requestShoot(id: string, yaw: number, power = 1): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (!this.hockey || this.phase !== FightPhase.Playing || this.ball.carrier !== id) return "you do not have the ball";
    const b = this.ball;
    carriedAt(this.ground, p.state.x, p.state.z, yaw, b);
    const speed = HOCKEY.tapSpeed + (HOCKEY.shotSpeed - HOCKEY.tapSpeed) * power;
    b.vx = -Math.sin(yaw) * speed;
    b.vz = -Math.cos(yaw) * speed;
    b.carrier = "";
    this.ballLastBy = id;
    p.nextBallTick = this.tick + HOCKEY.shotTicks;
    return null;
  }

  private get ground(): HockeyGround {
    return this.world.hockey![this.rink]!;
  }

  /** What has happened in the hockey game since the last call. */
  takeHockeyNews(): HockeyNews[] {
    const out = this.hockeyNews;
    this.hockeyNews = [];
    return out;
  }

  /** Stand a player in their own end, ready for the ball to be dropped. */
  private toFaceoff(p: SimPlayer): void {
    const line = this.ground.starts[p.team as 0 | 1];
    const place = this.onTeam(p.team)
      .sort((a, b) => a.slot - b.slot)
      .indexOf(p);
    const s = line[Math.max(0, place) % line.length]!;
    p.hide = 0;
    p.jailed = false;
    p.snow = SnowState.None;
    p.dazedUntil = 0;
    p.nextBallTick = 0;
    p.yaw = s.yaw;
    this.put(p, s.x, 0, s.z);
  }

  /** Everyone back to their own end, the ball in the middle, and a short wait. */
  private faceoff(ticks: number): void {
    for (const p of this.players.values()) this.toFaceoff(p);
    const { centre } = this.ground;
    Object.assign(this.ball, { x: centre.x, z: centre.z, vx: 0, vz: 0, carrier: "" });
    this.ballLastBy = "";
    this.phase = FightPhase.Countdown;
    this.phaseEndTick = this.tick + ticks;
  }

  private stepHockey(): void {
    if (this.busy && (this.onTeam(0).length === 0 || this.onTeam(1).length === 0)) {
      this.phase = FightPhase.Idle;
      this.phaseEndTick = 0;
      this.ball.carrier = "";
      this.hockeyNews.push({ kind: "off", by: "", team: 0 });
      return;
    }
    if (this.phase === FightPhase.Playing) {
      const goal = this.moveBall();
      if (goal >= 0) {
        // Into the net a team defends is a goal for the other one, whoever hit it.
        const team = 1 - goal;
        const scorer = this.players.get(this.ballLastBy);
        const by = scorer && scorer.team === team ? scorer : undefined;
        if (by) by.score++;
        this.hockeyNews.push({ kind: "goal", by: by?.id ?? "", team });
        if (++this.teamScores[team]! >= HOCKEY.goalsToWin) return this.endHockey();
        // The clock stops until the ball is dropped again.
        this.hockeyLeft = Math.max(0, this.phaseEndTick - this.tick);
        this.faceoff(HOCKEY.faceoffTicks);
      } else if (this.tick >= this.phaseEndTick) {
        this.endHockey();
      }
      return;
    }
    if (this.phase === FightPhase.Idle || this.tick < this.phaseEndTick) return;
    if (this.phase === FightPhase.Countdown) {
      this.phase = FightPhase.Playing;
      this.phaseEndTick = this.tick + this.hockeyLeft;
    } else {
      this.phase = FightPhase.Idle;
      this.phaseEndTick = 0;
    }
  }

  private endHockey(): void {
    this.ball.carrier = "";
    this.ball.vx = this.ball.vz = 0;
    this.phase = FightPhase.Over;
    this.phaseEndTick = this.tick + HOCKEY.resultsTicks;
  }

  /** One tick of the ball: carried, stolen, or loose and sliding. Returns the goal it went into, or -1. */
  private moveBall(): number {
    const ground = this.ground;
    const b = this.ball;
    // Someone in the air, or who has left, has no stick on the ground.
    const playing = [...this.players.values()].filter((p) => !p.hide && p.state.y < 0.6);
    const far = (p: SimPlayer) => Math.hypot(p.state.x - b.x, p.state.z - b.z);
    const give = (p: SimPlayer) => {
      b.carrier = p.id;
      b.vx = b.vz = 0;
      this.ballLastBy = p.id;
      this.ballSafeUntil = this.tick + HOCKEY.protectTicks;
    };
    const carrier = this.players.get(b.carrier);
    if (!carrier) b.carrier = "";
    if (carrier) {
      carriedAt(ground, carrier.state.x, carrier.state.z, carrier.yaw, b);
      if (this.tick < this.ballSafeUntil) return -1;
      const thief = playing
        .filter((o) => o.team !== carrier.team && this.tick >= o.nextBallTick && far(o) < HOCKEY.stealReach)
        .sort((p, q) => far(p) - far(q))[0];
      if (thief) {
        carrier.nextBallTick = this.tick + HOCKEY.lostTicks;
        give(thief);
      }
      return -1;
    }
    const { goal, hit } = stepBall(b, this.world, ground, DT, playing.map((p) => p.state));
    if (goal >= 0) return goal;
    if (hit >= 0) this.ballLastBy = playing[hit]!.id;
    if (Math.hypot(b.vx, b.vz) > HOCKEY.controlSpeed) return -1;
    const taker = playing.filter((p) => this.tick >= p.nextBallTick && far(p) < HOCKEY.stickReach).sort((p, q) => far(p) - far(q))[0];
    if (taker) give(taker);
    return -1;
  }

  /** Start a man hunt. Which team seeks first is down to luck. Returns null on success or why not. */
  requestStartHunt(id: string): string | null {
    if (!this.players.has(id)) return "unknown player";
    if (this.busy) return this.alreadyOn;
    if (!this.world.hunt) return "there is nowhere to play man hunt here";
    if (this.players.size < HUNT.minPlayers) return `it takes ${HUNT.minPlayers} to play man hunt`;
    if (this.onTeam(0).length === 0 || this.onTeam(1).length === 0) return "both teams need at least one player";
    this.hunt = true;
    this.hockey = false;
    this.teams = true;
    this.huntTicks.fill(0);
    this.huntPoints.fill(0);
    this.huntRound = 1;
    this.startCount(this.tick % 2);
    return null;
  }

  /** Hide, come out, or look in a hiding place, whichever makes sense here. Returns null on success or why not. */
  requestUse(id: string): string | null {
    const p = this.players.get(id);
    if (!p) return "unknown player";
    if (p.hide) {
      this.leaveHiding(p);
      return null;
    }
    if (p.jailed) return "you are in jail";
    if (p.caughtUntil) return "the driver has hold of you";
    if (hockeyOn(this)) return "not during a game";
    if (this.tick < p.dazedUntil) return "still shaking off that hit";
    if (this.usePig(p)) return null;
    const spot = hideSpotNear(this.world, p.state.x, p.state.y, p.state.z);
    if (!spot) return "there is nowhere to hide here";
    const inside = [...this.players.values()].find((o) => o.hide === spot);
    if (huntOn(this) && p.team === this.seekers) {
      if (this.phase !== FightPhase.Playing) return "no peeking";
      if (this.tick < p.nextTagTick) return "one at a time";
      p.nextTagTick = this.tick + HUNT.tagCooldownTicks;
      if (inside && inside.team !== p.team) this.jail(inside, p, "found");
      else this.news.push({ kind: "empty", by: id });
      return null;
    }
    if (inside) return "someone is already in there";
    const { box, perch, kind } = hideSpots(this.world)[spot - 1]!;
    p.exit = { x: p.state.x, y: p.state.y, z: p.state.z };
    let { x, z } = box;
    if (kind === "tree") {
      // On a branch, on the side they climbed up, not inside the trunk.
      const d = Math.hypot(p.state.x - x, p.state.z - z) || 1;
      x += ((p.state.x - x) / d) * 0.45;
      z += ((p.state.z - z) / d) * 0.45;
    }
    // Rounded to float32, so the player's own client holds exactly the same position.
    p.state = { x: Math.fround(x), y: Math.fround(perch), z: Math.fround(z), vy: 0, grounded: true };
    p.hide = spot;
    p.snow = SnowState.None;
    p.anim = Anim.Idle;
    return null;
  }

  /** Get a hand on the pig, or let go of it. False when the pig is not what they are next to. */
  private usePig(p: SimPlayer): boolean {
    const pig = this.pig;
    if (!this.world.pig) return false;
    const at = pig.holders.indexOf(p.id);
    if (at >= 0) {
      pig.holders.splice(at, 1);
      return true;
    }
    if (pig.holders.length >= PIG.hands || !pigInReach(pig, p.state.x, p.state.y, p.state.z)) return false;
    pig.holders.push(p.id);
    p.snow = SnowState.None;
    return true;
  }

  /** Heave the pig you are helping to carry, the way you are looking. Returns null on success or why not. */
  requestHeave(id: string, yaw: number): string | null {
    const pig = this.pig;
    if (!this.players.has(id)) return "unknown player";
    if (pig.mode !== PigMode.Held || !pig.holders.includes(id)) return "you are not carrying the pig";
    pig.mode = PigMode.Flying;
    pig.vx = -Math.sin(yaw) * PIG.heave;
    pig.vz = -Math.cos(yaw) * PIG.heave;
    pig.vy = PIG.heaveUp;
    this.thrownBy = pig.holders.splice(0);
    return null;
  }
  private thrownBy: string[] = [];

  /** What has happened to the pig since the last call. */
  takePigNews(): PigNews[] {
    const out = this.pigNews;
    this.pigNews = [];
    return out;
  }

  private stepPig(): void {
    const pig = this.pig;
    if (!this.world.pig) return;
    if (pig.mode === PigMode.Sunk) {
      if (this.tick < pig.backTick) return;
      Object.assign(pig, createPig(this.world));
      this.pigNews.push({ kind: "back", by: [] });
      return;
    }
    if (pig.mode === PigMode.Flying) {
      if (!stepFlyingPig(pig, this.world, DT)) return;
      const by = this.thrownBy;
      this.thrownBy = [];
      if (onPoolIce(this.world, pig.x, pig.z)) {
        pig.mode = PigMode.Sunk;
        pig.holeX = pig.x;
        pig.holeZ = pig.z;
        pig.backTick = this.tick + PIG.sunkTicks;
        this.pigNews.push({ kind: "splash", by });
      } else {
        pig.mode = PigMode.Resting;
        this.pigNews.push({ kind: "thud", by });
      }
      return;
    }
    // Anyone who has wandered off, been caught or gone into hiding has let go.
    for (let i = pig.holders.length - 1; i >= 0; i--) {
      const p = this.players.get(pig.holders[i]!);
      const gone = !p || !p.connected || p.hide > 0 || p.jailed || p.caughtUntil > 0 || hockeyOn(this);
      if (gone || Math.hypot(p.state.x - pig.x, p.state.z - pig.z) > PIG.leash) pig.holders.splice(i, 1);
    }
    const carried = pig.holders.length >= PIG.lift;
    if (carried) {
      let x = 0;
      let y = Infinity;
      let z = 0;
      for (const id of pig.holders) {
        const s = this.players.get(id)!.state;
        x += s.x;
        z += s.z;
        y = Math.min(y, s.y);
      }
      pig.x = x / pig.holders.length;
      pig.z = z / pig.holders.length;
      pig.y = y + PIG.carryHeight;
    }
    if (carried !== (pig.mode === PigMode.Held)) {
      pig.mode = carried ? PigMode.Held : PigMode.Resting;
      if (!carried) pig.y = 0;
      this.pigNews.push({ kind: carried ? "up" : "down", by: [...pig.holders] });
    }
  }

  /** What has happened in the hunt since the last call. */
  takeNews(): HuntNews[] {
    const out = this.news;
    this.news = [];
    return out;
  }

  private onTeam(team: number): SimPlayer[] {
    return [...this.players.values()].filter((p) => p.team === team);
  }

  private leaveHiding(p: SimPlayer): void {
    if (!p.hide) return;
    p.hide = 0;
    this.put(p, p.exit.x, p.exit.y, p.exit.z);
  }

  private put(p: SimPlayer, x: number, y: number, z: number): void {
    p.state = { x, y, z, vy: 0, grounded: true };
  }

  /** Stand a player at their place in the yard where man hunt starts. */
  private toStart(p: SimPlayer): void {
    const s = this.world.hunt!.starts[p.slot]!;
    p.hide = 0;
    p.jailed = false;
    p.snow = SnowState.None;
    p.dazedUntil = 0;
    p.nextTagTick = 0;
    p.yaw = s.yaw;
    this.put(p, s.x, 0, s.z);
  }

  private startCount(seekers: number): void {
    this.seekers = seekers;
    for (const p of this.players.values()) this.toStart(p);
    this.phase = FightPhase.Countdown;
    this.phaseEndTick = this.tick + HUNT.countTicks;
  }

  private jail(p: SimPlayer, by: SimPlayer, kind: "tag" | "found"): void {
    const cell = this.world.hunt!.starts[p.slot]!;
    p.hide = 0;
    p.jailed = true;
    p.snow = SnowState.None;
    this.put(p, cell.x, 0, cell.z);
    this.news.push({ kind, by: by.id, target: p.id });
  }

  private stepHunt(): void {
    if (this.busy && (this.onTeam(0).length === 0 || this.onTeam(1).length === 0)) {
      for (const p of this.players.values()) p.jailed = false;
      this.phase = FightPhase.Idle;
      this.phaseEndTick = 0;
      this.news.push({ kind: "off", by: "" });
      return;
    }
    if (this.phase === FightPhase.Playing) {
      this.tagAndFree();
      const hiders = this.onTeam(1 - this.seekers);
      const caught = hiders.filter((p) => p.jailed).length;
      if (caught < hiders.length && this.tick < this.phaseEndTick) return;
      // Stamp the time, score whoever is still free, let everyone go, and swap sides or show who won.
      this.huntTicks[this.seekers] = HUNT.roundTicks - Math.max(0, this.phaseEndTick - this.tick);
      this.huntPoints[1 - this.seekers] = (hiders.length - caught) * HUNT.pointsPerFree;
      for (const p of hiders) p.jailed = false;
      this.phase = this.huntRound === 1 ? FightPhase.Flip : FightPhase.Over;
      this.phaseEndTick = this.tick + (this.huntRound === 1 ? HUNT.flipTicks : HUNT.resultsTicks);
      return;
    }
    if (this.phase === FightPhase.Idle || this.tick < this.phaseEndTick) return;
    if (this.phase === FightPhase.Countdown) {
      this.phase = FightPhase.Playing;
      this.phaseEndTick = this.tick + HUNT.roundTicks;
    } else if (this.phase === FightPhase.Flip) {
      this.huntRound = 2;
      this.startCount(1 - this.seekers);
    } else {
      this.phase = FightPhase.Idle;
      this.phaseEndTick = 0;
    }
  }

  /**
   * Seekers tag anyone in the open they can touch. Then a hider who has got into the yard, and can touch a
   * prisoner, frees them all. In that order: a guard who is there first wins. Reaching over the fence does not count.
   */
  private tagAndFree(): void {
    const touching = (a: SimPlayer, b: SimPlayer) =>
      Math.hypot(a.state.x - b.state.x, a.state.z - b.state.z) < HUNT.reach && Math.abs(a.state.y - b.state.y) < HUNT.reachUp;
    const hiders = this.onTeam(1 - this.seekers);
    for (const s of this.onTeam(this.seekers)) {
      if (this.tick < s.nextTagTick || this.tick < s.dazedUntil) continue;
      const near = hiders.find((h) => !h.jailed && !h.hide && touching(s, h));
      if (!near) continue;
      s.nextTagTick = this.tick + HUNT.tagCooldownTicks;
      this.jail(near, s, "tag");
    }
    const caught = hiders.filter((h) => h.jailed);
    const { yard } = this.world.hunt!;
    const rescuer = hiders.find((h) => !h.jailed && !h.hide && inRect(yard, h.state.x, h.state.z) && caught.some((c) => touching(h, c)));
    if (!rescuer) return;
    for (const c of caught) c.jailed = false;
    this.news.push({ kind: "free", by: rescuer.id, count: caught.length });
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
    const struck = this.players.get(target);
    // A good shot knocks a kid out of a tree.
    if (struck) this.leaveHiding(struck);
    if (this.hunt) {
      // No points in a man hunt, but someone shaking off a hit cannot tag anyone.
      if (struck && this.phase === FightPhase.Playing && this.players.get(by)?.team !== struck.team) {
        struck.dazedUntil = this.tick + FIGHT.dazedTicks;
        struck.snow = SnowState.None;
      }
      return undefined;
    }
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
    if (this.hockey) this.stepHockey();
    else if (this.hunt) this.stepHunt();
    else this.stepFight();

    for (const p of this.players.values()) this.stepPlayer(p);
    this.stepPig();
    this.stepDrivers();

    for (const v of this.traffic) stepVehicle(v, this.playerPositions(), this.traffic, DT);

    this.plows.forEach((p,i) => ageTrack(p,this.tracks[i]!,this.tick));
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
          if (!plow) this.provoke(other ? n + 1 : 0, sb.owner);
        }
        if (hit.kind === "player" && hit.target.startsWith("driver-")) {
          const index = Number(hit.target.slice(7))-1;
          const driver = this.drivers[index];
          // A rider braces for throws from the kid in their sights. A friend can intervene.
          const braced = this.vehicles[index-1]?.kind === "snowmobile" && driver?.target === sb.owner;
          if (driver && !braced) this.pelt(driver, sb.owner);
        }
        if (hit.kind === "object") {
          if (this.walls.has(hit.target)) this.recordWallHit(hit.x, hit.y, hit.z);
          const tree = boxesAt(this.world,hit.x,hit.z).find(b=>b.id===hit.target && b.kind==="tree" && b.variant!=="bare");
          if (tree) for (const [i,d] of this.drivers.entries()) {
            if (d.mode!==DriverMode.Chasing || this.vehicles[i-1]?.kind==="snowmobile" && d.target===sb.owner) continue;
            if (Math.hypot(d.state.x-tree.x,d.state.z-tree.z)<1.55) this.pelt(d,sb.owner);
          }
        }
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
    const area = playArea(this.world, this, p);
    const pace = playPace(this, p, this.ball.carrier === p.id) * pigPace(this.pig, p.id);
    while (p.budget >= 1 && p.queue.length > 0) {
      last = p.queue.shift()!;
      // Someone hiding stays put until they ask to come out.
      if (!p.hide) stepPlayer(p.state, p.caughtUntil ? stood(last) : last, this.world, DT, area, pace, this.plows);
      p.lastSeq = last.seq;
      p.yaw = last.yaw;
      p.budget -= 1;
    }
    if (last) {
      p.starve = 0;
    } else if (++p.starve > INPUT.starveGraceTicks && !p.hide) {
      // No input for a while (tab hidden, connection dropped): stand still, but keep falling.
      stepPlayer(p.state, { seq: 0, mx: 0, mz: 0, yaw: p.yaw, jump: false, sprint: false }, this.world, DT, area);
    }

    if (p.hide) p.anim = Anim.Idle;
    else if (p.state.climbing) p.anim = Anim.Climb;
    else if (!p.state.grounded) p.anim = Anim.Air;
    else if (last && !p.caughtUntil && (last.mx !== 0 || last.mz !== 0)) p.anim = last.sprint ? Anim.Run : Anim.Walk;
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

  /** Local guest NPCs participate only in snowball collision. */
  visitors: readonly { id: string; x: number; y: number; z: number }[] = [];

  private playerTargets(): { treeId?: string; ducking?: boolean; id: string; x: number; y: number; z: number }[] {
    const out = [];
    for (const p of this.players.values()) {
      // Nobody can be hit inside a trash can or a bush: the can or the bush is.
      const spot = p.hide ? hideSpots(this.world)[p.hide - 1] : undefined;
      if (spot?.kind === "trashcan" || spot?.kind === "bush") continue;
      out.push({ id: p.id, x: p.state.x, y: p.state.y, z: p.state.z, ducking: p.ducking,
        treeId: spot?.kind === "tree" ? spot.box.id : undefined });
    }
    for (const guest of this.visitors) out.push(guest);
    // A driver on foot can be hit as well.
    for (const [i, d] of this.drivers.entries()) if (driverOut(d)) out.push({ id: `driver-${i + 1}`, x: d.state.x, y: d.state.y, z: d.state.z });
    return out;
  }

  // ------------------------------------------------------------ angry drivers

  /** What the drivers have done since the last call. */
  takeDriverNews(): DriverNews[] {
    const out = this.driverNews;
    this.driverNews = [];
    return out;
  }

  /** Drivers stay in their seats while a man hunt or a hockey game is on. */
  private get driversOn(): boolean {
    return !huntOn(this) && !hockeyOn(this);
  }

  private vehicleOf(i: number): { state: CarSimState; halfWidth: number } {
    const other = i > 0 ? this.vehicles[i - 1]! : undefined;
    return other ? { state: other.state, halfWidth: VEHICLES[other.kind].halfWidth } : { state: this.car, halfWidth: CAR.halfWidth };
  }

  /** Someone a driver could go after: here, and not already in a driver's hands. */
  private fairGame(id: string): SimPlayer | undefined {
    const p = this.players.get(id);
    return p && !p.caughtUntil ? p : undefined;
  }

  /** A snowball from `by` hit driver `i`'s vehicle. */
  private provoke(i: number, by: string): void {
    const d = this.drivers[i];
    if (!d || !this.driversOn || !this.fairGame(by)) return;
    if (d.mode === DriverMode.Inside) {
      d.mode = DriverMode.GettingOut;
      d.target = by;
      d.until = this.tick + DRIVER.getOutTicks;
    } else if (d.mode === DriverMode.Returning) {
      this.chase(i, d, by);
    }
  }

  /** A snowball from `by` hit a driver who is out on foot: it knocks him flat, and when he gets up it is them he wants. */
  private pelt(d: Driver, by: string): void {
    if (d.mode === DriverMode.Floored) return;
    d.mode = DriverMode.Floored;
    d.diveUntil = this.tick + DRIVER.knockTicks;
    if (this.fairGame(by)) d.target = by;
  }

  private chase(i: number, d: Driver, target: string): void {
    d.mode = DriverMode.Chasing;
    d.target = target;
    d.until = this.tick + DRIVER.chaseTicks;
    d.seenTick = this.tick;
    const p = this.players.get(target);
    if (p) [d.seenX, d.seenZ] = [p.state.x, p.state.z];
    d.stall = d.dodge = d.tries = 0;
    this.driverNews.push({ kind: "out", driver: i, target });
  }

  private goBack(d: Driver): void {
    d.mode = DriverMode.Returning;
    d.until = this.tick + DRIVER.returnTicks;
    d.stall = d.dodge = d.tries = 0;
  }

  private stepDrivers(): void {
    const on = this.driversOn;
    for (const p of this.players.values()) {
      if (!p.caughtUntil) continue;
      if (!on) p.caughtUntil = 0;
      else if (this.tick >= p.caughtUntil) {
        // Let go, and sent back to where they came in.
        const spawn = p.start;
        p.caughtUntil = 0;
        p.yaw = spawn.yaw;
        this.put(p, spawn.x, 0, spawn.z);
      }
    }
    for (const [i, d] of this.drivers.entries()) {
      if (d.mode === DriverMode.Inside) continue;
      const vehicle = this.vehicleOf(i);
      if (!on) {
        d.mode = DriverMode.Inside;
        d.target = "";
        continue;
      }
      // It waits for him.
      vehicle.state.startled = Math.max(vehicle.state.startled, 2);
      const door = doorOf(vehicle.state, vehicle.halfWidth);
      const target = this.players.get(d.target);

      if (d.mode === DriverMode.GettingOut) {
        if (vehicle.state.speed > 0.5) d.until = this.tick + DRIVER.getOutTicks;
        if (this.tick < d.until) continue;
        if (!this.fairGame(d.target)) {
          d.mode = DriverMode.Inside;
          continue;
        }
        d.state = { x: door.x, y: 0, z: door.z, vy: 0, grounded: true };
        this.chase(i, d, d.target);
      } else if (d.mode === DriverMode.Chasing) {
        if (!target || target.caughtUntil) {
          this.goBack(d);
          continue;
        }
        const t = target.state;
        if ((this.tick + i) % DRIVER.sightEvery === 0) {
          const spot = target.hide ? hideSpots(this.world)[target.hide - 1]!.kind : undefined;
          // Up a bare tree they can be seen; in anything else they cannot.
          if ((spot === undefined || spot === "tree") && clearSight(this.world, d.state.x, d.state.z, t.x, t.z, t.y + (target.ducking ? 0.85 : 1.3))) {
            d.seenTick = this.tick;
            d.seenX = t.x;
            d.seenZ = t.z;
          }
        }
        const lost = this.tick - d.seenTick > DRIVER.lostTicks;
        if (lost || this.tick >= d.until) {
          this.driverNews.push({ kind: lost ? "lost" : "quit", driver: i, target: d.target });
          this.goBack(d);
          continue;
        }
        const gap = Math.hypot(t.x - d.state.x, t.z - d.state.z);
        if (!target.hide && gap < DRIVER.tackleRange && Math.abs(t.y - d.state.y) < DRIVER.reachUp &&
            clearSight(this.world, d.state.x, d.state.z, t.x, t.z, t.y + 0.5)) {
          // Close enough: he throws himself at where they are.
          d.mode = DriverMode.Tackling;
          d.diveUntil = this.tick + DRIVER.tackleTicks;
          if (gap > 0.01) d.yaw = Math.atan2(-(t.x - d.state.x), -(t.z - d.state.z));
          continue;
        }
        const speed = this.vehicles[i-1]?.kind === "snowmobile" ? DRIVER.riderSpeed : DRIVER.speed;
        // Sprinters gain early, then tire. Other drivers keep a steady pace.
        const elapsed = this.tick - (d.until - DRIVER.chaseTicks);
        const pace = speed === DRIVER.riderSpeed || i % 2 === 0 ? 1 : elapsed < 3*TICK_RATE ? 1.035 : 0.92;
        runToward(d, d.seenX, d.seenZ, speed * pace, this.world);
      } else if (d.mode === DriverMode.Tackling) {
        if (!target || target.caughtUntil) {
          this.goBack(d);
          continue;
        }
        dive(d, this.world);
        const t = target.state;
        if (!target.hide && Math.hypot(t.x - d.state.x, t.z - d.state.z) < DRIVER.reach && Math.abs(t.y - d.state.y) < DRIVER.reachUp &&
            clearSight(this.world, d.state.x, d.state.z, t.x, t.z, t.y + 0.5)) this.grab(i, d, target);
        else if (this.tick >= d.diveUntil) {
          d.mode = DriverMode.Down;
          d.diveUntil = this.tick + DRIVER.downTicks;
        }
      } else if (d.mode === DriverMode.Floored) {
        if (this.tick < d.diveUntil) continue;
        // Up, and furious.
        if (this.fairGame(d.target)) this.chase(i, d, d.target);
        else this.goBack(d);
      } else if (d.mode === DriverMode.Down) {
        if (this.tick < d.diveUntil) continue;
        // Up again, and he saw which way they went.
        d.mode = DriverMode.Chasing;
        d.seenTick = this.tick;
        d.stall = d.dodge = d.tries = 0;
      } else if (d.mode === DriverMode.Scolding) {
        if (target) d.yaw = Math.atan2(-(target.state.x - d.state.x), -(target.state.z - d.state.z));
        if (this.tick >= d.until) this.goBack(d);
      } else {
        runToward(d, door.x, door.z, PLAYER.runSpeed, this.world);
        if (this.tick >= d.until || Math.hypot(door.x - d.state.x, door.z - d.state.z) < 0.9) {
          d.mode = DriverMode.Inside;
          d.target = "";
        }
      }
    }
  }

  private grab(i: number, d: Driver, p: SimPlayer): void {
    p.caughtUntil = this.tick + DRIVER.caughtTicks;
    p.snow = SnowState.None;
    if (this.phase === FightPhase.Playing && !this.hunt && !this.hockey) {
      p.score = Math.max(0, p.score - DRIVER.penalty);
      if (this.teams) this.teamScores[p.team] = Math.max(0, this.teamScores[p.team]! - DRIVER.penalty);
    }
    d.mode = DriverMode.Scolding;
    d.until = this.tick + DRIVER.scoldTicks;
    this.driverNews.push({ kind: "caught", driver: i, target: p.id });
  }
}

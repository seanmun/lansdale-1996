import { schema, t, type SchemaType } from "@colyseus/schema";

/** Replicated room state. Only what clients need to draw the world. */
export const PlayerState = schema(
  {
    name: t.string(),
    character: t.string(),
    slot: t.uint8(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    yaw: t.float32(),
    /** Vertical speed and grounded flag let the owning client replay its own inputs exactly. */
    vy: t.float32(),
    grounded: t.boolean(),
    anim: t.uint8(),
    snow: t.uint8(),
    /** Last input sequence number the server applied for this player. */
    seq: t.uint32(),
    connected: t.boolean(),
    /** Side in a team fight: an index into TEAMS. */
    team: t.uint8(),
    /** Hits landed in the current snowball fight, or the last one. */
    score: t.uint16(),
    /** Shaking off a hit until this tick. */
    dazedUntil: t.uint32(),
    /** The hiding place they are in (an index into hideSpots, plus one), or 0. */
    hide: t.uint16(),
    /** Caught, in a man hunt. */
    jailed: t.boolean(),
    /** A driver has hold of them until this tick, or 0. */
    caughtUntil: t.uint32(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const CarState = schema(
  {
    x: t.float32(),
    z: t.float32(),
    yaw: t.float32(),
    speed: t.float32(),
    mode: t.uint8(),
  },
  "CarState",
);
export type CarState = SchemaType<typeof CarState>;

/** A snow plow. `odo` is the meters it has driven, which tells clients how much street behind it is cleared. */
export const PlowState = schema(
  {
    x: t.float32(),
    z: t.float32(),
    yaw: t.float32(),
    speed: t.float32(),
    mode: t.uint8(),
    odo: t.float64(),
    dryUntil: t.float64(),
    coveredUntil: t.float64(),
  },
  "PlowState",
);
export type PlowState = SchemaType<typeof PlowState>;

/** A live projectile. Immutable once added: clients compute the arc from these values. */
export const SnowballState = schema(
  {
    owner: t.string(),
    ox: t.float32(),
    oy: t.float32(),
    oz: t.float32(),
    vx: t.float32(),
    vy: t.float32(),
    vz: t.float32(),
    spawnTick: t.uint32(),
  },
  "SnowballState",
);
export type SnowballState = SchemaType<typeof SnowballState>;

/** Where a snowball struck a wall. Clients work out which window, if any, that broke. */
export const WallHitState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    tick: t.uint32(),
  },
  "WallHitState",
);
export type WallHitState = SchemaType<typeof WallHitState>;

/** The hockey ball. While `carrier` names a player it is on their stick, and x and z follow them. */
export const BallState = schema(
  {
    x: t.float32(),
    z: t.float32(),
    carrier: t.string(),
  },
  "BallState",
);
export type BallState = SchemaType<typeof BallState>;

/** A driver. Inside his vehicle (see DriverMode) the rest means nothing. */
export const DriverState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    yaw: t.float32(),
    mode: t.uint8(),
    target: t.string(),
  },
  "DriverState",
);
export type DriverState = SchemaType<typeof DriverState>;

/** The ceramic pig. `holders` is the ids of everyone with a hand on it, joined by commas. */
export const PigState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    mode: t.uint8(),
    holders: t.string(),
    holeX: t.float32(),
    holeZ: t.float32(),
  },
  "PigState",
);
export type PigState = SchemaType<typeof PigState>;

export const GameState = schema(
  {
    tick: t.uint32(),
    worldId: t.string(),
    protocolVersion: t.uint16(),
    players: t.map(PlayerState),
    car: CarState,
    plows: t.array(PlowState),
    /** Pickups, Jeeps and snowmobiles, in the order of the shared traffic plan. */
    traffic: t.array(CarState),
    /** The car's driver, then one for each of `traffic`. */
    drivers: t.array(DriverState),
    snowballs: t.map(SnowballState),
    /** Oldest first, capped at WINDOWS.maxHits. */
    wallHits: t.array(WallHitState),
    /** The snowball fight: one of FightPhase, and the tick the current phase ends. */
    phase: t.uint8(),
    phaseEndTick: t.uint32(),
    /** Whether the fight is Red against Blue, and each side's hits. */
    teams: t.boolean(),
    redScore: t.uint16(),
    blueScore: t.uint16(),
    /** Whether the game is a man hunt, which team is seeking, and each team's ticks as seekers and points as hiders. */
    hunt: t.boolean(),
    seekers: t.uint8(),
    redTicks: t.uint16(),
    blueTicks: t.uint16(),
    redPoints: t.uint16(),
    bluePoints: t.uint16(),
    /** Whether the game is street hockey (goals are the team scores), and its ball. */
    hockey: t.boolean(),
    rink: t.uint8(),
    ball: BallState,
    pig: PigState,
  },
  "GameState",
);
export type GameState = SchemaType<typeof GameState>;

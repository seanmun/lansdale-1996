/** Bump when the wire protocol or simulation rules change incompatibly. */
export const PROTOCOL_VERSION = 1;
export const ROOM_NAME = "lansdale";
export const MAX_PLAYERS = 4;

/** Server simulation rate. Clients predict at the same fixed step. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
/** State patch interval (20 Hz). */
export const PATCH_RATE_MS = 50;
/** Remote entities are rendered this far in the past so there are always two snapshots to blend. */
export const INTERP_DELAY_MS = 100;

/** Units are meters, seconds, radians. Y is up. */
export const PLAYER = {
  radius: 0.4,
  height: 1.7,
  walkSpeed: 4.5,
  runSpeed: 7.5,
  jumpSpeed: 7,
  gravity: 22,
} as const;

export const SNOW = {
  /** Ticks to pack one snowball (0.8 s). */
  collectTicks: 24,
  /** Moving further than this from where packing started cancels it. */
  collectLeash: 1.5,
  throwSpeed: 19,
  throwCooldownTicks: 10,
  /** Snowballs that hit nothing are removed after this long (5 s). */
  lifetimeTicks: 150,
  radius: 0.12,
  gravity: 14,
  /** Hard cap on live projectiles in a room. */
  maxActive: 32,
  minPitch: -1.2,
  maxPitch: 1.3,
} as const;

export const CAR = {
  halfWidth: 0.9,
  halfHeight: 0.7,
  halfLength: 2.1,
  cruiseSpeed: 8,
  accel: 5,
  brake: 14,
  /** Ticks the driver stays stopped after being hit (2 s). */
  startledTicks: 60,
  /** The car brakes for a player this far ahead... */
  yieldAhead: 8,
  /** ...and this far to either side of its path. */
  yieldSide: 1.7,
} as const;

/** Server input handling. */
export const INPUT = {
  /** Inputs a player may bank; lets a short network burst catch up without speeding. */
  burst: 4,
  /** Budget earned per tick. 10% over real time absorbs client/server clock drift. */
  budgetPerTick: 1.1,
  maxQueue: 20,
  /** Ticks without input before the server simulates the player as standing still. */
  starveGraceTicks: 10,
} as const;

export const SnowState = { None: 0, Collecting: 1, Holding: 2 } as const;
export const Anim = { Idle: 0, Walk: 1, Run: 2, Air: 3 } as const;
export const CarMode = { Driving: 0, Yielding: 1, Startled: 2 } as const;

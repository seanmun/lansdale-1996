/** Bump when the wire protocol or simulation rules change incompatibly. */
export const PROTOCOL_VERSION = 39;
export const ROOM_NAME = "lansdale";
export const MAX_PLAYERS = 10;

/** The kids a player can be. The id names the model file; the first is the default. */
export const CHARACTERS = [
  { id: "sean", name: "Sean" },
  { id: "patrick", name: "Patrick" },
  { id: "tom", name: "Tom" },
  { id: "matt", name: "Matt" },
  { id: "anthony", name: "Anthony" },
  { id: "kevin", name: "Kevin" },
  { id: "tommy", name: "Tommy" },
  { id: "jason", name: "Jason" },
  { id: "lisa", name: "Lisa" },
  { id: "hanna", name: "Hanna" },
  { id: "gerry", name: "Gerry" },
  { id: "sam", name: "Sam" },
] as const;
/** Anthony's little brothers and Patrick stand shorter and Jason and Hanna are the tallest. Looks only: every player has the same hit box. */
export const CHARACTER_SIZE: Record<string, number> = { kevin: 0.92, tommy: 0.85, jason: 1.08, hanna: 1.08, patrick: 0.92 };
export type CharacterId = (typeof CHARACTERS)[number]["id"];
export const DEFAULT_CHARACTER: CharacterId = CHARACTERS[0].id;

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
  /** Holding jump while pushing against something climbs it at this speed... */
  climbSpeed: 2.6,
  /** ...if its top is no more than this far above the feet: a fence, a shed, a porch. Not a house. */
  climbReach: 2.3,
} as const;

export const SNOW = {
  /** Ticks to pack one snowball (0.8 s). */
  collectTicks: 24,
  /** Moving further than this from where packing started cancels it. */
  collectLeash: 1.5,
  /** Speed of a throw at full power, and of a quick tap. Holding the throw button winds up from one to the other. */
  throwSpeed: 19,
  tapSpeed: 9,
  /** Seconds of holding to reach full power. */
  chargeSeconds: 0.8,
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

/** Snowballs break windows. The room remembers where walls were hit; each client works out which panes that broke. */
export const WINDOWS = {
  /** Wall hits a room remembers. Past this the oldest is forgotten, and its window is whole again. */
  maxHits: 600,
  /** A hit this close to one already remembered adds nothing new. */
  mergeRadius: 0.3,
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

/** Snow plows: dump trucks that tour the town's streets, clearing a lane as they go. */
export const PLOW = {
  count: 3,
  halfWidth: 1.3,
  halfHeight: 1.45,
  halfLength: 3.4,
  cruiseSpeed: 5.5,
  accel: 2.5,
  brake: 9,
  startledTicks: 45,
  yieldAhead: 9,
  yieldSide: 2.1,
  /** Meters of street that stay cleared behind a plow before the snow covers them again. */
  trail: 700,
  /** The far end of that stretch snows over gradually, across this many meters. */
  fade: 160,
  /** Width of the cleared lane. */
  blade: 3.1,
} as const;

/** How one kind of vehicle is sized and driven. */
export interface VehicleSpec {
  halfWidth: number;
  halfHeight: number;
  halfLength: number;
  cruiseSpeed: number;
  accel: number;
  brake: number;
  yieldAhead: number;
  yieldSide: number;
}

/**
 * The rest of the traffic: neighbours out in what can get through the snow. Each kind's size and
 * driving, and how long its driver stays stopped after a snowball.
 */
export const VEHICLES = {
  pickup: { halfWidth: 1, halfHeight: 0.95, halfLength: 2.7, cruiseSpeed: 7, accel: 4, brake: 12, yieldAhead: 8, yieldSide: 1.8, startledTicks: 60 },
  jeep: { halfWidth: 0.9, halfHeight: 0.95, halfLength: 2, cruiseSpeed: 8, accel: 5, brake: 13, yieldAhead: 8, yieldSide: 1.7, startledTicks: 60 },
  snowmobile: { halfWidth: 0.6, halfHeight: 0.75, halfLength: 1.5, cruiseSpeed: 10.5, accel: 7, brake: 14, yieldAhead: 9, yieldSide: 1.4, startledTicks: 45 },
} as const;
export type VehicleKind = keyof typeof VEHICLES;

/** Who is out driving, in order. Each takes the next of the town's traffic loops, spread out along it. */
export const TRAFFIC_FLEET: readonly VehicleKind[] = ["pickup", "jeep", "snowmobile", "jeep", "pickup", "snowmobile", "pickup", "snowmobile", "jeep"];

/** Vehicles keep at least this much road between them. */
export const TRAFFIC_GAP = 2.5;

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

/** The snowball fight: a timed free-for-all any player in a room can start. One point per hit. */
export const FIGHT = {
  /** Players it takes to start one. */
  minPlayers: 2,
  /** "3, 2, 1" before hits count (3 s). */
  countdownTicks: 90,
  /** Length of a round (5 min). */
  roundTicks: 9000,
  /** The final scores stay up this long before the room goes back to free play (20 s). */
  resultsTicks: 600,
  /**
   * A hit knocks the snowball out of your hands, and for this long (1.5 s) you cannot pack another
   * or be scored on again.
   */
  dazedTicks: 45,
} as const;
/**
 * Man hunt: one team counts in the back yard while the other hides, then goes after them. The
 * caught are kept in that yard until a free teammate gets in and touches one of them. The hiders
 * score for everyone still free when time runs out, so it pays to go back for the others. Then the
 * teams swap.
 */
export const HUNT = {
  minPlayers: 2,
  /** The seekers count this long (2 min). */
  countTicks: 3600,
  /** A hunt nobody has finished is stopped here (10 min). */
  roundTicks: 18000,
  /** What the hiding team scores for each of them still free at that point. */
  pointsPerFree: 100,
  /** The time stays up this long before the teams swap (10 s). */
  flipTicks: 300,
  resultsTicks: 900,
  /** A hand reaches this far, to tag someone or to free them (between the middles of two players). */
  reach: 1.15,
  /** ...and this far up or down. */
  reachUp: 1.4,
  /** Seekers walk and run this much faster than hiders during the hunt, so a chase on open ground ends. */
  seekerPace: 1.15,
  /** One hand, one kid: a seeker waits this long (1 s) between tags, or between places searched. */
  tagCooldownTicks: 30,
  /** How close to the side of a hiding place you have to be to get in, or to look in it. */
  hideReach: 1.1,
} as const;
/**
 * Street hockey: Red against Blue with a ball and no goalies. Run into a loose ball to take it on your
 * stick, touch a carried one to steal it, and get in the way of a hard shot to block it.
 */
export const HOCKEY = {
  minPlayers: 2,
  /** "3, 2, 1" before the first face-off (3 s), and the wait after each goal (2.5 s). */
  countdownTicks: 90,
  faceoffTicks: 75,
  /** Playing time (5 min); the clock stops between a goal and the face-off. */
  roundTicks: 9000,
  /** The first team to this many goals wins there and then. */
  goalsToWin: 5,
  resultsTicks: 600,
  ballRadius: 0.12,
  /** A loose ball this close to the middle of a player goes onto their stick... */
  stickReach: 1,
  /** ...unless it is moving faster than this, when all a body can do is block it. */
  controlSpeed: 12,
  /** How much of its speed a blocked shot keeps. */
  block: 0.35,
  /** How far in front of the carrier the ball sits, and how far to their right, where the blade of the stick is. */
  carry: 0.8,
  carrySide: 0.3,
  /** Touching a carried ball from this close takes it. */
  stealReach: 0.8,
  /** Whoever has the ball is a little slower, so a defender can catch them. */
  carrierPace: 0.9,
  /** Speed of a tap and of a shot wound all the way up. */
  tapSpeed: 8,
  shotSpeed: 21,
  /** The ball slows by this much every second (m/s), and keeps this much of its speed off a wall. */
  friction: 6,
  bounce: 0.6,
  /** Nobody can take the ball off you for this long after you get it (0.67 s)... */
  protectTicks: 20,
  /** ...and you cannot touch it for this long after losing it (1 s), or after shooting (0.4 s). */
  lostTicks: 30,
  shotTicks: 12,
  /** At a face-off each team waits this far back from the ball. */
  faceoffGap: 2,
} as const;
/** The ceramic pig by the pool: too heavy for one. */
export const PIG = {
  /** How close you have to be to get a hand on it, and how far you can stray before you lose your grip. */
  reach: 1.7,
  leash: 2.4,
  /** How many it takes to get it off the ground, and how many can get a hand on it. */
  lift: 2,
  hands: 4,
  /** Carrying it is slow going. */
  pace: 0.45,
  /** How high it is carried, and how hard it is heaved: forward and up (m/s). It lands about three meters off. */
  carryHeight: 0.7,
  heave: 5.5,
  heaveUp: 4.5,
  /** Once it is through the ice it stays at the bottom this long (45 s), then it is back where it started and the pool has frozen over. */
  sunkTicks: 1350,
} as const;
/** The sides in a team fight. A player's `team` is an index into this. */
export const TEAMS = [
  { name: "Red", color: "#d64545" },
  { name: "Blue", color: "#3b7dd8" },
] as const;
/** Where a room's game stands, a snowball fight or a man hunt. Flip is a man hunt between its two rounds. */
export const FightPhase = { Idle: 0, Countdown: 1, Playing: 2, Over: 3, Flip: 4 } as const;

export const SnowState = { None: 0, Collecting: 1, Holding: 2 } as const;
export const Anim = { Idle: 0, Walk: 1, Run: 2, Air: 3, Climb: 4 } as const;
export const CarMode = { Driving: 0, Yielding: 1, Startled: 2 } as const;

/**
 * Angry drivers. A snowball on a car, a pickup, a Jeep or a snowmobile brings its driver out after
 * whoever threw it. Not the plows, and not while a man hunt or a hockey game is on.
 */
export const DRIVER = {
  /** Once the vehicle has stopped he takes this long to get out (0.7 s). */
  getOutTicks: 20,
  /** A kid runs at 7.5: he never gains on one who keeps running. He gets you when you stop, turn back or run into something. */
  speed: 7.2,
  // Riders can close on a sprinting kid. A friend can knock them down.
  riderSpeed: 8.9,
  /** He does not give up easily: he chases for this long (75 s)... */
  chaseTicks: 2250,
  /** ...or until he has not seen the kid for this long (12 s): round a corner, or in a can, a bush or an evergreen. */
  lostTicks: 360,
  /** Closer than this (between middles) he dives: this fast, for this long (0.3 s, about 3.3 m). */
  tackleRange: 2.5,
  tackleSpeed: 11,
  tackleTicks: 9,
  /** A dive that misses leaves him face down in the snow for this long (1.5 s) before he is up and after you again. */
  downTicks: 45,
  /** A snowball knocks him flat on his back for this long (10 s). When he gets up it is whoever threw it he wants. */
  knockTicks: 300,
  /** How close the dive has to get to bring someone down (between their middles), and how far up or down. */
  reach: 1.05,
  reachUp: 1,
  /** He stands over them this long (2.5 s) to say his piece, then goes back to his vehicle; if he is not there in this long (25 s), he is anyway. */
  scoldTicks: 75,
  returnTicks: 750,
  /** Someone caught is out for this long (15 s), then put back where they started. In a snowball fight it costs this many points. */
  caughtTicks: 450,
  penalty: 2,
  height: 1.85,
  /** He looks for the kid every this many ticks. */
  sightEvery: 5,
} as const;
/** Scolding: he has caught someone and is telling them off. */
/** Tackling: in the air, diving at the kid. Down: missed, and flat in the snow. */
/** Floored: hit by a snowball, and flat on his back. */
export const DriverMode = { Inside: 0, GettingOut: 1, Chasing: 2, Scolding: 3, Returning: 4, Tackling: 5, Down: 6, Floored: 7 } as const;

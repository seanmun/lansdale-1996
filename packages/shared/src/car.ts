import { alleyAt } from "./alley";
import { fairviewField } from "./sled";
import { pileHeight } from "./pileSurface";
import { TICK_RATE, CAR, CarMode, PLAYER, PLOW, TRAFFIC_FLEET, TRAFFIC_GAP, VEHICLES, type VehicleKind, type VehicleSpec } from "./constants";
import { groundAt, boxesAt } from "./spatial";
import { inRect, isOnSnow, isOnStreet, type WorldBox, type WorldManifest } from "./world";

export interface PlowTrack {
  odo: number;
  dryUntil?: number;
  coveredUntil?: number;
}

// Oldest odometer positions still under fresh asphalt and partial snow.
// Interpolate five-second samples so even a stopped truck loses its trail.
export function ageTrack(track: PlowTrack, samples: number[], tick: number) {
  const interval = 5 * TICK_RATE;
  const fraction = (tick % interval) / interval;
  if (!fraction) {
    samples.unshift(track.odo);
    samples.length = Math.min(25, samples.length);
  }
  const past = (n: number) => (samples[n] ?? 0) * (1-fraction) + (samples[n-1] ?? 0) * fraction;
  track.dryUntil = past(6);
  track.coveredUntil = past(24);
}

export function trailBands(p: PlowTrack) {
  const dry = Math.min(p.odo, p.dryUntil === undefined ? PLOW.trail-PLOW.fade : p.odo-p.dryUntil);
  const length = Math.min(p.odo, p.coveredUntil === undefined ? PLOW.trail : p.odo-p.coveredUntil);
  return { dry, length };
}

export interface CarSimState extends PlowTrack {
  x: number;
  z: number;
  /** Same convention as players: yaw 0 faces -Z. */
  yaw: number;
  speed: number;
  /** Index of the waypoint being driven toward. */
  wp: number;
  mode: number;
  /** Ticks left in the Startled mode. */
  startled: number;
  /** Meters driven since the start. */
  odo: number;
}

type Route = readonly { x: number; z: number }[];

/** A vehicle standing at waypoint `from` of a route, pointed at the next one. */
export function createVehicle(route: Route, from = 0): CarSimState {
  const a = route[from % route.length]!;
  const wp = (from + 1) % route.length;
  const b = route[wp]!;
  return { x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), speed: 0, wp, mode: CarMode.Driving, startled: 0, odo: 0 };
}

export function createCar(world: WorldManifest): CarSimState {
  return createVehicle(world.carRoute);
}

/** Distance along a closed route from its first waypoint to each waypoint, and the length of the whole loop. */
export function routeLengths(route: Route): { at: number[]; total: number } {
  const at = [0];
  for (let i = 1; i < route.length; i++) at.push(at[i - 1]! + Math.hypot(route[i]!.x - route[i - 1]!.x, route[i]!.z - route[i - 1]!.z));
  const last = route[route.length - 1]!;
  return { at, total: at[at.length - 1]! + Math.hypot(route[0]!.x - last.x, route[0]!.z - last.z) };
}

/** The waypoints the plows start from: spread evenly round the route. The same on server and client. */
export function plowStarts(world: WorldManifest): number[] {
  const route = world.plowRoute;
  if (!route || route.length < 2) return [];
  const { at, total } = routeLengths(route);
  const out: number[] = [];
  for (let i = 0; i < PLOW.count; i++) {
    const want = (total * i) / PLOW.count;
    let wp = at.findIndex((d) => d >= want);
    if (wp < 0) wp = 0;
    if (!out.includes(wp)) out.push(wp);
  }
  return out;
}

export function createPlows(world: WorldManifest): CarSimState[] {
  return plowStarts(world).map((wp) => createVehicle(world.plowRoute!, wp));
}

/** Vehicles start at least this far from one another. */
const START_APART = 30;

/** One of the neighbours' vehicles: what it is, which loop it drives and the waypoint it starts from. */
export interface TrafficPlan {
  kind: VehicleKind;
  route: Route;
  start: number;
}

/**
 * The traffic besides the car and the plows. The same on server and client, so only positions
 * need sending: the nth vehicle is always the same kind.
 */
export function trafficPlan(world: WorldManifest): TrafficPlan[] {
  const routes = (world.trafficRoutes ?? []).filter((r) => r.length >= 2);
  if (!routes.length) return [];
  const lengths = routes.map(routeLengths);
  const perRoute = Math.ceil(TRAFFIC_FLEET.length / routes.length);
  // Nobody starts on top of a plow, the car or each other: the loops share their streets.
  const taken = [world.carRoute[0]!, ...plowStarts(world).map((wp) => world.plowRoute![wp]!)];
  return TRAFFIC_FLEET.map((kind, i) => {
    const r = i % routes.length;
    const route = routes[r]!;
    const { at, total } = lengths[r]!;
    // Spread along the loop, and offset from one loop to the next.
    const want = (total * (Math.floor(i / routes.length) + (r + 0.5) / (routes.length + 1))) / perRoute;
    let start = Math.max(0, at.findIndex((d) => d >= want % total));
    const clear = (wp: number) => taken.every((t) => Math.hypot(t.x - route[wp]!.x, t.z - route[wp]!.z) > START_APART);
    for (let tries = 0; tries < route.length && !clear(start); tries++) start = (start + 1) % route.length;
    taken.push(route[start]!);
    return { kind, route, start };
  });
}

export function createTraffic(world: WorldManifest): { kind: VehicleKind; state: CarSimState; spec: VehicleSpec; route: Route }[] {
  return trafficPlan(world).map((p) => ({ kind: p.kind, state: createVehicle(p.route, p.start), spec: VEHICLES[p.kind], route: p.route }));
}

const plowRoutes = new WeakMap<WorldManifest, { at: number[]; total: number; starts: number[] }>();

/** Depth in metres, from a scraped lane to fresh boot-deep powder. */
export const ROAD_DEPTH = 0.15;

export function roadSnowDepth(world: WorldManifest, plows: readonly PlowTrack[], x: number, z: number) {
  if (!plows.length || !world.plowRoute || !isOnStreet(world,x,z)) return 0;
  return ROAD_DEPTH * laneCover(world,plows,x,z);
}

// The rendered trail and gameplay use the same linear refill curve.
export function refill(behind: number, dry: number, length: number) {
  return behind <= dry ? 0 : Math.min(1,(behind-dry)/(length-dry));
}

export function isPlowed(world: WorldManifest, plows: readonly PlowTrack[], x: number, z: number): boolean {
  return laneCover(world,plows,x,z) < 0.5;
}

/** Where routes cross, use the pass that left the least snow. */
function laneCover(world: WorldManifest, plows: readonly PlowTrack[], x: number, z: number): number {
  let cover = 1;
  const route = world.plowRoute;
  if (!route || route.length < 2 || !plows.length) return cover;
  let info = plowRoutes.get(world);
  if (!info) plowRoutes.set(world, (info = { ...routeLengths(route), starts: plowStarts(world) }));
  const reach = (PLOW.blade / 2) ** 2;
  for (const [n, plow] of plows.entries()) {
    const start = info.starts[n];
    if (start === undefined) break;
    const {dry,length} = trailBands(plow);
    let left = length;
    const head = (info.at[start]! + plow.odo) % info.total;
    // The stretch of route the plow is on, then back along the route from there.
    let seg = 0;
    for (let lo = 0, hi = info.at.length - 1; lo <= hi; ) {
      const mid = (lo + hi) >> 1;
      if (info.at[mid]! <= head) (seg = mid), (lo = mid + 1);
      else hi = mid - 1;
    }
    let from = head - info.at[seg]!;
    while (left > 0) {
      const a = route[seg]!;
      const b = route[(seg + 1) % route.length]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > 1e-6 && from > 0) {
        const piece = Math.min(from, left);
        // Nearest point of the piece [from - piece, from] of a->b.
        const t = Math.max(from - piece, Math.min(from, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / len));
        const dx = a.x + ((b.x - a.x) * t) / len - x;
        const dz = a.z + ((b.z - a.z) * t) / len - z;
        if (dx * dx + dz * dz < reach) {
          const behind = length - left + from - t;
          cover = Math.min(cover,refill(behind,dry,length));
          if (cover === 0) return 0;
          break; // Older visits from this truck cannot improve the result.
        }
        left -= piece;
      }
      seg = (seg + route.length - 1) % route.length;
      const p = route[seg]!;
      const q = route[(seg + 1) % route.length]!;
      from = Math.hypot(q.x - p.x, q.z - p.z);
    }
  }
  return cover;
}

/** A heap of plowed or shovelled snow: enough of it to pack from while standing next to it. */
const isHeap = (b: WorldBox) => b.id!==fairviewField.id && (b.variant === "snowpile" || b.id.startsWith("snow-"));
/** Things with snow lying on top of them: a heap, a banked-up yard, a shed roof, a bush. */
const isSnowy = (b: WorldBox) =>
  isHeap(b) || b.variant === "yard" || (b.variant?.startsWith("shed") ?? false) || b.variant === "bush" || b.variant === "bigbush" || b.variant === "hidebush";
/** How far from the side of a heap you can be and still scoop snow off it. */
const HEAP_REACH = 0.6;

export function settledSnow(tick:number) {
  return Math.min(1,Math.max(0,tick/(300*TICK_RATE)));
}

export function snowyWalk(world:WorldManifest,x:number,z:number,tick:number) {
  return settledSnow(tick)>=0.6 && !isOnStreet(world,x,z) &&
    groundAt(world,x,z).some(r=>inRect(r,x,z) && (("frontWalk" in r && r.frontWalk) ||
      ("color" in r && r.color==="#a8afb5") || world.sidewalks.includes(r)));
}

/**
 * Snow that can be packed by someone whose feet are at height `y`: deep snow anywhere, the thin layer on a
 * street no plow has cleared, the top of anything snow has piled up on, or a heap within arm's reach.
 */
export function canPackAt(world: WorldManifest, plows: readonly PlowTrack[], x: number, z: number, y = 0, tick = 0): boolean {
  const near = boxesAt(world, x, z);
  for (const b of near) {
    // The block footprint also contains cleared paths. Only its surface is packable.
    if (b.id===fairviewField.id) {
      const height=pileHeight(b,x,z);
      if(height>0 && Math.abs(y-height)<0.06) return true;
      continue;
    }
    if (!isHeap(b) || y < b.y - b.hy - 0.3) continue;
    if (b.variant === "snowpile" && y > 0 && Math.abs(y - pileHeight(b, x, z)) < 0.06) return true;
    if (y > b.y + b.hy) continue;
    const reach = PLAYER.radius + HEAP_REACH;
    if (Math.hypot(Math.max(Math.abs(x - b.x) - b.hx, 0), Math.max(Math.abs(z - b.z) - b.hz, 0)) < reach) return true;
  }
  const alley = alleyAt(world,x,z);
  if (alley && y <= alley.height + 0.045) return alley.snowy;
  if (y > 0.01) {
    // Up on something: it is the snow on that which counts, not the ground below.
    return near.some((b) => isSnowy(b) && Math.abs(b.y + b.hy - y) < 0.06 && Math.abs(x - b.x) < b.hx + PLAYER.radius && Math.abs(z - b.z) < b.hz + PLAYER.radius);
  }
  return isOnSnow(world, x, z) || snowyWalk(world,x,z,tick) || (isOnStreet(world, x, z) && !isPlowed(world, plows, x, z));
}

/** One vehicle among the traffic: its state, its size and the loop it drives. Earlier entries have right of way. */
export interface Traffic {
  state: CarSimState;
  spec: VehicleSpec;
  route: Route;
}

/**
 * Meters of clear road between `a`'s front bumper and `b`, if `b` is in the lane ahead of `a`
 * within `range`; otherwise Infinity. `b` is tested at its nose, middle and tail, so a truck
 * crossing in front counts as soon as any of it is in the way.
 */
export function gapAhead(a: Traffic, b: Traffic, range: number): number {
  return gapTo(a, b, range, BODY);
}

/**
 * The same, for where `b`'s nose will be in a moment: two vehicles arriving at a crossing together
 * see each other in time to stop.
 */
function gapToCome(a: Traffic, b: Traffic, range: number): number {
  const reach = (b.state.speed * LOOK_AHEAD) / b.spec.halfLength;
  return reach > 0.05 ? gapTo(a, b, range, [1 + reach / 2, 1 + reach]) : Infinity;
}

/** Seconds ahead that a vehicle's own motion is counted as being in the way. */
const LOOK_AHEAD = 0.8;
const BODY = [-1, 0, 1];

/** `points` are along `b`, in half lengths from its middle toward its nose. */
function gapTo(a: Traffic, b: Traffic, range: number, points: readonly number[]): number {
  const side = a.spec.halfWidth + b.spec.halfWidth + 0.35;
  const sin = Math.sin(b.state.yaw);
  const cos = Math.cos(b.state.yaw);
  let gap = Infinity;
  for (const t of points) {
    // Yaw 0 faces -Z, so the nose is at -sin, -cos.
    const { lx, lz } = toCarLocal(a.state, b.state.x - sin * b.spec.halfLength * t, b.state.z - cos * b.spec.halfLength * t);
    if (Math.abs(lx) >= side || lz >= 0) continue;
    gap = Math.min(gap, -lz - a.spec.halfLength - (t === 0 ? b.spec.halfWidth : 0));
  }
  return gap < range ? gap : Infinity;
}

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/** World point -> car-local coordinates (x: right, z: backward, matching yaw 0 = facing -Z). */
export function toCarLocal(car: { x: number; z: number; yaw: number }, x: number, z: number): { lx: number; lz: number } {
  const dx = x - car.x;
  const dz = z - car.z;
  const sin = Math.sin(car.yaw);
  const cos = Math.cos(car.yaw);
  return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos };
}

/** Advance the car one fixed step along its waypoint loop. Server only. */
export function stepCar(
  car: CarSimState,
  world: WorldManifest,
  players: Iterable<{ x: number; y: number; z: number }>,
  dt: number,
): void {
  stepVehicle({ state: car, spec: CAR, route: world.carRoute }, players, [], dt);
}

/**
 * Advance one vehicle a fixed step along its loop. It stops for a player in its path, and slows
 * to follow, or waits for, any other vehicle in the lane ahead. Two vehicles that are each in the
 * other's way (meeting at a crossing) do not both wait: the one earlier in `traffic` drives on.
 */
export function stepVehicle(
  self: Traffic,
  players: Iterable<{ x: number; y: number; z: number }>,
  traffic: readonly Traffic[],
  dt: number,
): void {
  const { state: car, spec, route } = self;
  let blocked = false;
  for (const p of players) {
    if (p.y > spec.halfHeight * 2) continue;
    const { lx, lz } = toCarLocal(car, p.x, p.z);
    // Local -Z is ahead of the bumper.
    if (Math.abs(lx) < spec.yieldSide && lz < 0 && -lz < spec.halfLength + spec.yieldAhead) {
      blocked = true;
      break;
    }
  }

  // The speed the traffic ahead allows: none inside the gap, rising with the room beyond it.
  let limit = spec.cruiseSpeed;
  const mine = traffic.indexOf(self);
  for (const [i, other] of traffic.entries()) {
    if (other === self) continue;
    const range = spec.yieldAhead + TRAFFIC_GAP;
    const theirRange = other.spec.yieldAhead + TRAFFIC_GAP;
    const gap = gapAhead(self, other, range);
    const inTheirWay = gapAhead(other, self, theirRange) !== Infinity;
    if (gap !== Infinity) {
      // Each in the other's way: the one earlier in the traffic drives on, or neither ever would.
      if (inTheirWay && mine < i) continue;
      limit = Math.min(limit, Math.max(0, gap - TRAFFIC_GAP) * 1.2);
      continue;
    }
    // It has to stop for this one, so wherever it is heading is no concern.
    if (inTheirWay) continue;
    const coming = gapToCome(self, other, range);
    if (coming === Infinity) continue;
    // Both heading for the same spot: the earlier one has right of way.
    if (mine < i && gapToCome(other, self, theirRange) !== Infinity) continue;
    limit = Math.min(limit, Math.max(0, coming - TRAFFIC_GAP) * 1.2);
  }

  if (car.startled > 0) {
    car.startled--;
    car.mode = CarMode.Startled;
  } else {
    car.mode = blocked || limit < spec.cruiseSpeed * 0.5 ? CarMode.Yielding : CarMode.Driving;
  }

  const target = car.startled > 0 || blocked ? 0 : limit;
  if (car.speed < target) car.speed = Math.min(target, car.speed + spec.accel * dt);
  else if (car.speed > target) car.speed = Math.max(target, car.speed - spec.brake * dt);

  let travel = car.speed * dt;
  car.odo += travel;
  // A step can cross at most a couple of waypoints; the guard bounds the loop regardless.
  for (let guard = 0; guard < 4 && travel > 0; guard++) {
    const w = route[car.wp]!;
    const dx = w.x - car.x;
    const dz = w.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= travel) {
      car.x = w.x;
      car.z = w.z;
      travel -= dist;
      car.wp = (car.wp + 1) % route.length;
    } else {
      car.x += (dx / dist) * travel;
      car.z += (dz / dist) * travel;
      travel = 0;
    }
  }

  // Ease the body toward the direction of the next waypoint.
  const w = route[car.wp]!;
  const dx = w.x - car.x;
  const dz = w.z - car.z;
  if (dx * dx + dz * dz > 1e-6 && car.speed > 0.01) {
    const want = Math.atan2(-dx, -dz);
    const diff = wrapAngle(want - car.yaw);
    const maxTurn = 2.5 * dt * Math.min(1, car.speed / 3);
    car.yaw = wrapAngle(car.yaw + Math.max(-maxTurn, Math.min(maxTurn, diff)));
  }
}

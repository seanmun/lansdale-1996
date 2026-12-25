import { describe, expect, it } from "vitest";
import {
  CAR,
  CarMode,
  PLOW,
  ageTrack, trailBands, roadSnowDepth, canPackAt, alleyAt,
  isPlowed, clearSight,
  createVehicle,
  stepVehicle,
  toCarLocal,
  type Traffic,
  DT,
  PLAYER,
  Predictor,
  SNOW,
  createCar,
  isOnSnow,
  parseInput,
  parseThrow,
  sanitizeName,
  isValidRoomCode,
  snowballAt,
  stepCar,
  stepPlayer,
  throwParams,
  traceSnowball,
  type PlayerInput,
  type PlayerSimState,
  type Snowball,
  type WorldBox,
  type WorldManifest,
} from "./index";

const world: WorldManifest = {
  id: "t",
  name: "Test",
  version: 1,
  bounds: { minX: -50, maxX: 50, minZ: -30, maxZ: 30 },
  roads: [{ minX: -50, maxX: 50, minZ: -4, maxZ: 4 }],
  sidewalks: [],
  boxes: [
    { id: "house", kind: "house", x: 0, y: 3, z: -15, hx: 5, hy: 3, hz: 4 },
    { id: "fence", kind: "fence", x: 20, y: 0.45, z: 10, hx: 4, hy: 0.45, hz: 0.1 },
    // A wood fence too tall to jump, and a shed.
    { id: "tall", kind: "fence", x: 35, y: 0.75, z: 10, hx: 4, hy: 0.75, hz: 0.06 },
    { id: "shed", kind: "prop", x: 35, y: 1.05, z: 20, hx: 1.2, hy: 1.05, hz: 1.2 },
    // Two stair treads and a porch deck, climbing toward -Z.
    { id: "tread1", kind: "prop", x: -30, y: 0.125, z: 15, hx: 1, hy: 0.125, hz: 0.175 },
    { id: "tread2", kind: "prop", x: -30, y: 0.25, z: 14.65, hx: 1, hy: 0.25, hz: 0.175 },
    { id: "deck", kind: "prop", x: -30, y: 0.375, z: 13.475, hx: 1, hy: 0.375, hz: 1 },
  ],
  spawns: [],
  carRoute: [
    { x: -40, z: 2 },
    { x: 40, z: 2 },
    { x: 40, z: -2 },
    { x: -40, z: -2 },
  ],
};

const start = (x = 0, z = 0): PlayerSimState => ({ x, y: 0, z, vy: 0, grounded: true });
const input = (over: Partial<PlayerInput> = {}): PlayerInput => ({
  seq: 0,
  mx: 0,
  mz: 0,
  yaw: 0,
  jump: false,
  sprint: false,
  ...over,
});
function run(s: PlayerSimState, inp: PlayerInput, ticks: number) {
  for (let i = 0; i < ticks; i++) stepPlayer(s, inp, world, DT);
}

describe("player physics", () => {
  it("walks forward along -Z at walk speed", () => {
    const s = start(30, 0);
    run(s, input({ mz: 1 }), 30);
    expect(s.z).toBeCloseTo(-PLAYER.walkSpeed, 5);
    expect(s.x).toBeCloseTo(30, 5);
  });

  it("does not move faster diagonally or with oversized axes", () => {
    const s = start(30, 0);
    run(s, input({ mz: 1, mx: 1, sprint: true }), 30);
    expect(Math.hypot(s.x - 30, s.z)).toBeCloseTo(PLAYER.runSpeed, 5);
  });

  it("turns with yaw: yaw +90deg walks toward -X", () => {
    const s = start(30, 0);
    run(s, input({ mz: 1, yaw: Math.PI / 2 }), 30);
    expect(s.x).toBeCloseTo(30 - PLAYER.walkSpeed, 5);
    expect(s.z).toBeCloseTo(0, 5);
  });

  it("is stopped by a house wall", () => {
    const s = start(0, 0);
    run(s, input({ mz: 1, sprint: true }), 120);
    expect(s.z).toBeCloseTo(-11 + PLAYER.radius, 5);
  });

  it("slides along a wall instead of sticking", () => {
    const s = start(0, -10.5);
    run(s, input({ mz: 1, mx: 1 }), 30);
    expect(s.x).toBeGreaterThan(2);
    expect(s.z).toBeCloseTo(-11 + PLAYER.radius, 5);
  });

  it("jumps about 1.1 m and lands", () => {
    const s = start(30, 0);
    let apex = 0;
    stepPlayer(s, input({ jump: true }), world, DT);
    for (let i = 0; i < 40; i++) {
      apex = Math.max(apex, s.y);
      stepPlayer(s, input(), world, DT);
    }
    expect(apex).toBeGreaterThan(0.95);
    expect(apex).toBeLessThan(1.2);
    expect(s.y).toBe(0);
    expect(s.grounded).toBe(true);
  });

  it("is blocked by a fence on foot, but can jump onto it and walk off", () => {
    const blocked = start(20, 12);
    run(blocked, input({ mz: 1 }), 60);
    expect(blocked.z).toBeCloseTo(10.1 + PLAYER.radius, 5);

    const s = start(20, 10.1 + PLAYER.radius);
    stepPlayer(s, input({ mz: 1, jump: true }), world, DT);
    let onTop = false;
    for (let i = 0; i < 12; i++) {
      stepPlayer(s, input({ mz: 1 }), world, DT);
      if (s.grounded && Math.abs(s.y - 0.9) < 1e-9) {
        onTop = true;
        break;
      }
    }
    expect(onTop).toBe(true);
    run(s, input({ mz: 1 }), 30);
    expect(s.y).toBe(0);
    expect(s.z).toBeLessThan(9.5);
  });

  it("climbs up and over a fence too tall to jump, by holding jump against it", () => {
    // A jump alone does not clear it.
    const hop = start(35, 12);
    stepPlayer(hop, input({ mz: 1, jump: true }), world, DT);
    run(hop, input({ mz: 1 }), 60);
    expect(hop.z).toBeCloseTo(10.06 + PLAYER.radius, 5);

    const s = start(35, 12);
    let climbed = 0;
    let highest = 0;
    for (let i = 0; i < 60; i++) {
      stepPlayer(s, input({ mz: 1, jump: i < 40 }), world, DT);
      if (s.climbing) climbed++;
      highest = Math.max(highest, s.y);
    }
    expect(climbed).toBeGreaterThan(3);
    expect(highest).toBeGreaterThan(1.45);
    expect(highest).toBeLessThan(2.2);
    expect(s.z).toBeLessThan(9.5);
    expect(s.y).toBe(0);
    expect(s.climbing).toBe(false);
  });

  it("climbs onto a shed, but not up a house, and not without pushing into the wall", () => {
    const s = start(35, 22.5);
    run(s, input({ mz: 1, jump: true }), 40);
    run(s, input(), 20);
    expect(s.y).toBeCloseTo(2.1, 5);
    expect(s.grounded).toBe(true);

    const house = start(0, -9);
    let top = 0;
    for (let i = 0; i < 90; i++) {
      stepPlayer(house, input({ mz: 1, jump: true }), world, DT);
      top = Math.max(top, house.y);
    }
    expect(top).toBeLessThan(1.2);
    expect(house.z).toBeCloseTo(-11 + PLAYER.radius, 5);

    // Standing beside the fence and jumping is only a jump.
    const idle = start(35, 10.06 + PLAYER.radius);
    for (let i = 0; i < 40; i++) {
      stepPlayer(idle, input({ jump: true }), world, DT);
      expect(idle.climbing).toBe(false);
    }
  });

  it("walks up stairs without jumping, but not up a taller wall", () => {
    const s = start(-30, 17);
    run(s, input({ mz: 1 }), 20);
    expect(s.y).toBeCloseTo(0.75, 5);
    expect(s.z).toBeLessThan(14.4);
    // The deck from the side is three treads high at once.
    const side = start(-33, 13.5);
    run(side, input({ mz: 1, yaw: -Math.PI / 2 }), 30);
    expect(side.y).toBe(0);
    expect(side.x).toBeCloseTo(-31 - PLAYER.radius, 5);
  });

  it("stays inside the world bounds", () => {
    const s = start(48, 0);
    run(s, input({ mz: 1, yaw: -Math.PI / 2, sprint: true }), 120);
    expect(s.x).toBeCloseTo(50 - PLAYER.radius, 5);
  });
});

describe("snow", () => {
  it("is only collectable off the road", () => {
    expect(isOnSnow(world, 0, 0)).toBe(false);
    expect(isOnSnow(world, 0, 8)).toBe(true);
    expect(isOnSnow(world, 500, 8)).toBe(false);
  });
});

function ball(from: { x: number; y: number; z: number }, yaw: number, pitch: number, owner = "me"): Snowball {
  const { origin, velocity } = throwParams(from, yaw, pitch);
  return { id: 1, owner, ox: origin.x, oy: origin.y, oz: origin.z, vx: velocity.x, vy: velocity.y, vz: velocity.z, spawnTick: 0 };
}
function fly(sb: Snowball, targets: Parameters<typeof traceSnowball>[3]) {
  for (let t = 0; t < SNOW.lifetimeTicks; t++) {
    const hit = traceSnowball(sb, t * DT, (t + 1) * DT, targets);
    if (hit) return hit;
  }
  return null;
}

describe("snowballs", () => {
  it("a duck evades a high throw but still takes a low shot", () => {
    const throwAt = (y:number,ducking:boolean) => {
      const shot = ball({x:30,y:0,z:20},0,0);
      shot.oy = y;
      return fly(shot,{world,car:null,players:[{id:"kid",x:shot.ox,y:0,z:17,ducking}]});
    };
    expect(throwAt(1.6,false)?.target).toBe("kid");
    expect(throwAt(1.6,true)?.target).not.toBe("kid");
    expect(throwAt(0.85,true)?.target).toBe("kid");
  });

  it("follows a parabola", () => {
    const sb = ball({ x: 0, y: 0, z: 0 }, 0, 0.3);
    const p = snowballAt(sb, 0.5, { x: 0, y: 0, z: 0 });
    expect(p.y).toBeCloseTo(sb.oy + sb.vy * 0.5 - 0.5 * SNOW.gravity * 0.25, 9);
    expect(p.z).toBeLessThan(sb.oz);
  });

  it("lands on the ground when nothing is in the way", () => {
    const hit = fly(ball({ x: 30, y: 0, z: 20 }, 0, 0.2), { world, car: null, players: [] });
    expect(hit?.kind).toBe("ground");
    // Thrown from z=19.5 at 19 m/s and 0.2 rad: lands roughly 14 m downrange.
    expect(hit!.z).toBeGreaterThan(3);
    expect(hit!.z).toBeLessThan(8);
  });

  it("hits a wall", () => {
    const hit = fly(ball({ x: 0, y: 0, z: 0 }, 0, 0.1), { world, car: null, players: [] });
    expect(hit).toMatchObject({ kind: "object", target: "house" });
  });

  it("does not tunnel through a thin fence", () => {
    const hit = fly(ball({ x: 20, y: 0, z: 14 }, 0, -0.25), { world, car: null, players: [] });
    expect(hit).toMatchObject({ kind: "object", target: "fence" });
  });

  it("hits the car, including when the car is rotated", () => {
    const sb = ball({ x: 30, y: 0, z: 10 }, 0, 0.05);
    expect(fly(sb, { world, car: { x: 30, z: 2, yaw: Math.PI / 2 }, players: [] })?.kind).toBe("car");
    // Car is 4.2 m long along X when yawed 90deg: a throw 1.5 m off-center still hits...
    const off = ball({ x: 31.5, y: 0, z: 10 }, 0, 0.05);
    expect(fly(off, { world, car: { x: 30, z: 2, yaw: Math.PI / 2 }, players: [] })?.kind).toBe("car");
    // ...but misses when the car points along Z.
    expect(fly(off, { world, car: { x: 30, z: 2, yaw: 0 }, players: [] })?.kind).toBe("ground");
  });

  it("hits other players but never the thrower", () => {
    const players = [
      { id: "me", x: 30, y: 0, z: 10 },
      { id: "them", x: 30, y: 0, z: 2 },
    ];
    const hit = fly(ball(players[0]!, 0, 0), { world, car: null, players });
    expect(hit).toMatchObject({ kind: "player", target: "them" });
  });
});

describe("car", () => {
  it("drives the whole loop and stays on the route", () => {
    const car = createCar(world);
    const seen = new Set<number>();
    for (let i = 0; i < 30 * 40; i++) {
      stepCar(car, world, [], DT);
      seen.add(car.wp);
      expect(Math.abs(car.z)).toBeLessThanOrEqual(2 + 1e-9);
      expect(Math.abs(car.x)).toBeLessThanOrEqual(40 + 1e-9);
    }
    expect(seen.size).toBe(world.carRoute.length);
    expect(car.speed).toBeCloseTo(CAR.cruiseSpeed, 5);
  });

  it("brakes for a player in its path and never drives through them", () => {
    const car = createCar(world);
    const player = { x: 0, y: 0, z: 2 };
    for (let i = 0; i < 30 * 20; i++) stepCar(car, world, [player], DT);
    expect(car.mode).toBe(CarMode.Yielding);
    expect(car.speed).toBe(0);
    expect(car.x + CAR.halfLength).toBeLessThan(player.x - PLAYER.radius);
    // The player steps aside; the car carries on.
    for (let i = 0; i < 30 * 5; i++) stepCar(car, world, [{ x: 0, y: 0, z: 12 }], DT);
    expect(car.mode).toBe(CarMode.Driving);
    expect(car.x).toBeGreaterThan(5);
  });

  it("stops when startled, then resumes", () => {
    const car = createCar(world);
    for (let i = 0; i < 90; i++) stepCar(car, world, [], DT);
    car.startled = CAR.startledTicks;
    for (let i = 0; i < 30; i++) stepCar(car, world, [], DT);
    expect(car.mode).toBe(CarMode.Startled);
    expect(car.speed).toBe(0);
    for (let i = 0; i < CAR.startledTicks + 90; i++) stepCar(car, world, [], DT);
    expect(car.mode).toBe(CarMode.Driving);
    expect(car.speed).toBeGreaterThan(5);
  });
});

describe("message validation", () => {
  const good = { seq: 1, mx: 0, mz: 1, yaw: 0.5, jump: false, sprint: true };
  it("accepts a well-formed input", () => {
    expect(parseInput(good)).toEqual(good);
  });
  it.each([
    ["null", null],
    ["a string", "go"],
    ["an array", [1, 2, 3]],
    ["NaN axis", { ...good, mx: NaN }],
    ["oversized axis", { ...good, mz: 50 }],
    ["infinite yaw", { ...good, yaw: Infinity }],
    ["fractional seq", { ...good, seq: 1.5 }],
    ["negative seq", { ...good, seq: -1 }],
    ["non-boolean jump", { ...good, jump: 1 }],
    ["missing fields", { seq: 1 }],
  ])("rejects %s", (_label, raw) => {
    expect(parseInput(raw)).toBeNull();
  });
  it("validates throws", () => {
    expect(parseThrow({ yaw: 0, pitch: 0.2 })).toEqual({ yaw: 0, pitch: 0.2, power: 1 });
    expect(parseThrow({ yaw: 0, pitch: 3 })).toBeNull();
    expect(parseThrow({ yaw: "0", pitch: 0 })).toBeNull();
    expect(parseThrow(undefined)).toBeNull();
  });
  it("sanitizes names and room codes", () => {
    expect(sanitizeName("  Sean\u0000\n  M  ")).toBe("Sean M");
    expect(sanitizeName("x".repeat(100))).toHaveLength(16);
    expect(sanitizeName(42)).toBe("Player");
    expect(sanitizeName("   ")).toBe("Player");
    expect(isValidRoomCode("SNOW-96")).toBe(true);
    expect(isValidRoomCode("a b")).toBe(false);
    expect(isValidRoomCode("../etc")).toBe(false);
  });
});

/** A server that applies inputs `delay` ticks late, like one behind a slow link. */
function delayedServer(delay: number) {
  const state = start(30, 0);
  const inbox: { at: number; inp: PlayerInput }[] = [];
  const outbox: { at: number; state: PlayerSimState; seq: number }[] = [];
  let seq = 0;
  return {
    state,
    send(tick: number, inp: PlayerInput) {
      inbox.push({ at: tick + delay, inp });
    },
    step(tick: number) {
      while (inbox.length && inbox[0]!.at <= tick) {
        const { inp } = inbox.shift()!;
        stepPlayer(state, inp, world, DT);
        seq = inp.seq;
      }
      outbox.push({ at: tick + delay, state: { ...state }, seq });
    },
    receive(tick: number) {
      let latest: { state: PlayerSimState; seq: number } | null = null;
      while (outbox.length && outbox[0]!.at <= tick) latest = outbox.shift()!;
      return latest;
    },
  };
}

describe("prediction and reconciliation", () => {
  const script = (tick: number) => ({
    mx: Math.sin(tick / 20),
    mz: 1,
    yaw: tick / 40,
    jump: tick % 45 === 0,
    sprint: tick % 100 < 50,
  });

  it("needs no correction under latency when the server agrees", () => {
    const server = delayedServer(3); // 3 ticks each way = 200 ms round trip
    const client = new Predictor(world, start(30, 0));
    for (let tick = 0; tick < 600; tick++) {
      server.send(tick, client.step(script(tick)));
      server.step(tick);
      const snap = server.receive(tick);
      if (snap) client.reconcile(snap.state, snap.seq);
    }
    expect(client.maxCorrection).toBeLessThan(1e-9);
    expect(client.pending.length).toBeLessThanOrEqual(8);
  });

  it("responds to input on the same step, before the server has heard about it", () => {
    const client = new Predictor(world, start(30, 0));
    client.step({ mx: 0, mz: 1, yaw: 0, jump: false, sprint: false });
    expect(client.state.z).toBeLessThan(0);
  });

  it("eases a small server correction instead of snapping", () => {
    const server = delayedServer(2);
    const client = new Predictor(world, start(30, 0));
    const pos = { x: 0, y: 0, z: 0 };
    for (let tick = 0; tick < 120; tick++) {
      server.send(tick, client.step(script(tick)));
      server.step(tick);
      if (tick === 60) server.state.x += 0.5; // the server knows something we did not predict
      client.renderPosition(1, pos);
      const before = { ...pos };
      const snap = server.receive(tick);
      if (snap) client.reconcile(snap.state, snap.seq);
      client.renderPosition(1, pos);
      // The rendered position never jumps at the moment a correction lands.
      expect(Math.hypot(pos.x - before.x, pos.y - before.y, pos.z - before.z)).toBeLessThan(1e-9);
      client.decayError(DT);
    }
    expect(client.maxCorrection).toBeCloseTo(0.5, 5);
    // ...and the client has converged on the server's version of events.
    for (let tick = 120; tick < 200; tick++) {
      server.send(tick, client.step({ mx: 0, mz: 0, yaw: 0, jump: false, sprint: false }));
      server.step(tick);
      const snap = server.receive(tick);
      if (snap) client.reconcile(snap.state, snap.seq);
      client.decayError(DT);
    }
    client.renderPosition(1, pos);
    expect(pos.x).toBeCloseTo(server.state.x, 3);
    expect(pos.z).toBeCloseTo(server.state.z, 3);
  });

  it("snaps when the correction is huge (e.g. a respawn)", () => {
    const client = new Predictor(world, start(30, 0));
    client.step({ mx: 0, mz: 0, yaw: 0, jump: false, sprint: false });
    client.reconcile(start(-30, 20), client.seq);
    const pos = { x: 0, y: 0, z: 0 };
    client.renderPosition(1, pos);
    expect(pos.x).toBe(-30);
    expect(pos.z).toBe(20);
  });
});

describe("traffic", () => {
  /** True when the two vehicles' rectangles overlap (tested at each one's corners and centre). */
  const touching = (a: Traffic, b: Traffic): boolean => {
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const sin = Math.sin(q.state.yaw);
      const cos = Math.cos(q.state.yaw);
      for (const [sx, sz] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x = q.state.x + cos * q.spec.halfWidth * sx + sin * q.spec.halfLength * sz;
        const z = q.state.z - sin * q.spec.halfWidth * sx + cos * q.spec.halfLength * sz;
        const { lx, lz } = toCarLocal(p.state, x, z);
        if (Math.abs(lx) < p.spec.halfWidth && Math.abs(lz) < p.spec.halfLength) return true;
      }
    }
    return false;
  };
  const loop = (pts: [number, number][]) => pts.map(([x, z]) => ({ x, z }));

  it("a car that catches up with a plow follows it without touching", () => {
    const route = loop([[-200, 0], [200, 0], [200, 60], [-200, 60]]);
    const plow: Traffic = { state: createVehicle(route), spec: PLOW, route };
    const car: Traffic = { state: createVehicle(route), spec: CAR, route };
    plow.state.x = -150;
    const traffic = [plow, car];
    let closest = Infinity;
    for (let i = 0; i < 30 * 60; i++) {
      for (const v of traffic) stepVehicle(v, [], traffic, DT);
      expect(touching(plow, car)).toBe(false);
      closest = Math.min(closest, Math.hypot(plow.state.x - car.state.x, plow.state.z - car.state.z));
    }
    // It did catch up, and both are still rolling.
    expect(closest).toBeLessThan(PLOW.halfLength + CAR.halfLength + 9);
    expect(plow.state.speed).toBeCloseTo(PLOW.cruiseSpeed, 5);
    expect(car.state.speed).toBeGreaterThan(PLOW.cruiseSpeed * 0.7);
    expect(car.state.speed).toBeLessThan(CAR.cruiseSpeed);
  });

  it("two plows that meet at a crossing take turns: no contact and no stand-off", () => {
    const eastbound = loop([[-60, 0], [60, 0], [60, 80], [-60, 80]]);
    const southbound = loop([[0, -60], [0, 60], [-80, 60], [-80, -60]]);
    const a: Traffic = { state: createVehicle(eastbound), spec: PLOW, route: eastbound };
    const b: Traffic = { state: createVehicle(southbound), spec: PLOW, route: southbound };
    const traffic = [a, b];
    for (let i = 0; i < 30 * 40; i++) {
      for (const v of traffic) stepVehicle(v, [], traffic, DT);
      expect(touching(a, b)).toBe(false);
    }
    // Both got through the crossing, 60 m from where each started.
    expect(a.state.odo).toBeGreaterThan(100);
    expect(b.state.odo).toBeGreaterThan(100);
  });
});

describe("plowed lanes", () => {
  // One plow on a rectangle of streets 600 m by 60 m, driving east along z = 0 first.
  const route = [{ x: -300, z: 0 }, { x: 300, z: 0 }, { x: 300, z: 60 }, { x: -300, z: 60 }];
  const town: WorldManifest = {
    ...world,
    bounds: { minX: -320, maxX: 320, minZ: -30, maxZ: 90 },
    roads: [
      { minX: -320, maxX: 320, minZ: -4, maxZ: 4 },
      { minX: -320, maxX: 320, minZ: 56, maxZ: 64 },
      { minX: 296, maxX: 304, minZ: -4, maxZ: 64 },
      { minX: -304, maxX: -296, minZ: -4, maxZ: 64 },
    ],
    sidewalks: [{ minX: -90, maxX: 90, minZ: 4, maxZ: 6 }],
    boxes: [],
    plowRoute: route,
  };

  it("snow can be packed on top of whatever it has piled up on, and from a heap you are standing beside", () => {
    const b = (id: string, x: number, top: number, variant?: string): WorldBox => ({ id, kind: "prop", x, y: top / 2, z: 5, hx: 1, hy: top / 2, hz: 0.5, ...(variant ? { variant } : {}) });
    // All on a shovelled sidewalk, where the ground itself has nothing to pack.
    const lot = { ...town, boxes: [b("pile", 0, 1.4, "snowpile"), b("yard", 20, 0.8, "yard"), b("shed", 40, 2, "shed-w"), b("wall", 60, 1), b("snow-wall", 80, 0.5)] };
    const pack = (x: number, y: number, z = 5) => canPackAt(lot, [{ odo: 0 }], x, z, y);
    expect(pack(-30, 0)).toBe(false);
    // On top of each.
    expect([pack(0, 1.4), pack(20, 0.8), pack(40, 2), pack(80, 0.5)]).toEqual([true, true, true, true]);
    // A bare wall has none, and neither has the air over a yard.
    expect(pack(60, 1)).toBe(false);
    expect(pack(20, 1.6)).toBe(false);
    // Beside a heap, within reach; not from further off, and not beside a banked yard.
    expect(pack(0, 0, 4.2)).toBe(true);
    expect(pack(1.8, 0)).toBe(true);
    expect(pack(2.6, 0)).toBe(false);
    expect(pack(21.5, 0)).toBe(false);
  });

  it("road depth slows grounded movement and prediction by the same amount", () => {
    const lanes = [{odo:350,dryUntil:320,coveredUntil:280}];
    expect(roadSnowDepth(town,lanes,0,0)).toBeCloseTo(0.075);
    expect(roadSnowDepth(town,lanes,30,0)).toBe(0);
    expect(roadSnowDepth(town,lanes,0,3)).toBe(0.15);
    expect(roadSnowDepth(town,lanes,0,5)).toBe(0);
    const speed = (z:number, airborne=false) => {
      const p = start(0,z);
      if (airborne) { p.y = 1; p.grounded = false; }
      const command = input({mx:1,sprint:true});
      stepPlayer(p,command,town,DT,null,1,lanes);
      return p.x / DT;
    };
    expect(speed(3)).toBeCloseTo(PLAYER.runSpeed * 0.88);
    expect(speed(0)).toBeCloseTo(PLAYER.runSpeed * 0.94);
    expect(speed(5)).toBeCloseTo(PLAYER.runSpeed);
    expect(speed(3,true)).toBeCloseTo(PLAYER.runSpeed);
    const client = new Predictor(town,start());
    client.plows = lanes;
    client.step({mx:1,mz:0,yaw:0,jump:false,sprint:true});
    expect(client.state.x).toBeCloseTo(speed(0)*DT);
    client.reconcile(start(),0);
    expect(client.state.x).toBeCloseTo(speed(0)*DT);
  });

  it("snow returns to the lane even when the plow has stopped", () => {
    const track = {odo: 0}, history = [0];
    for (let tick = 1; tick <= 190*30; tick++) {
      track.odo = Math.min(350, 5*tick/30);
      ageTrack(track,history,tick);
      if (tick === 75*30) expect(canPackAt(town,[track],0,0)).toBe(false);
      if (tick === 106*30) expect(trailBands(track).dry).toBe(0);
    }
    expect(trailBands(track).length).toBe(0);
    expect(canPackAt(town,[track],0,0)).toBe(true);
    expect(history.length).toBeLessThanOrEqual(25);
  });

  it("a street can be packed until a plow has cleared the lane, and again once it snows over", () => {
    // Deep snow, an untouched street and a sidewalk.
    expect(canPackAt(town, [{ odo: 0 }], 0, 20)).toBe(true);
    expect(canPackAt(town, [{ odo: 0 }], 0, 0)).toBe(true);
    expect(canPackAt(town, [{ odo: 0 }], 0, 5)).toBe(false);
    // The plow has driven 350 m: 50 m past x = 0.
    const plows = [{ odo: 350 }];
    expect(isPlowed(town, plows, 0, 0)).toBe(true);
    expect(canPackAt(town, plows, 0, 0)).toBe(false);
    // Only its own lane: the far side of the street still has snow, and so does the road ahead.
    expect(canPackAt(town, plows, 0, -3)).toBe(true);
    expect(canPackAt(town, plows, 80, 0)).toBe(true);
    // Round the corner the trail follows the route.
    expect(isPlowed(town, [{ odo: 630 }], 300, 20)).toBe(true);
    // Far enough on, x = 0 is beyond the cleared stretch and has snowed over.
    const far = 300 + PLOW.trail;
    expect(isPlowed(town, [{ odo: far - PLOW.fade }], 0, 0)).toBe(true);
    expect(isPlowed(town, [{ odo: far }], 0, 0)).toBe(false);
  });
});

describe("characters", () => {
  it("accepts the characters on the list and falls back to the first for anything else", async () => {
    const { CHARACTERS, sanitizeCharacter } = await import("./index");
    expect(sanitizeCharacter("tom")).toBe("tom");
    for (const raw of [undefined, 7, "", "../etc/passwd", "TOM"]) expect(sanitizeCharacter(raw)).toBe(CHARACTERS[0].id);
  });
});

describe("throw power", () => {
  it("a tap is a weak throw and a full wind-up the strongest; anything outside 0..1 is refused", async () => {
    const { throwSpeed } = await import("./index");
    expect(throwSpeed(0)).toBe(SNOW.tapSpeed);
    expect(throwSpeed(1)).toBe(SNOW.throwSpeed);
    expect(throwSpeed(0.5)).toBeCloseTo((SNOW.tapSpeed + SNOW.throwSpeed) / 2, 9);
    const speed = (power?: number) => Math.hypot(...Object.values(throwParams({ x: 0, y: 0, z: 0 }, 0.3, 0.2, power).velocity));
    expect(speed(0)).toBeCloseTo(SNOW.tapSpeed, 9);
    expect(speed()).toBeCloseTo(SNOW.throwSpeed, 9);
    // On the wire: left out means full power.
    expect(parseThrow({ yaw: 0, pitch: 0.2 })?.power).toBe(1);
    expect(parseThrow({ yaw: 0, pitch: 0.2, power: 0.25 })?.power).toBe(0.25);
    for (const power of [-0.1, 1.5, NaN, "1", null]) expect(parseThrow({ yaw: 0, pitch: 0.2, power })).toBeNull();
  });
});

it("mirrors the throwing arm without changing speed or direction", () => {
  const from = { x: 0, y: 0, z: 0 };
  const msg = parseThrow({ yaw: 0, pitch: 0.2, left: true })!;
  const left = throwParams(from, msg.yaw, msg.pitch, msg.power, msg.left);
  const right = throwParams(from, 0, 0.2);
  expect(left.origin.x).toBe(-right.origin.x);
  expect(left.velocity).toEqual(right.velocity);
  expect(parseThrow({ yaw: 0, pitch: 0.2, left: "false" })).toBeNull();
});

it("thin fences and parked cars break pursuit sight at the target's height", () => {
  const box = {id:"cover", x:0.17, z:0, hx:0.04, hz:1, y:0.75, hy:0.75};
  for (const cover of [{...box, kind:"fence" as const}, {...box, kind:"prop" as const, variant:"parked-car-n"}]) {
    const street = {...world, boxes:[cover]};
    expect(clearSight(street,-4,0,4,0)).toBe(false);
    expect(clearSight(street,-4,0,4,0,2)).toBe(true);
    expect(clearSight(street,-4,0,4,4)).toBe(true);
  }
});

it("walks through frozen alley depressions and packs only the surrounding snow", () => {
  const alley = {minX:-40,maxX:40,minZ:6.3,maxZ:9.7,alley:true};
  const town = {...world, paved:[alley],boxes:[]};
  const player = {x:-36,z:8.6,y:0,vy:0,grounded:true};
  const input = {mx:1,mz:0,yaw:0,seq:0,sprint:false,jump:false};
  let holes = 0, inHole = false, high = 0;
  while (player.x < 36) {
    stepPlayer(player,input,town,DT);
    const s = alleyAt(town,player.x,player.z)!;
    expect(player.grounded).toBe(true);
    expect(player.y).toBeCloseTo(s.height);
    high = Math.max(high,player.y);
    if (s.ice < 0.65) {
      if (!inHole) holes++;
      inHole = true;
      expect(player.y).toBeLessThan(0.06);
      expect(canPackAt(town,[],player.x,player.z,player.y)).toBe(false);
    } else if (s.ice > 1.25) {
      inHole = false;
      expect(canPackAt(town,[],player.x,player.z,player.y)).toBe(true);
    }
  }
  expect(high).toBeGreaterThan(0.15);
  expect(holes).toBeGreaterThan(2);
  expect(alleyAt(town,0,0)).toBeUndefined();
});

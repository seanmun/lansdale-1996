import { describe, expect, it } from "vitest";
import { Anim, CAR, CarMode, DT, FIGHT, FightPhase, INPUT, MAX_PLAYERS, PLAYER, SNOW, SnowState, WINDOWS, inRect, type PlayerInput } from "@lansdale/shared";
import { testStreet } from "@lansdale/world";
import { GameSim } from "../src/sim/GameSim";

const input = (seq: number, over: Partial<PlayerInput> = {}): PlayerInput => ({
  seq,
  mx: 0,
  mz: 0,
  yaw: 0,
  jump: false,
  sprint: false,
  ...over,
});

function steps(sim: GameSim, n: number) {
  for (let i = 0; i < n; i++) sim.step();
}

/** Put a player on the snowy lawn across from the eastbound lane, facing the road. */
function onLawn(sim: GameSim, id = "a") {
  const p = sim.addPlayer(id, id);
  p.state.x = 0;
  p.state.z = 9;
  return p;
}

describe("GameSim players", () => {
  it("assigns distinct slots, reuses freed ones and refuses one too many", () => {
    const sim = new GameSim(testStreet);
    const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => `p${i}`).map((id) => sim.addPlayer(id, id).slot);
    expect(new Set(slots).size).toBe(MAX_PLAYERS);
    expect(() => sim.addPlayer("e", "e")).toThrow();
    sim.removePlayer("p1");
    expect(sim.addPlayer("e", "e").slot).toBe(slots[1]);
  });

  it("applies one queued input per tick and acknowledges it", () => {
    const sim = new GameSim(testStreet);
    const p = sim.addPlayer("a", "a");
    const z0 = p.state.z;
    for (let i = 1; i <= 30; i++) {
      sim.queueInput("a", input(i, { mz: 1 }));
      sim.step();
    }
    expect(p.lastSeq).toBe(30);
    expect(z0 - p.state.z).toBeCloseTo(PLAYER.walkSpeed, 4);
    expect(p.anim).toBe(Anim.Walk);
  });

  it("does not let a flood of inputs move a player faster than real time allows", () => {
    const sim = new GameSim(testStreet);
    const p = sim.addPlayer("a", "a");
    p.state.x = -40;
    p.state.z = 0;
    let accepted = 0;
    let seq = 0;
    // 10 inputs per tick for one second: ten times the legitimate rate.
    for (let t = 0; t < 30; t++) {
      for (let i = 0; i < 10; i++) {
        if (sim.queueInput("a", input(++seq, { mz: 1, yaw: -Math.PI / 2, sprint: true }))) accepted++;
      }
      sim.step();
    }
    const moved = p.state.x + 40;
    const cap = (30 * INPUT.budgetPerTick + INPUT.burst) * PLAYER.runSpeed * DT;
    expect(moved).toBeLessThanOrEqual(cap + 1e-6);
    expect(accepted).toBeLessThan(seq);
    expect(p.queue.length).toBeLessThanOrEqual(INPUT.maxQueue);
  });

  it("ignores replayed or out-of-order sequence numbers", () => {
    const sim = new GameSim(testStreet);
    sim.addPlayer("a", "a");
    expect(sim.queueInput("a", input(5))).toBe(true);
    expect(sim.queueInput("a", input(5))).toBe(false);
    expect(sim.queueInput("a", input(3))).toBe(false);
    expect(sim.queueInput("nobody", input(1))).toBe(false);
  });

  it("brings a player who stops sending input down to the ground", () => {
    const sim = new GameSim(testStreet);
    const p = sim.addPlayer("a", "a");
    sim.queueInput("a", input(1, { jump: true }));
    steps(sim, 90);
    expect(p.state.y).toBe(0);
    expect(p.state.grounded).toBe(true);
    expect(p.anim).toBe(Anim.Idle);
  });
});

describe("GameSim snowballs", () => {
  it("refuses a throw when no snowball has been collected", () => {
    const sim = new GameSim(testStreet);
    onLawn(sim);
    expect(sim.requestThrow("a", 0, 0)).toBe("no snowball");
    expect(sim.snowballs.size).toBe(0);
  });

  it("only lets snow be collected while standing on snow", () => {
    const sim = new GameSim(testStreet);
    const p = sim.addPlayer("a", "a");
    p.state.z = 0; // middle of the road: a thin layer, and no plow has been by
    expect(sim.requestCollect("a")).toBeNull();
    p.snow = SnowState.None;
    p.state.z = 6.5; // shovelled sidewalk
    expect(sim.requestCollect("a")).toBe("no snow here");
    p.state.z = 9;
    p.state.y = 1;
    p.state.grounded = false;
    expect(sim.requestCollect("a")).toBe("must be standing on the ground");
  });

  it("takes time to pack a snowball, and only one can be held", () => {
    const sim = new GameSim(testStreet);
    const p = onLawn(sim);
    expect(sim.requestCollect("a")).toBeNull();
    expect(p.snow).toBe(SnowState.Collecting);
    expect(sim.requestCollect("a")).not.toBeNull();
    expect(sim.requestThrow("a", 0, 0)).toBe("no snowball");
    steps(sim, SNOW.collectTicks - 1);
    expect(p.snow).toBe(SnowState.Collecting);
    sim.step();
    expect(p.snow).toBe(SnowState.Holding);
    expect(sim.requestCollect("a")).not.toBeNull();
  });

  it("cancels packing if the player runs off", () => {
    const sim = new GameSim(testStreet);
    const p = onLawn(sim);
    sim.requestCollect("a");
    for (let i = 1; i <= 12; i++) {
      sim.queueInput("a", input(i, { mx: 1, sprint: true }));
      sim.step();
    }
    expect(p.snow).toBe(SnowState.None);
    steps(sim, SNOW.collectTicks);
    expect(p.snow).toBe(SnowState.None);
  });

  it("runs the whole loop: collect, throw, hit the moving car, startle the driver", () => {
    const sim = new GameSim(testStreet);
    const p = onLawn(sim);
    sim.requestCollect("a");
    steps(sim, SNOW.collectTicks);
    // Wait for the car to come down the near lane, then lead it slightly.
    let guard = 0;
    while (!(sim.car.wp === 1 && sim.car.x > -4.5 && sim.car.x < -2.5)) {
      sim.step();
      if (++guard > 3000) throw new Error("car never arrived");
    }
    expect(sim.requestThrow("a", 0, 0.05)).toBeNull();
    expect(p.snow).toBe(SnowState.None);
    expect(sim.snowballs.size).toBe(1);

    let impact = null;
    for (let i = 0; i < SNOW.lifetimeTicks && !impact; i++) {
      sim.step();
      impact = sim.events[0] ?? null;
    }
    expect(impact).toMatchObject({ kind: "car", by: "a" });
    expect(sim.snowballs.size).toBe(0);
    expect(sim.car.startled).toBeGreaterThan(0);
    steps(sim, 30);
    expect(sim.car.mode).toBe(CarMode.Startled);
    expect(sim.car.speed).toBe(0);
    // The driver gets out after whoever threw it (see drivers.test.ts); once he is back, the car drives on.
    steps(sim, 2400);
    expect(sim.car.mode).toBe(CarMode.Driving);
    // Events are per-step: nothing lingers to be re-sent.
    expect(sim.events).toHaveLength(0);
  });

  it("hits another player, never the thrower", () => {
    const sim = new GameSim(testStreet);
    onLawn(sim, "a");
    const b = sim.addPlayer("b", "b");
    b.state.x = 0;
    b.state.z = 15;
    sim.requestCollect("b");
    steps(sim, SNOW.collectTicks);
    expect(sim.requestThrow("b", 0, 0.05)).toBeNull();
    let impact = null;
    for (let i = 0; i < SNOW.lifetimeTicks && !impact; i++) {
      sim.step();
      impact = sim.events[0] ?? null;
    }
    expect(impact).toMatchObject({ kind: "player", target: "a", by: "b" });
  });

  it("removes snowballs that never hit anything", () => {
    const sim = new GameSim(testStreet);
    const p = onLawn(sim);
    sim.requestCollect("a");
    steps(sim, SNOW.collectTicks);
    sim.requestThrow("a", 0, 1.2);
    steps(sim, SNOW.lifetimeTicks + 1);
    expect(sim.snowballs.size).toBe(0);
    expect(p.snow).toBe(SnowState.None);
  });
});

describe("GameSim snowball fight", () => {
  /** Two players facing each other across the lawn: b throws south at a. */
  function pair() {
    const sim = new GameSim(testStreet);
    const a = onLawn(sim, "a");
    const b = sim.addPlayer("b", "b");
    b.state.x = 0;
    b.state.z = 15;
    return { sim, a, b };
  }
  /** b packs a snowball and throws it at a. Returns the impact on a player, if any. */
  function bHitsA(sim: GameSim) {
    expect(sim.requestCollect("b")).toBeNull();
    steps(sim, SNOW.collectTicks);
    expect(sim.requestThrow("b", 0, 0.05)).toBeNull();
    for (let i = 0; i < SNOW.lifetimeTicks; i++) {
      sim.step();
      const ev = sim.events.find((e) => e.kind === "player");
      if (ev) return ev;
    }
    return null;
  }

  it("takes two players to start, and cannot be started twice", () => {
    const sim = new GameSim(testStreet);
    onLawn(sim, "a");
    expect(sim.requestStartFight("a")).toMatch(/takes 2/);
    expect(sim.phase).toBe(FightPhase.Idle);
    sim.addPlayer("b", "b");
    expect(sim.requestStartFight("nobody")).toBe("unknown player");
    expect(sim.requestStartFight("b")).toBeNull();
    expect(sim.phase).toBe(FightPhase.Countdown);
    expect(sim.requestStartFight("a")).toMatch(/already on/);
  });

  it("scores nothing in free play or during the countdown", () => {
    const { sim, b } = pair();
    expect(bHitsA(sim)).toMatchObject({ target: "a", by: "b" });
    expect(b.score).toBe(0);
    sim.requestStartFight("a");
    const ev = bHitsA(sim);
    // Packing and the throw fit inside the three-second countdown.
    expect(sim.phase).toBe(FightPhase.Countdown);
    expect(ev?.score).toBeUndefined();
    expect(b.score).toBe(0);
  });

  it("gives a point per hit, knocks the snowball out of the target's hands and dazes them", () => {
    const { sim, a, b } = pair();
    sim.requestStartFight("a");
    steps(sim, FIGHT.countdownTicks);
    expect(sim.phase).toBe(FightPhase.Playing);
    sim.requestCollect("a");
    steps(sim, SNOW.collectTicks);
    expect(a.snow).toBe(SnowState.Holding);

    expect(bHitsA(sim)).toMatchObject({ target: "a", by: "b", score: 1 });
    expect(b.score).toBe(1);
    expect(a.score).toBe(0);
    expect(a.snow).toBe(SnowState.None);
    expect(sim.requestCollect("a")).toMatch(/shaking off/);
    steps(sim, FIGHT.dazedTicks);
    expect(sim.requestCollect("a")).toBeNull();

    expect(bHitsA(sim)).toMatchObject({ score: 2 });
    expect(b.score).toBe(2);
  });

  it("gives no second point for a hit on someone still dazed", () => {
    const { sim, a, b } = pair();
    sim.requestStartFight("a");
    steps(sim, FIGHT.countdownTicks);
    expect(bHitsA(sim)).toMatchObject({ score: 1 });
    // A second snowball lands while a is still shaking off the first.
    a.dazedUntil = sim.tick + 10_000;
    const ev = bHitsA(sim);
    expect(ev).toMatchObject({ target: "a", by: "b" });
    expect(ev?.score).toBeUndefined();
    expect(b.score).toBe(1);
  });

  it("splits a room into even teams and lets players change sides between fights", () => {
    const sim = new GameSim(testStreet);
    const all = Array.from({ length: MAX_PLAYERS }, (_, i) => sim.addPlayer(`p${i}`, `p${i}`));
    expect(all.filter((p) => p.team === 0).length).toBe(MAX_PLAYERS / 2);
    // Whoever joins fills the gap a leaver made.
    sim.removePlayer("p1");
    expect(sim.addPlayer("new", "new").team).toBe(all[1]!.team);
    expect(sim.requestSwitchTeam("p0")).toBeNull();
    expect(all[0]!.team).toBe(1);
    sim.requestStartFight("p0", true);
    expect(sim.requestSwitchTeam("p0")).toMatch(/during a fight/);
    expect(sim.requestSwitchTeam("nobody")).toBe("unknown player");
  });

  it("will not start a team fight with everyone on one side", () => {
    const { sim } = pair();
    sim.requestSwitchTeam("b");
    expect(sim.requestStartFight("a", true)).toMatch(/both teams/);
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(sim.requestStartFight("a")).toBeNull();
  });

  it("counts a hit for the thrower's team, and keeps it when they leave", () => {
    const { sim, b } = pair();
    expect(sim.requestStartFight("a", true)).toBeNull();
    steps(sim, FIGHT.countdownTicks);
    expect(bHitsA(sim)).toMatchObject({ score: 1 });
    expect(sim.teamScores[b.team]).toBe(1);
    expect(sim.teamScores[1 - b.team]).toBe(0);
    sim.removePlayer("b");
    expect(sim.teamScores[b.team]).toBe(1);
  });

  it("gives nothing for hitting a teammate, and does not knock their snowball away", () => {
    const { sim, a, b } = pair();
    sim.requestSwitchTeam("b");
    sim.addPlayer("c", "c").state.x = 30;
    expect(sim.requestStartFight("a", true)).toBeNull();
    steps(sim, FIGHT.countdownTicks);
    sim.requestCollect("a");
    const ev = bHitsA(sim);
    expect(ev).toMatchObject({ target: "a", by: "b" });
    expect(ev?.score).toBeUndefined();
    expect(b.score).toBe(0);
    expect(sim.teamScores).toEqual([0, 0]);
    expect(a.snow).toBe(SnowState.Holding);
    expect(a.dazedUntil).toBe(0);
  });

  it("runs a timed round, shows the result, returns to free play and starts again from zero", () => {
    const { sim, b } = pair();
    sim.requestStartFight("b");
    steps(sim, FIGHT.countdownTicks);
    const end = sim.phaseEndTick;
    expect(end - sim.tick).toBe(FIGHT.roundTicks);
    expect(bHitsA(sim)).toMatchObject({ score: 1 });
    steps(sim, end - sim.tick);
    expect(sim.phase).toBe(FightPhase.Over);
    // The round is over: hits stop counting, and the final score stays up.
    expect(bHitsA(sim)?.score).toBeUndefined();
    expect(b.score).toBe(1);
    expect(sim.requestStartFight("a")).toBeNull();
    expect(sim.phase).toBe(FightPhase.Countdown);
    expect(b.score).toBe(0);

    steps(sim, FIGHT.countdownTicks + FIGHT.roundTicks + FIGHT.resultsTicks);
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(sim.phaseEndTick).toBe(0);
  });
});

/** Small deterministic PRNG so the soak run is reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("GameSim soak", () => {
  it("simulates a ten-minute four-player session without leaking or misbehaving", () => {
    const sim = new GameSim(testStreet);
    const rand = mulberry32(1996);
    const ids = ["a", "b", "c", "d"];
    for (const id of ids) sim.addPlayer(id, id);
    const seq = new Map(ids.map((id) => [id, 0]));
    const held = new Map(ids.map((id) => [id, input(0)]));
    const standUntil = new Map(ids.map((id) => [id, 0]));
    let maxSnowballs = 0;
    let impacts = 0;
    let throws = 0;
    const kinds = new Set<string>();
    const ticks = 10 * 60 * 30;

    for (let t = 0; t < ticks; t++) {
      for (const id of ids) {
        const p = sim.players.get(id)!;
        if (t < standUntil.get(id)!) {
          held.set(id, input(0, { yaw: held.get(id)!.yaw }));
        } else if (t % 20 === 0) {
          held.set(id, input(0, {
            mx: Math.round(rand() * 2 - 1),
            mz: Math.round(rand() * 2 - 1),
            yaw: rand() * Math.PI * 2 - Math.PI,
            jump: rand() < 0.2,
            sprint: rand() < 0.5,
          }));
        }
        const s = seq.get(id)! + 1;
        seq.set(id, s);
        sim.queueInput(id, { ...held.get(id)!, seq: s });
        // Spam both actions; the sim must accept only the legal ones.
        // A successful collect makes the bot stand still long enough to finish packing.
        if (rand() < 0.3 && sim.requestCollect(id) === null) standUntil.set(id, t + SNOW.collectTicks + 2);
        if (rand() < 0.3 && sim.requestThrow(id, rand() * 6.28 - 3.14, rand() * 1.2 - 0.3) === null) throws++;
        expect(p.queue.length).toBeLessThanOrEqual(INPUT.maxQueue);
      }
      sim.step();
      impacts += sim.events.length;
      for (const e of sim.events) kinds.add(e.kind);
      maxSnowballs = Math.max(maxSnowballs, sim.snowballs.size);
    }

    expect(sim.tick).toBe(ticks);
    expect(throws).toBeGreaterThan(500);
    expect(impacts).toBeGreaterThan(500);
    expect(impacts).toBeLessThanOrEqual(throws);
    // One snowball per player per pack time, each alive at most 5 s.
    expect(maxSnowballs).toBeLessThanOrEqual(SNOW.maxActive);
    for (const p of sim.players.values()) {
      expect(Number.isFinite(p.state.x + p.state.y + p.state.z + p.state.vy)).toBe(true);
      expect(inRect(testStreet.bounds, p.state.x, p.state.z)).toBe(true);
      expect(p.state.y).toBeGreaterThanOrEqual(0);
    }
    expect(Number.isFinite(sim.car.x + sim.car.z + sim.car.yaw)).toBe(true);
    // After everything lands, nothing is left in flight.
    for (let i = 0; i <= SNOW.lifetimeTicks; i++) sim.step();
    expect(sim.snowballs.size).toBe(0);
    console.log(`soak: ${ticks} ticks, ${throws} throws, ${impacts} impacts (${[...kinds].sort().join(", ")}), peak ${maxSnowballs} snowballs in flight`);
  });
});

describe("GameSim windows", () => {
  /** Stand a player a few meters from a house wall and throw at it. */
  function throwAtHouse(sim: GameSim, id: string, pitch: number) {
    const house = sim.world.boxes.find((b) => b.kind === "house")!;
    const p = sim.players.get(id) ?? sim.addPlayer(id, id);
    // South of the house, facing north (-Z) at its wall.
    p.state.x = house.x;
    p.state.z = house.z + house.hz + 4;
    p.snow = SnowState.Holding;
    p.nextThrowTick = 0;
    expect(sim.requestThrow(id, 0, pitch)).toBeNull();
    for (let i = 0; i < SNOW.lifetimeTicks && sim.snowballs.size; i++) sim.step();
    return house;
  }

  it("remembers where a snowball struck a house, and not where one struck the ground", () => {
    const sim = new GameSim(testStreet);
    const house = throwAtHouse(sim, "a", 0.1);
    expect(sim.wallHits).toHaveLength(1);
    const hit = sim.wallHits[0]!;
    expect(Math.abs(hit.z - (house.z + house.hz))).toBeLessThan(0.3);
    expect(hit.y).toBeGreaterThan(0.5);

    const p = sim.players.get("a")!;
    p.snow = SnowState.Holding;
    p.nextThrowTick = 0;
    sim.requestThrow("a", Math.PI, -0.6); // away from the house, into the snow
    for (let i = 0; i < SNOW.lifetimeTicks && sim.snowballs.size; i++) sim.step();
    expect(sim.wallHits).toHaveLength(1);
  });

  it("counts a second hit on the same spot once, and forgets the oldest hits past the cap", () => {
    const sim = new GameSim(testStreet);
    throwAtHouse(sim, "a", 0.1);
    throwAtHouse(sim, "a", 0.1);
    expect(sim.wallHits).toHaveLength(1);
    throwAtHouse(sim, "a", 0.3);
    expect(sim.wallHits).toHaveLength(2);
    expect(sim.wallHitCount).toBe(2);

    for (let i = 0; i < WINDOWS.maxHits + 5; i++) (sim as any).recordWallHit(i * 2, 3, 500);
    expect(sim.wallHits).toHaveLength(WINDOWS.maxHits);
    expect(sim.wallHits.some((h) => h.z < 400)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { FightPhase, HUNT, SnowState, hideSpotNear, hideSpots, huntArea, huntPace, huntWinner, inRect, PLAYER, Predictor, stepPlayer, type PlayerInput } from "@lansdale/shared";
import { lansdale, testStreet } from "@lansdale/world";
import { GameSim } from "../src/sim/GameSim";

const ground = testStreet.hunt!;
const input = (seq: number, over: Partial<PlayerInput> = {}): PlayerInput => ({ seq, mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, ...over });
const steps = (sim: GameSim, n: number) => {
  for (let i = 0; i < n; i++) sim.step();
};

/** Two seekers and two hiders, with the count over. */
function hunting(counted = true) {
  const sim = new GameSim(testStreet);
  for (const id of ["a", "b", "c", "d"]) sim.addPlayer(id, id);
  expect(sim.requestStartHunt("a")).toBeNull();
  const on = (team: number) => [...sim.players.values()].filter((p) => p.team === team);
  const seekers = on(sim.seekers);
  const hiders = on(1 - sim.seekers);
  if (counted) {
    steps(sim, HUNT.countTicks);
    expect(sim.phase).toBe(FightPhase.Playing);
    hiders.forEach((h, i) => Object.assign(h.state, { x: 20 + i * 5, z: 20 }));
    seekers.forEach((s, i) => Object.assign(s.state, { x: -40 + i * 5, z: 20 }));
    sim.takeNews();
  }
  return { sim, seekers: seekers as [(typeof seekers)[0], (typeof seekers)[0]], hiders: hiders as [(typeof hiders)[0], (typeof hiders)[0]] };
}
const beside = (p: { state: { x: number; z: number } }, o: { state: { x: number; z: number } }) => Object.assign(p.state, { x: o.state.x + 0.8, z: o.state.z, y: 0 });

describe("man hunt", () => {
  it("needs someone on each side, and only one game at a time", () => {
    const sim = new GameSim(testStreet);
    sim.addPlayer("a", "a");
    expect(sim.requestStartHunt("a")).toMatch(/it takes 2/);
    const b = sim.addPlayer("b", "b");
    b.team = 0;
    expect(sim.requestStartHunt("a")).toMatch(/both teams/);
    b.team = 1;
    expect(sim.requestStartHunt("a")).toBeNull();
    expect(sim.requestStartHunt("b")).toMatch(/man hunt is already on/);
    expect(sim.requestStartFight("b")).toMatch(/man hunt is already on/);
    expect(sim.requestSwitchTeam("b")).toMatch(/no changing sides/);
  });

  it("starts everyone in the yard and keeps the seekers there, harmless, for two minutes", () => {
    const { sim, seekers, hiders } = hunting(false);
    for (const p of sim.players.values()) expect(inRect(ground.yard, p.state.x, p.state.z)).toBe(true);
    expect(HUNT.countTicks).toBe(2 * 60 * 30);
    beside(hiders[0], seekers[0]);
    for (let i = 1; i <= 300; i++) {
      // Everyone runs for the street.
      for (const p of [seekers[0], hiders[1]]) sim.queueInput(p.id, input(i, { mz: 1, yaw: Math.PI / 2, sprint: true }));
      sim.step();
    }
    expect(inRect(ground.yard, seekers[0].state.x, seekers[0].state.z)).toBe(true);
    expect(sim.requestUse(seekers[0].id)).not.toBeNull();
    expect(hiders[0].jailed).toBe(false);
  });

  it("keeps everyone inside the boundary", () => {
    const { sim, hiders } = hunting();
    Object.assign(hiders[0].state, { x: 48, z: 0 });
    for (let i = 1; i <= 90; i++) {
      sim.queueInput(hiders[0].id, input(i, { mz: 1, yaw: -Math.PI / 2, sprint: true }));
      sim.step();
    }
    expect(hiders[0].state.x).toBeCloseTo(ground.area.maxX - 0.4, 3);
  });

  it("lets a seeker run down a hider on open ground, and the seeker's own screen agrees", () => {
    const { sim, seekers, hiders } = hunting();
    const [s] = seekers;
    const [h] = hiders;
    // Down the side of the street, clear of the hockey nets in the middle of it.
    Object.assign(s.state, { x: -40, z: 3 });
    Object.assign(h.state, { x: -30, z: 3 });
    const screen = new Predictor(testStreet, s.state);
    screen.area = huntArea(testStreet, sim, s);
    screen.pace = huntPace(sim, s);
    const run = { mx: 0, mz: 1, yaw: -Math.PI / 2, jump: false, sprint: true };
    let ticks = 0;
    while (!h.jailed && ticks < 600) {
      sim.queueInput(h.id, input(++ticks, run));
      sim.queueInput(s.id, screen.step(run));
      sim.step();
      screen.reconcile(s.state, s.lastSeq);
    }
    expect(h.jailed).toBe(true);
    expect(screen.maxCorrection).toBeLessThan(1e-6);
    // From 10 m behind, to within arm's reach.
    expect(ticks / 30).toBeCloseTo((10 - HUNT.reach) / (PLAYER.runSpeed * (HUNT.seekerPace - 1)), 0);
  });

  it("makes nobody faster while they count, between rounds or in a snowball fight", () => {
    const pace = (hunt: boolean, phase: number, team: number) => huntPace({ hunt, phase, seekers: 0 }, { team });
    expect(pace(true, FightPhase.Playing, 0)).toBe(HUNT.seekerPace);
    expect([pace(true, FightPhase.Playing, 1), pace(true, FightPhase.Countdown, 0), pace(true, FightPhase.Flip, 0), pace(false, FightPhase.Playing, 0)]).toEqual([1, 1, 1, 1]);
  });

  it("sends a tagged hider to jail, where they stay", () => {
    const { sim, seekers, hiders } = hunting();
    beside(seekers[0], hiders[0]);
    sim.step();
    expect(hiders[0].jailed).toBe(true);
    expect(sim.takeNews()).toEqual([{ kind: "tag", by: seekers[0].id, target: hiders[0].id }]);
    for (let i = 1; i <= 120; i++) {
      sim.queueInput(hiders[0].id, input(i, { mz: 1, yaw: i / 20, sprint: true, jump: true }));
      sim.step();
      expect(inRect(ground.yard, hiders[0].state.x, hiders[0].state.z)).toBe(true);
    }
    expect(sim.phase).toBe(FightPhase.Playing);
  });

  it("tags one kid at a time", () => {
    const { sim, seekers, hiders } = hunting();
    beside(seekers[0], hiders[0]);
    Object.assign(hiders[1].state, { x: seekers[0].state.x + 0.8, z: 20 });
    steps(sim, HUNT.tagCooldownTicks);
    expect(hiders.filter((h) => h.jailed).length).toBe(1);
    sim.step();
    expect(sim.phase).toBe(FightPhase.Flip);
  });

  it("frees every prisoner when a free hider touches one, and they can be chased at once", () => {
    const sim = new GameSim(testStreet);
    for (let i = 0; i < 6; i++) sim.addPlayer(`p${i}`, `p${i}`);
    sim.requestStartHunt("p0");
    steps(sim, HUNT.countTicks);
    const all = [...sim.players.values()];
    const hiders = all.filter((p) => p.team !== sim.seekers);
    const seekers = all.filter((p) => p.team === sim.seekers);
    all.forEach((p, i) => Object.assign(p.state, { x: -40 + i * 6, z: 20 }));
    for (const i of [0, 1]) {
      beside(seekers[i]!, hiders[i]!);
      sim.step();
    }
    expect(hiders.map((h) => h.jailed)).toEqual([true, true, false]);
    sim.takeNews();
    Object.assign(hiders[2]!.state, { x: hiders[1]!.state.x + 0.8, z: hiders[1]!.state.z });
    sim.step();
    expect(hiders.map((h) => h.jailed)).toEqual([false, false, false]);
    expect(sim.takeNews()).toEqual([{ kind: "free", by: hiders[2]!.id, count: 2 }]);
    steps(sim, HUNT.tagCooldownTicks);
    beside(seekers[0]!, hiders[0]!);
    sim.step();
    expect(hiders.filter((h) => h.jailed).length).toBe(1);
  });

  it("stamps the time when everyone is caught, swaps the teams, and the faster team wins", () => {
    const { sim, seekers, hiders } = hunting();
    const first = sim.seekers;
    const catchAll = (by: typeof seekers, them: typeof hiders) => {
      beside(by[0], them[0]);
      beside(by[1], them[1]);
      sim.step();
    };
    steps(sim, 299);
    catchAll(seekers, hiders);
    expect(sim.phase).toBe(FightPhase.Flip);
    expect(sim.huntTicks[first]).toBeGreaterThanOrEqual(300);
    expect(sim.huntTicks[first]).toBeLessThan(303);
    expect(sim.huntPoints).toEqual([0, 0]);
    expect(hiders.some((h) => h.jailed)).toBe(false);

    steps(sim, HUNT.flipTicks);
    expect([sim.phase, sim.seekers]).toEqual([FightPhase.Countdown, 1 - first]);
    for (const p of sim.players.values()) expect(inRect(ground.yard, p.state.x, p.state.z)).toBe(true);
    steps(sim, HUNT.countTicks);
    [...hiders, ...seekers].forEach((p, i) => Object.assign(p.state, { x: -40 + i * 6, z: 20 }));
    steps(sim, 100);
    catchAll(hiders, seekers);
    expect(sim.phase).toBe(FightPhase.Over);
    expect(huntWinner(sim.huntPoints, sim.huntTicks)).toBe(1 - first);
    steps(sim, HUNT.resultsTicks);
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(sim.requestStartFight("a")).toBeNull();
    expect(sim.hunt).toBe(false);
  });

  it("scores the hiders 100 for each one still free when time runs out", () => {
    const { sim, seekers, hiders } = hunting();
    const hid = 1 - sim.seekers;
    beside(seekers[0], hiders[0]);
    steps(sim, HUNT.roundTicks);
    expect(sim.phase).toBe(FightPhase.Flip);
    expect(sim.huntTicks[sim.seekers]).toBe(HUNT.roundTicks);
    expect(sim.huntPoints[hid]).toBe(100);
    expect(sim.huntPoints[1 - hid]).toBe(0);
    // The other way round, both stay free, and that wins it.
    steps(sim, HUNT.flipTicks + HUNT.countTicks);
    [...hiders, ...seekers].forEach((p, i) => Object.assign(p.state, { x: -40 + i * 6, z: 20 }));
    steps(sim, HUNT.roundTicks);
    expect(sim.phase).toBe(FightPhase.Over);
    expect(sim.huntPoints[1 - hid]).toBe(200);
    expect(huntWinner(sim.huntPoints, sim.huntTicks)).toBe(1 - hid);
  });

  it("goes to points first, then to the faster catch", () => {
    expect(huntWinner([100, 200], [5000, 18000])).toBe(1);
    expect(huntWinner([0, 0], [9000, 5000])).toBe(1);
    expect(huntWinner([100, 100], [18000, 18000])).toBe(-1);
  });

  it("makes a rescuer get into the yard: reaching over the fence at 27 Fairview frees nobody", () => {
    const sim = new GameSim(lansdale);
    for (const id of ["a", "b", "c", "d"]) sim.addPlayer(id, id);
    sim.requestStartHunt("a");
    steps(sim, HUNT.countTicks);
    const { yard } = lansdale.hunt!;
    const [prisoner, rescuer] = [...sim.players.values()].filter((p) => p.team !== sim.seekers);
    for (const p of sim.players.values()) Object.assign(p.state, { x: 100, z: 150 + p.slot * 3 });
    prisoner!.jailed = true;
    Object.assign(prisoner!.state, { x: 88, z: yard.minZ + 0.4 });
    Object.assign(rescuer!.state, { x: 88, z: yard.minZ - 0.7 });
    steps(sim, 5);
    expect(rescuer!.state.z - prisoner!.state.z).toBeGreaterThan(-HUNT.reach);
    expect(prisoner!.jailed).toBe(true);
    Object.assign(rescuer!.state, { x: 88, z: yard.minZ + 0.6 });
    sim.step();
    expect(prisoner!.jailed).toBe(false);
  });

  it("keeps everyone in if a guard tags the rescuer first", () => {
    const { sim, seekers, hiders } = hunting();
    beside(seekers[0], hiders[0]);
    sim.step();
    expect(hiders[0].jailed).toBe(true);
    // In the yard with a guard in reach at the same moment: the guard wins, and that ends the round.
    steps(sim, HUNT.tagCooldownTicks);
    Object.assign(hiders[0].state, { x: -15, z: -24 });
    Object.assign(hiders[1].state, { x: -14.2, z: -24 });
    Object.assign(seekers[1].state, { x: -13.4, z: -24 });
    sim.step();
    expect(sim.takeNews().map((n) => n.kind)).not.toContain("free");
    expect(sim.phase).toBe(FightPhase.Flip);
  });

  it("is called off when a whole team leaves, and nobody is left in jail", () => {
    const { sim, seekers, hiders } = hunting();
    beside(seekers[0], hiders[0]);
    sim.step();
    for (const s of seekers) sim.removePlayer(s.id);
    sim.step();
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(hiders[0].jailed).toBe(false);
    expect(sim.takeNews().at(-1)?.kind).toBe("off");
  });

  it("a snowball stops a seeker tagging for a moment", () => {
    const { sim, seekers, hiders } = hunting();
    beside(seekers[0], hiders[0]);
    seekers[0].dazedUntil = sim.tick + 20;
    steps(sim, 19);
    expect(hiders[0].jailed).toBe(false);
    steps(sim, 2);
    expect(hiders[0].jailed).toBe(true);
  });
});

describe("hiding", () => {
  const can = testStreet.boxes.find((b) => b.id === "trashcan-a")!;
  const tree = testStreet.boxes.find((b) => b.id === "tree-2")!;

  it("takes one kid, holds them still, and lets them out where they got in", () => {
    const sim = new GameSim(testStreet);
    const a = sim.addPlayer("a", "a");
    const b = sim.addPlayer("b", "b");
    expect(sim.requestUse("a")).toMatch(/nowhere to hide/);
    for (const p of [a, b]) Object.assign(p.state, { x: can.x + 0.9, z: can.z });
    a.snow = SnowState.Holding;
    expect(sim.requestUse("a")).toBeNull();
    expect(a.snow).toBe(SnowState.None);
    expect(sim.requestUse("b")).toMatch(/already in there/);
    for (let i = 1; i <= 20; i++) {
      sim.queueInput("a", input(i, { mz: 1, sprint: true }));
      sim.step();
    }
    expect(a.lastSeq).toBe(20);
    expect([a.state.x, a.state.z]).toEqual([can.x, can.z]);
    steps(sim, 30);
    expect(sim.requestCollect("a")).toMatch(/hiding/);
    expect(sim.requestUse("a")).toBeNull();
    expect(a.hide).toBe(0);
    expect(a.state.x).toBeCloseTo(can.x + 0.9);
    steps(sim, 30);
    expect(a.state.x).toBeCloseTo(can.x + 0.9);
  });

  it("hides a kid from a passing seeker, until the seeker looks inside", () => {
    const { sim, seekers, hiders } = hunting();
    Object.assign(hiders[0].state, { x: can.x + 0.9, z: can.z });
    expect(sim.requestUse(hiders[0].id)).toBeNull();
    Object.assign(seekers[0].state, { x: can.x - 0.9, z: can.z });
    steps(sim, 60);
    expect(hiders[0].jailed).toBe(false);
    expect(sim.requestUse(seekers[0].id)).toBeNull();
    expect(hiders[0].jailed).toBe(true);
    expect(sim.takeNews()).toEqual([{ kind: "found", by: seekers[0].id, target: hiders[0].id }]);
    expect(sim.requestUse(seekers[0].id)).toMatch(/one at a time/);
    steps(sim, HUNT.tagCooldownTicks);
    expect(sim.requestUse(seekers[0].id)).toBeNull();
    expect(sim.takeNews()).toEqual([{ kind: "empty", by: seekers[0].id }]);
  });

  it("a snowball knocks a kid out of a tree, but cannot reach one in a trash can", () => {
    const sim = new GameSim(testStreet);
    const a = sim.addPlayer("a", "a");
    for (const [box, kind, falls] of [[tree, "player", true], [can, "object", false]] as const) {
      Object.assign(a.state, { x: box.x + 0.9, y: 0, z: box.z });
      expect(sim.requestUse("a")).toBeNull();
      if (falls) expect(a.state.y).toBeGreaterThan(1.5);
      sim.snowballs.set(900, { id: 900, owner: "nobody", ox: a.state.x, oy: a.state.y + 0.8, oz: a.state.z + 3, vx: 0, vy: 1, vz: -18, spawnTick: sim.tick });
      let hit = "";
      for (let i = 0; i < 20 && !hit; i++) {
        sim.step();
        hit = sim.events[0]?.kind ?? "";
      }
      expect(hit).toBe(kind);
      expect(a.hide === 0).toBe(falls);
      if (a.hide) sim.requestUse("a");
    }
  });
});

describe("hiding places in Lansdale", () => {
  const spots = hideSpots(lansdale);

  it("has plenty of every kind inside the man hunt boundary", () => {
    const { area } = lansdale.hunt!;
    const count = (kind: string) => spots.filter((s) => s.kind === kind && inRect(area, s.box.x, s.box.z)).length;
    for (const kind of ["trashcan", "bush", "pine", "tree"]) expect(count(kind)).toBeGreaterThanOrEqual(5);
  });

  it("can all be got into by someone standing beside them, near the yard", () => {
    const { yard } = lansdale.hunt!;
    for (const [i, s] of spots.entries()) {
      if (Math.hypot(s.box.x - yard.minX, s.box.z - yard.minZ) > 120) continue;
      const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
        const at = { x: s.box.x + dx! * (s.box.hx + 0.45), y: s.box.y - s.box.hy, z: s.box.z + dz! * (s.box.hz + 0.45), vy: 0, grounded: true };
        const { x, z } = at;
        stepPlayer(at, input(1), lansdale, 1 / 30);
        return Math.hypot(at.x - x, at.z - z) < 0.2 && hideSpotNear(lansdale, at.x, at.y, at.z) === i + 1;
      });
      expect(sides, s.box.id).toBe(true);
    }
  });

  it("can be reached on foot from the yard: out of the gate and into the alley", () => {
    const sim = new GameSim(lansdale);
    for (const id of ["a", "b"]) sim.addPlayer(id, id);
    sim.requestStartHunt("a");
    const hider = [...sim.players.values()].find((p) => p.team !== sim.seekers)!;
    for (let i = 1; i <= 120; i++) {
      // Along the yard to the gate, steering for the middle of it.
      const yaw = Math.atan2(-(97.5 - hider.state.x), -(56.6 - hider.state.z));
      sim.queueInput(hider.id, input(i, { mz: hider.state.x < 97 ? 1 : 0, yaw }));
      sim.step();
    }
    expect(hider.state.x).toBeGreaterThan(96.5);
  });
});

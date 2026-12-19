import { describe, expect, it } from "vitest";
import { FightPhase, HOCKEY, PLAYER, SnowState, inRect, ownHalf, playPace, type PlayerInput } from "@lansdale/shared";
import { lansdale, testStreet } from "@lansdale/world";
import { GameSim } from "../src/sim/GameSim";

const ground = testStreet.hockey![0]!;
const input = (seq: number, over: Partial<PlayerInput> = {}): PlayerInput => ({ seq, mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, ...over });
const steps = (sim: GameSim, n: number) => {
  for (let i = 0; i < n; i++) sim.step();
};
/** Facing east (+X), the way Red shoots, and west. */
const EAST = -Math.PI / 2;
const WEST = Math.PI / 2;

/** One a side (or two), with the ball dropped. Everyone but the first of each team is parked out of the way. */
function playing(size = 2) {
  const sim = new GameSim(testStreet);
  for (let i = 0; i < size; i++) sim.addPlayer(`p${i}`, `p${i}`);
  expect(sim.requestStartHockey("p0")).toBeNull();
  const on = (team: number) => [...sim.players.values()].filter((p) => p.team === team);
  steps(sim, HOCKEY.countdownTicks);
  expect(sim.phase).toBe(FightPhase.Playing);
  const red = on(0);
  const blue = on(1);
  red.forEach((p, i) => Object.assign(p.state, { x: 24 + i, z: 3.4 }));
  blue.forEach((p, i) => Object.assign(p.state, { x: 40 - i, z: -3.4 }));
  return { sim, red, blue, r: red[0]!, b: blue[0]! };
}
const put = (p: { state: { x: number; z: number } }, x: number, z: number) => Object.assign(p.state, { x, z });

describe("street hockey", () => {
  it("needs a rink, two players and someone on each side, and only one game at a time", () => {
    const sim = new GameSim(testStreet);
    sim.addPlayer("a", "a");
    expect(sim.requestStartHockey("a")).toMatch(/it takes 2/);
    const b = sim.addPlayer("b", "b");
    b.team = 0;
    expect(sim.requestStartHockey("a")).toMatch(/both teams/);
    b.team = 1;
    expect(sim.requestStartHockey("a")).toBeNull();
    expect(sim.requestStartHockey("b")).toMatch(/hockey game is already on/);
    expect(sim.requestStartHunt("b")).toMatch(/hockey game is already on/);
    expect(sim.requestSwitchTeam("b")).toMatch(/no changing sides/);
    expect(sim.requestCollect("a")).toMatch(/no snowballs/);
  });

  it("lines each team up in its own end and holds it there until the ball drops", () => {
    const sim = new GameSim(testStreet);
    const a = sim.addPlayer("a", "a");
    const b = sim.addPlayer("b", "b");
    a.snow = SnowState.Holding;
    sim.requestStartHockey("a");
    expect(a.snow).toBe(SnowState.None);
    expect(sim.ball).toMatchObject({ ...ground.centre, carrier: "" });
    for (let i = 1; i <= HOCKEY.countdownTicks - 1; i++) {
      sim.queueInput("a", input(i, { mz: 1, yaw: EAST, sprint: true }));
      sim.queueInput("b", input(i, { mz: 1, yaw: WEST, sprint: true }));
      sim.step();
    }
    expect(sim.phase).toBe(FightPhase.Countdown);
    for (const p of [a, b]) expect(inRect(ownHalf(ground, p.team), p.state.x, p.state.z)).toBe(true);
    expect(sim.ball.carrier).toBe("");
    // Then it is a race for it.
    for (let i = 0; i < 30; i++) {
      sim.queueInput("a", input(200 + i, { mz: 1, yaw: EAST, sprint: true }));
      sim.step();
    }
    expect(sim.ball.carrier).toBe("a");
  });

  it("puts a loose ball on the stick of whoever reaches it, and carries it in front of them, a little slower", () => {
    const { sim, r } = playing();
    put(r, ground.centre.x - 3, 0);
    for (let i = 1; i <= 20 && !sim.ball.carrier; i++) {
      sim.queueInput(r.id, input(i, { mz: 1, yaw: EAST }));
      sim.step();
    }
    expect(sim.ball.carrier).toBe(r.id);
    sim.queueInput(r.id, input(100, { mz: 1, yaw: EAST }));
    const from = r.state.x;
    steps(sim, 2);
    expect(sim.ball.x).toBeCloseTo(r.state.x + HOCKEY.carry, 3);
    expect(sim.ball.z).toBeCloseTo(HOCKEY.carrySide, 3);
    expect(r.state.x - from).toBeCloseTo((PLAYER.walkSpeed * HOCKEY.carrierPace) / 30, 4);
    expect(playPace(sim, r, false)).toBe(1);
  });

  it("scores when a shot goes in the open side of the net, and drops the ball again with the clock stopped", () => {
    const { sim, r } = playing();
    put(r, 36, 0);
    Object.assign(sim.ball, { x: 36.5, z: 0 });
    steps(sim, 1);
    expect(sim.ball.carrier).toBe(r.id);
    expect(sim.requestShoot("nobody", EAST, 1)).toMatch(/unknown/);
    expect(sim.requestShoot(r.id, EAST, 1)).toBeNull();
    expect(sim.requestShoot(r.id, EAST, 1)).toMatch(/do not have the ball/);
    const left = sim.phaseEndTick - sim.tick;
    let n = 0;
    while (sim.teamScores[0] === 0 && n++ < 60) sim.step();
    expect(sim.teamScores).toEqual([1, 0]);
    expect(r.score).toBe(1);
    expect(sim.takeHockeyNews()).toEqual([{ kind: "goal", by: r.id, team: 0 }]);
    expect(sim.phase).toBe(FightPhase.Countdown);
    expect(sim.ball).toMatchObject({ ...ground.centre, vx: 0, vz: 0, carrier: "" });
    expect(inRect(ownHalf(ground, 0), r.state.x, r.state.z)).toBe(true);
    steps(sim, HOCKEY.faceoffTicks);
    expect(sim.phase).toBe(FightPhase.Playing);
    expect(sim.phaseEndTick - sim.tick).toBe(left - n);
  });

  it("bounces a shot off the back and the posts of a net, and off the edge of the rink", () => {
    const { sim } = playing();
    // From behind the east net, at its back.
    Object.assign(sim.ball, { x: 43.5, z: 0, vx: -10, vz: 0 });
    steps(sim, 20);
    expect(sim.teamScores).toEqual([0, 0]);
    expect(sim.ball.x).toBeGreaterThan(42.35);
    // Wide of the post: it carries on to the end and comes back.
    Object.assign(sim.ball, { x: 36, z: 2, vx: 11, vz: 0 });
    steps(sim, 40);
    expect(sim.teamScores).toEqual([0, 0]);
    expect(sim.ball.x).toBeLessThan(ground.rink.maxX);
    expect(sim.ball.vx).toBeLessThanOrEqual(0);
    // At the post itself.
    Object.assign(sim.ball, { x: 39, z: 0.95, vx: 11, vz: 0 });
    steps(sim, 30);
    expect(sim.teamScores).toEqual([0, 0]);
    // And it stops on its own in the end.
    steps(sim, 200);
    expect(Math.hypot(sim.ball.vx, sim.ball.vz)).toBe(0);
    expect(inRect(ground.rink, sim.ball.x, sim.ball.z)).toBe(true);
  });

  it("lets a defender block a hard shot with their body, and take a soft one", () => {
    const { sim, r, b } = playing();
    put(r, 30, 0);
    put(b, 38, 0);
    Object.assign(sim.ball, { x: 30.5, z: 0 });
    steps(sim, 1);
    sim.requestShoot(r.id, EAST, 1);
    steps(sim, 12);
    // It came off them and back out: no goal, and too fast to have been caught.
    expect(sim.teamScores).toEqual([0, 0]);
    expect(sim.ball.x).toBeLessThan(38);
    steps(sim, 90);
    expect(sim.teamScores).toEqual([0, 0]);

    put(r, 30, 2);
    put(b, 36, 2);
    Object.assign(sim.ball, { x: 30.5, z: 2, vx: 0, vz: 0, carrier: "" });
    steps(sim, 1);
    expect(sim.ball.carrier).toBe(r.id);
    sim.requestShoot(r.id, EAST, 0);
    steps(sim, 30);
    expect(sim.ball.carrier).toBe(b.id);
  });

  it("lets the other team steal the ball by touching it, but not straight away, and not a teammate", () => {
    const { sim, red, blue } = playing(4);
    const [r, mate] = red as [(typeof red)[0], (typeof red)[0]];
    const b = blue[0]!;
    put(r, 30, 0);
    Object.assign(sim.ball, { x: 30.5, z: 0 });
    steps(sim, 1);
    expect(sim.ball.carrier).toBe(r.id);
    r.yaw = EAST;
    put(mate, 31.2, 0.3);
    put(b, 31.3, -0.3);
    steps(sim, HOCKEY.protectTicks - 2);
    expect(sim.ball.carrier).toBe(r.id);
    steps(sim, 3);
    expect(sim.ball.carrier).toBe(b.id);
    // The one who lost it cannot poke it straight back.
    b.yaw = WEST;
    steps(sim, HOCKEY.protectTicks + 2);
    expect(sim.ball.carrier).toBe(b.id);
  });

  it("counts an own goal for the other team, with nobody's name on it", () => {
    const { sim, r } = playing();
    put(r, 26, 0);
    Object.assign(sim.ball, { x: 25.5, z: 0 });
    steps(sim, 1);
    sim.requestShoot(r.id, WEST, 1);
    steps(sim, 30);
    expect(sim.teamScores).toEqual([0, 1]);
    expect(r.score).toBe(0);
    expect(sim.takeHockeyNews()).toEqual([{ kind: "goal", by: "", team: 1 }]);
  });

  it("ends at five goals, or when the clock runs out, and then the room is free again", () => {
    const { sim, r } = playing();
    for (let g = 0; g < HOCKEY.goalsToWin; g++) {
      while (sim.phase !== FightPhase.Playing) sim.step();
      put(r, 38, 0);
      Object.assign(sim.ball, { x: 38.5, z: 0, vx: 0, vz: 0, carrier: "" });
      steps(sim, 1);
      sim.requestShoot(r.id, EAST, 1);
      steps(sim, 20);
    }
    expect(sim.teamScores).toEqual([HOCKEY.goalsToWin, 0]);
    expect(sim.phase).toBe(FightPhase.Over);
    steps(sim, HOCKEY.resultsTicks);
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(sim.requestStartFight(r.id)).toBeNull();

    const timed = playing();
    steps(timed.sim, HOCKEY.roundTicks);
    expect(timed.sim.phase).toBe(FightPhase.Over);
    expect(timed.sim.teamScores).toEqual([0, 0]);
  });

  it("is off if a team is left with nobody, and a dropped ball when the carrier leaves", () => {
    const { sim, red, blue } = playing(4);
    put(red[0]!, 30, 0);
    Object.assign(sim.ball, { x: 30.5, z: 0 });
    steps(sim, 1);
    expect(sim.ball.carrier).toBe(red[0]!.id);
    sim.removePlayer(red[0]!.id);
    steps(sim, 1);
    expect(sim.ball.carrier).toBe("");
    expect(sim.phase).toBe(FightPhase.Playing);
    for (const p of blue) sim.removePlayer(p.id);
    steps(sim, 1);
    expect(sim.phase).toBe(FightPhase.Idle);
    expect(sim.takeHockeyNews()).toEqual([{ kind: "off", by: "", team: 0 }]);
  });

  it.each([0, 1])("has two rinks in town (%i): nets inside, face-off lines in each team's end, nothing on the spots", (n) => {
    expect(lansdale.hockey!.map((r) => r.label)).toEqual(["Bank lot", "Pool court"]);
    const rink = lansdale.hockey![n]!;
    const sim = new GameSim(lansdale);
    for (let i = 0; i < 10; i++) sim.addPlayer(`p${i}`, `p${i}`);
    expect(sim.requestStartHockey("p0", 2)).toMatch(/nowhere to play/);
    expect(sim.requestStartHockey("p0", n)).toBeNull();
    expect(sim.rink).toBe(n);
    for (const g of rink.goals) expect(inRect(rink.rink, (g.net.minX + g.net.maxX) / 2, (g.net.minZ + g.net.maxZ) / 2)).toBe(true);
    const spots = new Set<string>();
    for (const p of sim.players.values()) {
      expect(inRect(ownHalf(rink, p.team), p.state.x, p.state.z)).toBe(true);
      spots.add(`${p.state.x},${p.state.z}`);
    }
    expect(spots.size).toBe(10);
    // Nobody is standing in something: a step leaves them where they were put.
    const before = [...sim.players.values()].map((p) => ({ ...p.state }));
    for (const p of sim.players.values()) sim.queueInput(p.id, input(1));
    sim.step();
    [...sim.players.values()].forEach((p, i) => expect(Math.hypot(p.state.x - before[i]!.x, p.state.z - before[i]!.z)).toBeLessThan(1e-9));
    // A shot from the face-off spot straight at the east net goes in.
    steps(sim, HOCKEY.countdownTicks);
    for (const p of sim.players.values()) put(p, rink.centre.x - 4 + p.slot * 0.9, rink.rink.minZ + 1);
    Object.assign(sim.ball, { x: rink.centre.x, z: rink.centre.z, vx: 20, vz: 0 });
    steps(sim, 40);
    expect(sim.teamScores).toEqual([1, 0]);
    // And one hit wide comes back off whatever is behind the net: it never leaves the rink.
    while (sim.phase !== FightPhase.Playing) sim.step();
    for (const p of sim.players.values()) put(p, rink.centre.x - 4 + p.slot * 0.9, rink.rink.minZ + 1);
    Object.assign(sim.ball, { x: rink.centre.x, z: rink.centre.z + 3, vx: -21, vz: 0, carrier: "" });
    for (let i = 0; i < 60; i++) {
      sim.step();
      expect(inRect(rink.rink, sim.ball.x, sim.ball.z)).toBe(true);
    }
    expect(sim.teamScores).toEqual([1, 0]);
  });
});

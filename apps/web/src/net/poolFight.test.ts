import { expect, test } from "vitest";
import { DriverMode, GameSim, SnowState } from "@lansdale/shared";
import { lansdale } from "@lansdale/world";
import { PoolFight, poolFightView } from "./poolFight";

test("three nearby kids pack, exchange throws, and leave when the player moves away", () => {
  const sim = new GameSim(lansdale), fight = new PoolFight();
  const me = sim.addPlayer("solo", "Me", "patrick");
  Object.assign(me.state, {x:0,z:0});
  fight.step(sim, me);
  expect(sim.players.size).toBe(1);
  Object.assign(me.state, poolFightView);
  const packing = new Set(), throws = new Set();
  let hits = 0;
  for (let i=0;i<900;i++) {
    fight.step(sim,me);
    sim.step();
    for (const p of sim.players.values()) if (p.snow === SnowState.Collecting) packing.add(p.id);
    for (const sb of sim.snowballs.values()) throws.add(sb.owner);
    for (const e of sim.events) {
      if (e.kind === "player") hits++;
      expect(e.target).not.toBe(me.id);
    }
  }
  expect(new Set([...sim.players.values()].map(p => p.character)).size).toBe(4);
  expect(packing.size).toBe(3);
  expect(throws.size).toBe(3);
  expect(hits).toBeGreaterThan(0);
  me.state.z += 70;
  fight.step(sim,me);
  expect(sim.players.size).toBe(1);
  expect(sim.snowballs.size).toBe(0);
});

test("a player can pack on arrival, hit a kid and draw return fire", () => {
  const sim = new GameSim(lansdale), fight = new PoolFight();
  const me = sim.addPlayer("solo", "Me");
  Object.assign(me.state, poolFightView);
  const step = () => { fight.step(sim,me); sim.step(); };
  step();
  expect(sim.requestCollect(me.id)).toBeNull();
  while (sim.tick < 91) step();
  Object.assign(me.state, {x:-107.3, y:0, z:657});
  expect(sim.requestThrow(me.id, 0, 0, 1)).toBeNull();
  const hits = new Set();
  for (let i = 0; i < 360; i++) {
    step();
    for (const e of sim.events) if (e.kind === "player") hits.add(e.by + ">" + e.target);
  }
  expect(hits).toContain("solo>pool-kid-0");
  expect(hits).toContain("pool-kid-0>solo");
});

test("a nearby chasing driver sends a kid around the bank to cover", () => {
  const sim = new GameSim(lansdale), fight = new PoolFight();
  const me = sim.addPlayer("solo", "Me");
  Object.assign(me.state, poolFightView);
  for (let i = 0; i < 95; i++) {
    fight.step(sim, me);
    sim.step();
  }
  const kid = sim.players.get("pool-kid-0")!;
  expect(kid.state.x).toBeGreaterThan(-110);
  const driver = sim.drivers[0]!;
  driver.mode = DriverMode.Chasing;
  driver.target = kid.id;
  Object.assign(driver.state, { x: -102, z: 652 });
  fight.step(sim, me);
  driver.mode = DriverMode.Inside;
  sim.step();
  for (let i = 0; i < 38; i++) {
    fight.step(sim, me);
    sim.step();
  }
  expect(kid.state.x).toBeLessThan(-113);
});

test("closing time clears the kids and their throws even if the player stays", () => {
  const sim = new GameSim(lansdale), fight = new PoolFight();
  const me = sim.addPlayer("solo", "Me");
  Object.assign(me.state, poolFightView);
  for (let i = 0; i < 900 && !sim.snowballs.size; i++) {
    fight.step(sim, me);
    sim.step();
  }
  expect(sim.snowballs.size).toBeGreaterThan(0);
  fight.step(sim, me, false);
  expect(sim.players.size).toBe(1);
  expect(sim.snowballs.size).toBe(0);
});

test("pool turnout changes while the player stays nearby", () => {
  const sim = new GameSim(lansdale), fight = new PoolFight();
  const me = sim.addPlayer("solo", "Me", "patrick");
  Object.assign(me.state, poolFightView);
  for (const count of [3,2,3]) {
    fight.step(sim, me, true, count);
    expect(sim.players.size).toBe(count+1);
  }
});

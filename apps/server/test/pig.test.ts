import { describe, expect, it } from "vitest";
import { PIG, PLAYER, PigMode, onPoolIce, type PigNews, type PlayerInput } from "@lansdale/shared";
import { POOL, lansdale, testStreet } from "@lansdale/world";
import { GameSim } from "../src/sim/GameSim";

const input = (seq: number, over: Partial<PlayerInput> = {}): PlayerInput => ({ seq, mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, ...over });
const put = (p: { state: { x: number; z: number } }, x: number, z: number) => Object.assign(p.state, { x, z });

/** Two kids standing either side of the pig in its corner, and everything that has happened to it since. */
function atThePig() {
  const sim = new GameSim(lansdale);
  const home = lansdale.pig!.home;
  const a = sim.addPlayer("a", "Ann");
  const b = sim.addPlayer("b", "Bob");
  put(a, home.x + 0.9, home.z + 0.6);
  put(b, home.x + 0.3, home.z + 1.3);
  const news: PigNews[] = [];
  let seq = 0;
  /** Step `n` ticks with both of them doing the same thing. */
  const run = (n: number, over: Partial<PlayerInput> = {}) => {
    for (let i = 0; i < n; i++) {
      seq++;
      sim.queueInput("a", input(seq, over));
      sim.queueInput("b", input(seq, over));
      sim.step();
      news.push(...sim.takePigNews());
    }
  };
  return { sim, a, b, news, run, home };
}

describe("the ceramic pig", () => {
  it("stands in the corner of the pool fence, off the ice", () => {
    const { sim, home } = atThePig();
    expect(sim.pig).toMatchObject({ x: home.x, z: home.z, mode: PigMode.Resting, holders: [] });
    expect(onPoolIce(lansdale, home.x, home.z)).toBe(false);
    const fences = lansdale.boxes.filter((o) => o.id.startsWith("pool-fence"));
    const gap = (lo: number, hi: number, v: number) => Math.max(lo - v, v - hi, 0);
    const near = fences.filter((f) => Math.hypot(gap(f.x - f.hx, f.x + f.hx, home.x), gap(f.z - f.hz, f.z + f.hz, home.z)) < 2.5);
    expect(near.length).toBe(2);
  });

  it("will not budge for one kid", () => {
    const { sim, a, run } = atThePig();
    expect(sim.requestUse("a")).toBeNull();
    run(30);
    expect(sim.pig.holders).toEqual(["a"]);
    expect(sim.pig.mode).toBe(PigMode.Resting);
    expect(sim.requestHeave("a", 0)).toBe("you are not carrying the pig");
    // Nor can they pack a snowball with a hand on it; and wandering off lets go.
    expect(sim.requestCollect("a")).toBe("your hands are full of pig");
    put(a, a.state.x + PIG.leash + 2, a.state.z);
    run(2);
    expect(sim.pig.holders).toEqual([]);
  });

  it("comes up when a second kid grabs it, goes where they go, slowly, and comes down when one lets go", () => {
    const { sim, a, news, run, home } = atThePig();
    expect(sim.requestUse("a")).toBeNull();
    expect(sim.requestUse("b")).toBeNull();
    run(1);
    expect(sim.pig.mode).toBe(PigMode.Held);
    expect(news.map((n) => n.kind)).toEqual(["up"]);
    expect(sim.pig.y).toBeCloseTo(PIG.carryHeight);
    // North along the fence, away from 4th St: +X.
    const x0 = a.state.x;
    run(60, { mz: 1, yaw: -Math.PI / 2, sprint: true });
    const went = a.state.x - x0;
    expect(went).toBeGreaterThan(PLAYER.runSpeed * PIG.pace * 2 * 0.9);
    expect(went).toBeLessThan(PLAYER.runSpeed * PIG.pace * 2 * 1.1);
    expect(sim.pig.x).toBeCloseTo(home.x + 0.6 + went, 1);
    expect(sim.requestUse("b")).toBeNull();
    run(1);
    expect(sim.pig).toMatchObject({ mode: PigMode.Resting, y: 0, holders: ["a"] });
    expect(news.map((n) => n.kind)).toEqual(["up", "down"]);
  });

  it("thrown on the ground, lands with a thud and can be picked up again", () => {
    const { sim, news, run } = atThePig();
    sim.requestUse("a");
    sim.requestUse("b");
    run(1);
    expect(sim.requestHeave("a", -Math.PI / 2)).toBeNull();
    expect(sim.pig.mode).toBe(PigMode.Flying);
    const x0 = sim.pig.x;
    run(40);
    expect(sim.pig.mode).toBe(PigMode.Resting);
    expect(sim.pig.x - x0).toBeGreaterThan(2);
    expect(sim.pig.x - x0).toBeLessThan(4);
    expect(news.at(-1)).toEqual({ kind: "thud", by: ["a", "b"] });
    expect(sim.pig.holders).toEqual([]);
  });

  it("thrown onto the pool, goes through the ice; later it is back in its corner", () => {
    const { sim, a, b, news, run, home } = atThePig();
    // On the deck beside the diving well, facing it.
    const deep = POOL.deep;
    put(a, deep.minX + 4, deep.minZ - 1.2);
    put(b, deep.minX + 5, deep.minZ - 1.2);
    Object.assign(sim.pig, { x: deep.minX + 4.5, z: deep.minZ - 1.2 });
    sim.requestUse("a");
    sim.requestUse("b");
    run(1);
    expect(sim.pig.mode).toBe(PigMode.Held);
    expect(sim.requestHeave("b", Math.PI)).toBeNull();
    run(40);
    expect(sim.pig.mode).toBe(PigMode.Sunk);
    expect(news.at(-1)).toEqual({ kind: "splash", by: ["a", "b"] });
    expect(inside(deep, sim.pig.holeX, sim.pig.holeZ)).toBe(true);
    expect(sim.requestUse("a")).not.toBeNull();
    run(PIG.sunkTicks);
    expect(sim.pig).toMatchObject({ x: home.x, z: home.z, mode: PigMode.Resting });
    expect(news.at(-1)!.kind).toBe("back");
  });

  it("is not in a world without one", () => {
    const sim = new GameSim(testStreet);
    sim.addPlayer("a", "Ann");
    sim.step();
    expect(sim.takePigNews()).toEqual([]);
    expect(sim.requestHeave("a", 0)).toBe("you are not carrying the pig");
  });
});

const inside = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;

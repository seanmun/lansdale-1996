import { describe, expect, it } from "vitest";
import { PLAYER, TICK_RATE, CarMode, DRIVER, DriverMode, FIGHT, FightPhase, HUNT, SNOW, SnowState, driverOut, type DriverNews, type PlayerInput } from "@lansdale/shared";
import { testStreet } from "@lansdale/world";
import { GameSim } from "../src/sim/GameSim";

const input = (seq: number, over: Partial<PlayerInput> = {}): PlayerInput => ({ seq, mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, ...over });
const steps = (sim: GameSim, n: number) => {
  for (let i = 0; i < n; i++) sim.step();
};
const put = (p: { state: { x: number; z: number } }, x: number, z: number) => Object.assign(p.state, { x, z });

/** A snowball from `id`, standing where they are, straight at the car as it passes in the near lane. */
function hitTheCar(sim: GameSim, id: string): void {
  const p = sim.players.get(id)!;
  let guard = 0;
  while (!(sim.car.wp === 1 && sim.car.x > p.state.x - 1.5 && sim.car.x < p.state.x + 0.5)) {
    sim.step();
    if (++guard > 4000) throw new Error("the car never came");
  }
  p.snow = SnowState.Holding;
  expect(sim.requestThrow(id, 0, 0.05)).toBeNull();
  for (let i = 0; i < SNOW.lifetimeTicks; i++) {
    sim.step();
    if (sim.events.some((e) => e.kind === "car")) return;
  }
  throw new Error("missed the car");
}

/** One kid on the lawn beside the street who has just hit the car, and everything the driver has said since. */
function provoked(others: string[] = []) {
  const sim = new GameSim(testStreet);
  const a = sim.addPlayer("a", "Ann");
  for (const id of others) put(sim.addPlayer(id, id), 30, 20);
  put(a, 0, 8);
  const news: DriverNews[] = [];
  const run = (n: number, each?: (i: number) => void) => {
    for (let i = 0; i < n; i++) {
      each?.(i);
      sim.step();
      news.push(...sim.takeDriverNews());
    }
  };
  hitTheCar(sim, "a");
  return { sim, a, d: sim.drivers[0]!, news, run };
}

describe("angry drivers", () => {
  it("stops, gets out and catches a kid who just stands there", () => {
    const { sim, a, d, news, run } = provoked();
    expect(d.mode).toBe(DriverMode.GettingOut);
    run(90);
    expect(sim.car.speed).toBe(0);
    expect(news[0]).toEqual({ kind: "out", driver: 0, target: "a" });
    run(300);
    expect(news.map((n) => n.kind)).toEqual(["out", "caught"]);
    expect(a.caughtUntil).toBeGreaterThan(sim.tick);
    // Held: no walking off, no jumping, no packing, no hiding.
    const at = { ...a.state };
    run(30, (i) => sim.queueInput("a", input(i + 1, { mz: 1, sprint: true, jump: true })));
    expect(a.state.x).toBe(at.x);
    expect(a.state.z).toBe(at.z);
    expect(a.state.y).toBe(0);
    expect(sim.requestCollect("a")).toMatch(/driver/);
    // Then let go, back where they came in; and he is back in the car, which drives on.
    run(DRIVER.caughtTicks);
    expect(a.caughtUntil).toBe(0);
    expect(a.state.x).toBe(testStreet.spawns[0]!.x);
    expect(a.state.z).toBe(testStreet.spawns[0]!.z);
    run(DRIVER.returnTicks);
    expect(d.mode).toBe(DriverMode.Inside);
    expect(sim.car.mode).toBe(CarMode.Driving);
  });

  it("never gains on a kid who keeps running, dives at one who stops, and a snowball floors him", () => {
    const { sim, a, d, run } = provoked();
    run(60);
    expect(d.mode).toBe(DriverMode.Chasing);
    // Along the lawn, away from him.
    const yaw = -Math.PI / 2;
    put(a, d.state.x + 20, 12);
    const gap = () => Math.hypot(a.state.x - d.state.x, a.state.z - d.state.z);
    let seq = 0;
    const flee = () => sim.queueInput("a", input(++seq, { mz: 1, sprint: true, yaw }));
    run(30, flee);
    const before = gap();
    run(60, flee);
    expect(gap()).toBeGreaterThan(before);
    // One in the chest puts him on his back for ten seconds; then he is up and after whoever threw it.
    a.snow = SnowState.Holding;
    put(a, d.state.x + 6, d.state.z);
    expect(sim.requestThrow("a", Math.PI / 2, 0)).toBeNull();
    run(12);
    expect(d.mode).toBe(DriverMode.Floored);
    const fell = { ...d.state };
    run(DRIVER.knockTicks - 20, flee);
    expect(d.mode).toBe(DriverMode.Floored);
    expect(d.state.x).toBe(fell.x);
    expect(d.state.z).toBe(fell.z);
    run(20);
    expect(d.mode).toBe(DriverMode.Chasing);
    expect(d.target).toBe("a");
    // He is still coming a long while later.
    for (let t = 0; t < 900; t += 10) {
      put(a, d.state.x + 30, d.state.z > 0 ? -12 : 12);
      run(10);
    }
    expect(d.mode).toBe(DriverMode.Chasing);
    // A kid who steps aside as he dives leaves him face down in the snow; then he is up again.
    put(a, d.state.x, d.state.z + DRIVER.tackleRange - 0.2);
    run(2);
    expect(d.mode).toBe(DriverMode.Tackling);
    put(a, d.state.x - 8, d.state.z);
    run(DRIVER.tackleTicks);
    expect(d.mode).toBe(DriverMode.Down);
    expect(a.caughtUntil).toBe(0);
    const lay = { ...d.state };
    run(DRIVER.downTicks - 5);
    expect(d.state.x).toBe(lay.x);
    run(10);
    expect(d.mode).toBe(DriverMode.Chasing);
  });

  it("gives up on a kid he cannot catch, and loses one he cannot see", () => {
    const far = provoked();
    far.run(60);
    // Out of reach on the far side of the street, in plain view.
    for (let t = 0; t < DRIVER.chaseTicks + 10; t += 10) {
      put(far.a, far.d.state.x + 30, far.d.state.z > 0 ? -12 : 12);
      far.run(10);
    }
    expect(far.news.map((n) => n.kind)).toEqual(["out", "quit"]);
    expect(far.d.mode).toBe(DriverMode.Returning);
    expect(far.a.caughtUntil).toBe(0);

    // In the trash can round the side of house A.
    const hid = provoked();
    hid.run(60);
    put(hid.a, -6, -19);
    expect(hid.sim.requestUse("a")).toBeNull();
    expect(hid.a.hide).toBeGreaterThan(0);
    hid.run(DRIVER.lostTicks + 30);
    expect(hid.news.map((n) => n.kind)).toEqual(["out", "lost"]);
    hid.run(DRIVER.returnTicks);
    expect(hid.d.mode).toBe(DriverMode.Inside);
    expect(hid.a.caughtUntil).toBe(0);
  });

  it("turns on whoever hits him, and getting caught costs points in a fight", () => {
    const { sim, a, d, news, run } = provoked(["b"]);
    const b = sim.players.get("b")!;
    expect(sim.requestStartFight("a")).toBeNull();
    // A keeps well ahead of him while the fight counts down.
    run(FIGHT.countdownTicks + 45, () => driverOut(d) && put(a, d.state.x + 25, 12));
    expect(sim.phase).toBe(FightPhase.Playing);
    expect(d.mode).toBe(DriverMode.Chasing);
    a.score = 5;
    b.score = 1;
    put(a, d.state.x + 25, d.state.z);
    run(10);
    // B steps into his path and lets him have it.
    b.snow = SnowState.Holding;
    put(b, d.state.x + 5, d.state.z);
    expect(sim.requestThrow("b", Math.PI / 2, 0, 1)).toBeNull();
    run(8);
    expect(d.target).toBe("b");
    expect(d.mode).toBe(DriverMode.Floored);
    run(DRIVER.knockTicks + 200);
    expect(news.at(-1)).toEqual({ kind: "caught", driver: 0, target: "b" });
    expect(b.score).toBe(0);
    expect(a.score).toBe(5);
  });

  it("stays in the car during a man hunt, and lets go of anyone when one starts", () => {
    const { sim, a, d, run } = provoked(["b"]);
    run(300);
    expect(a.caughtUntil).toBeGreaterThan(0);
    sim.players.get("b")!.team = 1 - a.team;
    expect(sim.requestStartHunt("a")).toBeNull();
    run(2);
    expect(a.caughtUntil).toBe(0);
    expect(d.mode).toBe(DriverMode.Inside);
    run(HUNT.countTicks + 5);
    sim.players.get("b")!.snow = SnowState.Holding;
    put(sim.players.get("b")!, 0, 8);
    hitTheCar(sim, "b");
    run(120);
    expect(d.mode).toBe(DriverMode.Inside);
  });
});

it("a dismounted snowmobile rider closes on a sprinter while a truck driver falls behind",()=>{
  const sim = new GameSim({...testStreet,trafficRoutes:[testStreet.carRoute]});
  const target = sim.addPlayer("kid","Kid");
  put(target,0,12);
  for (const kind of ["pickup","snowmobile"]) {
    const index = sim.vehicles.findIndex(v=>v.kind===kind)+1;
    expect(index).toBeGreaterThan(0);
    const d = sim.drivers[index]!;
    put(d,0,4);
    Object.assign(d,{mode:DriverMode.Chasing,target:"kid",seenX:0,seenZ:12,until:1000});
    sim.step();
    const speed = (d.state.z-4)*TICK_RATE;
    if (kind==="pickup") expect(speed).toBeLessThan(PLAYER.runSpeed);
    else expect(speed).toBeGreaterThan(PLAYER.runSpeed);
    d.mode = DriverMode.Inside;
  }
});

it("only a second thrower can knock a pursuing rider down",()=>{
  for (const shooter of ["kid","friend"]) {
    const sim = new GameSim({...testStreet,trafficRoutes:[testStreet.carRoute]});
    const kid = sim.addPlayer("kid","Kid");
    const friend = sim.addPlayer("friend","Friend");
    put(kid,shooter==="kid"?6:14,12);
    put(friend,shooter==="friend"?6:14,12);
    const index = sim.vehicles.findIndex(v=>v.kind==="snowmobile")+1;
    const rider = sim.drivers[index]!;
    put(rider,0,12);
    Object.assign(rider,{mode:DriverMode.Chasing,target:"kid",seenX:kid.state.x,seenZ:12,until:1000});
    sim.players.get(shooter)!.snow=SnowState.Holding;
    expect(sim.requestThrow(shooter,Math.PI/2,0)).toBeNull();
    const hits = [];
    for (let i=0;i<10;i++) {
      sim.step();
      hits.push(...sim.events);
    }
    expect(hits.some(h=>h.target==="driver-"+(index+1))).toBe(true);
    expect(rider.mode).toBe(shooter==="kid"?DriverMode.Chasing:DriverMode.Floored);
  }
});

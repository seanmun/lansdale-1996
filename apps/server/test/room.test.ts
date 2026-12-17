import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "@colyseus/core";
import { DT, FightPhase, JoinError, MAX_PLAYERS, Msg, PLAYER, PROTOCOL_VERSION, SNOW, SnowState } from "@lansdale/shared";
import { startServer } from "../src/app";
import { LansdaleRoom } from "../src/rooms/LansdaleRoom";
import { Bot, sleep, waitFor } from "./support/bot";

const PORT = 2601;
const URL = `ws://localhost:${PORT}`;
let server: Server;
let bots: Bot[] = [];
let n = 0;
const code = () => `TEST-${++n}`;

async function party(size: number, roomCode = code()): Promise<Bot[]> {
  const host = await Bot.create(URL, "p1", roomCode);
  const rest = [];
  for (let i = 1; i < size; i++) rest.push(await Bot.join(URL, roomCode, `p${i + 1}`));
  const all = [host, ...rest];
  bots.push(...all);
  await waitFor(() => all.every((b) => b.state?.players?.size === size && b.predictor), "everyone to see everyone");
  return all;
}

/** Walk off the shovelled sidewalk onto the lawn and pack a snowball. */
async function armed(bot: Bot): Promise<void> {
  await bot.run(24, { mz: -1 }); // spawn faces the road; back up ~3.6 m onto the snow
  await bot.settled();
  bot.room.send(Msg.CollectSnow);
  await waitFor(() => bot.me?.snow === SnowState.Holding, "snowball to be packed");
}

beforeAll(async () => {
  server = await startServer({ port: PORT, quiet: true });
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});
afterEach(async () => {
  await Promise.allSettled(bots.map((b) => b.leave()));
  bots = [];
  LansdaleRoom.reconnectSeconds = 20;
});

describe("joining", () => {
  it("puts four clients in one room where everyone sees everyone", async () => {
    const all = await party(4);
    const ids = all.map((b) => b.id).sort();
    for (const b of all) {
      expect([...b.state.players.keys()].sort()).toEqual(ids);
      expect(b.room.roomId).toBe(all[0]!.room.roomId);
    }
    const slots = [...all[0]!.state.players.values()].map((p) => p.slot).sort();
    expect(slots).toEqual([0, 1, 2, 3]);
    expect([...all[3]!.state.players.values()].map((p) => p.name).sort()).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("holds a full room and turns away one more", async () => {
    const all = await party(MAX_PLAYERS);
    await expect(Bot.join(URL, all[0]!.room.roomId, "extra")).rejects.toThrow();
    await sleep(100);
    expect(all[0]!.state.players.size).toBe(MAX_PLAYERS);
  });

  it("rejects a client built against a different protocol version", async () => {
    const [host] = await party(1);
    await expect(Bot.join(URL, host!.room.roomId, "old", PROTOCOL_VERSION + 1)).rejects.toMatchObject({
      code: JoinError.VersionMismatch,
    });
    expect(host!.state.players.size).toBe(1);
  });

  it("rejects unknown rooms, duplicate room codes and bad room codes", async () => {
    await expect(Bot.join(URL, "NO-SUCH-ROOM", "x")).rejects.toThrow();
    const [host] = await party(1);
    await expect(Bot.create(URL, "x", host!.room.roomId)).rejects.toThrow();
    await expect(Bot.create(URL, "x", "bad code!")).rejects.toThrow();
  });

  it("answers for a missing room with a status that Cloudflare passes through", async () => {
    const res = await fetch(`http://localhost:${PORT}/matchmake/joinById/NO-SUCH-ROOM`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(404);
    // The client tells "create it" from a real failure by these words.
    expect(await res.text()).toMatch(/not found/);
  });

  it("cleans up player names", async () => {
    const roomCode = code();
    const host = await Bot.create(URL, "  A very long name indeed\u0007  ", roomCode);
    bots.push(host);
    await waitFor(() => host.me, "state");
    expect(host.me!.name).toBe("A very long name");
  });

  it("gives a late joiner the current state", async () => {
    const [host] = await party(1);
    await armed(host!);
    host!.room.send(Msg.ThrowSnowball, { yaw: 0, pitch: 1.2 }); // lobbed high: stays up a couple of seconds
    await waitFor(() => host!.state.snowballs.size === 1, "snowball in flight");

    const late = await Bot.join(URL, host!.room.roomId, "late");
    bots.push(late);
    await waitFor(() => late.state?.players?.size === 2, "late joiner state");
    const seen = late.state.players.get(host!.id)!;
    expect(seen.z).toBeGreaterThan(9); // where the host walked to, not the spawn point
    expect(late.state.snowballs.size).toBe(1);
    expect(late.state.car.x).not.toBe(-50); // the car has been driving
    expect(late.state.tick).toBeGreaterThan(30);
  });
});

describe("movement", () => {
  it("is simulated by the server from inputs and acknowledged", async () => {
    const [a, b] = await party(2);
    const z0 = a!.me!.z;
    await a!.run(30, { mz: 1 });
    await a!.settled();
    expect(z0 - a!.me!.z).toBeCloseTo(PLAYER.walkSpeed, 2);
    expect(a!.me!.seq).toBe(30);
    // The prediction matched the server: nothing needed correcting.
    expect(a!.predictor!.maxCorrection).toBeLessThan(0.01);
    await waitFor(() => Math.abs(b!.state.players.get(a!.id)!.z - a!.me!.z) < 1e-6, "other client to see the move");
  });

  it("cannot be sped up by flooding inputs", async () => {
    const [a] = await party(1);
    await waitFor(() => a!.me, "state");
    const z0 = a!.me!.z;
    for (let seq = 1; seq <= 200; seq++) {
      a!.room.send(Msg.Input, { seq, mx: 0, mz: 1, yaw: 0, jump: false, sprint: true });
    }
    await sleep(1000);
    const moved = z0 - a!.me!.z;
    // 200 sprint inputs would be 50 m if trusted. The road is in the way of nothing here:
    // the only limit is the server's input budget (~1.1 s worth plus the queue).
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(PLAYER.runSpeed * 1.6);
  });

  it("ignores malformed and unknown messages without crashing or kicking", async () => {
    const [a, b] = await party(2);
    const before = { x: a!.me!.x, z: a!.me!.z };
    const junk: unknown[] = [null, "x", 42, [], {}, { seq: "1" }, { seq: 1, mx: NaN, mz: 0, yaw: 0, jump: false, sprint: false },
      { seq: 2, mx: 1e9, mz: 0, yaw: 0, jump: false, sprint: false }, { seq: 3, mx: 0, mz: 1, yaw: Infinity, jump: false, sprint: false }];
    for (const j of junk) {
      a!.room.send(Msg.Input, j);
      a!.room.send(Msg.ThrowSnowball, j);
      a!.room.send(Msg.CollectSnow, j);
    }
    a!.room.send("teleport", { x: 1000, y: 1000, z: 1000 });
    a!.room.send("snowballImpact", { kind: "car" });
    await sleep(300);
    expect(a!.me).toMatchObject(before);
    expect(a!.errors).toEqual([]);
    expect(b!.impacts).toEqual([]);
    expect(b!.state.players.size).toBe(2);
    // Still a working room afterwards.
    await a!.run(10, { mz: 1 });
    await a!.settled();
    expect(a!.me!.z).toBeLessThan(before.z);
  });
});

describe("snowballs", () => {
  it("cannot be thrown without collecting one first", async () => {
    const [a, b] = await party(2);
    a!.room.send(Msg.ThrowSnowball, { yaw: 0, pitch: 0 });
    await waitFor(() => a!.rejections.length === 1, "rejection");
    expect(a!.rejections[0]).toEqual({ action: "throwSnowball", reason: "no snowball" });
    expect(b!.state.snowballs.size).toBe(0);
  });

  it("cannot be collected on the shovelled sidewalk", async () => {
    const [a] = await party(1);
    a!.room.send(Msg.CollectSnow);
    await waitFor(() => a!.rejections.length === 1, "rejection");
    expect(a!.rejections[0]).toEqual({ action: "collectSnow", reason: "no snow here" });
    expect(a!.me!.snow).toBe(SnowState.None);
  });

  it("shows every client the same flight and the same impact, exactly once", async () => {
    const all = await party(4);
    const a = all[0]!;
    await armed(a);
    for (const b of all) expect(b.state.players.get(a.id)!.snow).toBe(SnowState.Holding);

    a.room.send(Msg.ThrowSnowball, { yaw: 0, pitch: 0.3 });
    await waitFor(() => all.every((b) => b.state.snowballs.size === 1), "everyone to see the snowball");
    const flights = all.map((b) => {
      const [id, s] = [...b.state.snowballs.entries()][0]!;
      return { id, owner: s.owner, ox: s.ox, oy: s.oy, oz: s.oz, spawnTick: s.spawnTick };
    });
    for (const f of flights) expect(f).toEqual(flights[0]);
    expect(flights[0]!.owner).toBe(a.id);

    await waitFor(() => all.every((b) => b.impacts.length === 1), "everyone to see the impact");
    for (const b of all) {
      expect(b.impacts[0]).toEqual(all[0]!.impacts[0]);
      expect(b.state.snowballs.size).toBe(0);
    }
    expect(a.impacts[0]).toMatchObject({ by: a.id, snowballId: Number(flights[0]!.id) });
    expect(a.me!.snow).toBe(SnowState.None);

    // The hand is empty again: a second throw is refused until another is packed.
    a.room.send(Msg.ThrowSnowball, { yaw: 0, pitch: 0.3 });
    await waitFor(() => a.rejections.length === 1, "second throw to be refused");
    await sleep(SNOW.lifetimeTicks * DT * 200);
    for (const b of all) expect(b.impacts).toHaveLength(1);
  });
});

describe("the snowball fight", () => {
  it("refuses to start with one player, then starts for everyone in the room", async () => {
    const [alone] = await party(1);
    alone!.room.send(Msg.StartFight);
    await waitFor(() => alone!.rejections.some((r) => r.action === "startFight"), "the refusal");
    expect((alone!.state as any).phase).toBe(FightPhase.Idle);

    const [a, b] = await party(2);
    b!.room.send(Msg.StartFight);
    await waitFor(() => (a!.state as any).phase === FightPhase.Countdown && (b!.state as any).phase === FightPhase.Countdown, "the countdown");
    expect((a!.state as any).phaseEndTick).toBeGreaterThan(a!.state.tick);
    expect((a!.me as any).score).toBe(0);
    a!.room.send(Msg.StartFight);
    await waitFor(() => a!.rejections.some((r) => r.action === "startFight"), "the second start to be refused");
    await waitFor(() => (a!.state as any).phase === FightPhase.Playing, "the round to begin", 5000);
  });
});

describe("a team fight", () => {
  it("tells everyone who is on which side, and that it is teams", async () => {
    const [a, b] = await party(2);
    const teamOf = (bot: Bot) => (bot.me as any).team;
    expect([teamOf(a!), teamOf(b!)]).toEqual([0, 1]);
    a!.room.send(Msg.SwitchTeam);
    await waitFor(() => teamOf(a!) === 1, "the change of side");
    a!.room.send(Msg.StartFight, { teams: true });
    await waitFor(() => a!.rejections.some((r) => /both teams/.test(r.reason)), "the one-sided fight to be refused");
    b!.room.send(Msg.SwitchTeam);
    await waitFor(() => teamOf(b!) === 0, "the other change of side");
    a!.room.send(Msg.StartFight, { teams: true });
    await waitFor(() => (b!.state as any).phase === FightPhase.Countdown && (b!.state as any).teams === true, "the team countdown");
  });
});

describe("the car", () => {
  it("is in the same place for every client at the same tick", async () => {
    const [a, b] = await party(2);
    const seenA = new Map<number, number>();
    const seenB = new Map<number, number>();
    a!.room.onStateChange((s) => seenA.set(s.tick, s.car.x));
    b!.room.onStateChange((s) => seenB.set(s.tick, s.car.x));
    await sleep(1500);
    const common = [...seenA.keys()].filter((t) => seenB.has(t));
    expect(common.length).toBeGreaterThan(15);
    for (const t of common) expect(seenA.get(t)).toBe(seenB.get(t));
    const xs = common.sort((p, q) => p - q).map((t) => seenA.get(t)!);
    expect(xs[xs.length - 1]).not.toBe(xs[0]); // and it is moving
  });
});

describe("leaving and reconnecting", () => {
  it("removes a player who leaves", async () => {
    const [a, b, c] = await party(3);
    const gone = b!.id;
    await b!.leave();
    await waitFor(() => a!.state.players.size === 2 && c!.state.players.size === 2, "player to be removed");
    expect(a!.state.players.has(gone)).toBe(false);
    // The freed seat can be taken again.
    const again = await Bot.join(URL, a!.room.roomId, "again");
    bots.push(again);
    await waitFor(() => a!.state.players.size === 3, "seat to be reused");
  });

  it("keeps a dropped player's seat and lets them reconnect as themselves", async () => {
    const [a, b] = await party(2);
    await b!.run(15, { mz: -1 });
    await b!.settled();
    const before = { id: b!.id, z: b!.me!.z, slot: b!.me!.slot };

    b!.room.reconnection.minUptime = 0;
    let reconnected = false;
    b!.room.onReconnect(() => (reconnected = true));
    b!.room.connection.close();
    await waitFor(() => a!.state.players.get(before.id)?.connected === false, "others to see the drop");
    expect(a!.state.players.size).toBe(2);

    await waitFor(() => reconnected, "reconnection", 8000);
    await waitFor(() => a!.state.players.get(before.id)?.connected === true, "others to see the return");
    expect(b!.id).toBe(before.id);
    expect(a!.state.players.size).toBe(2);
    expect(a!.state.players.get(before.id)).toMatchObject({ z: before.z, slot: before.slot });
    // And they can play on.
    await b!.run(10, { mz: -1 });
    await b!.settled();
    expect(b!.me!.z).toBeGreaterThan(before.z);
  });

  it("removes a dropped player who never comes back, leaving no ghost", async () => {
    LansdaleRoom.reconnectSeconds = 0.5;
    const [a, b] = await party(2);
    const gone = b!.id;
    b!.room.reconnection.enabled = false;
    b!.room.connection.close();
    await waitFor(() => a!.state.players.get(gone)?.connected === false, "drop to be noticed");
    await waitFor(() => !a!.state.players.has(gone), "ghost to be removed", 3000);
    expect(a!.state.players.size).toBe(1);
  });
});

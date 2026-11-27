import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "@colyseus/core";
import { INTERP_DELAY_MS, Msg, PATCH_RATE_MS } from "@lansdale/shared";
import { startServer } from "../src/app";
import { Bot, sleep, waitFor } from "./support/bot";

const PORT = 2602;
const URL = `ws://localhost:${PORT}`;
const RTT = 100;
let server: Server;

beforeAll(async () => {
  server = await startServer({ port: PORT, quiet: true, latencyMs: RTT });
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe(`with ${RTT} ms of simulated round-trip latency`, () => {
  it("keeps the local player responsive and remote players smooth", async () => {
    const mover = await Bot.create(URL, "mover", "LAGGY");
    const watcher = await Bot.join(URL, "LAGGY", "watcher");
    await waitFor(() => mover.predictor && watcher.state?.players?.size === 2, "both in the room");

    // Confirm the latency is really there: time an action's round trip.
    const t0 = performance.now();
    mover.room.send(Msg.ThrowSnowball, { yaw: 0, pitch: 0 });
    await waitFor(() => mover.rejections.length === 1, "rejection round trip");
    const measured = performance.now() - t0;
    expect(measured).toBeGreaterThan(RTT * 0.8);

    // Record when the watcher receives each new position of the mover.
    const arrivals: { at: number; x: number; z: number }[] = [];
    watcher.room.onStateChange((s) => {
      const p = s.players.get(mover.id);
      const last = arrivals[arrivals.length - 1];
      if (p && (!last || last.x !== p.x || last.z !== p.z)) arrivals.push({ at: performance.now(), x: p.x, z: p.z });
    });

    // Run around and jump for four seconds.
    mover.onTick = (tick) => {
      mover.input = { mx: Math.sin(tick / 15), mz: 1, yaw: tick / 30, jump: tick % 40 === 0, sprint: true };
    };
    const before = { ...mover.predictor!.state };
    mover.start();
    await sleep(50);
    // Responsive: the predicted position moved within a few frames, long before any round trip.
    const afterFrames = mover.predictor!.state;
    expect(Math.hypot(afterFrames.x - before.x, afterFrames.z - before.z)).toBeGreaterThan(0.05);
    await sleep(4000);
    mover.stop();
    mover.onTick = null;
    mover.input = { mx: 0, mz: 0, yaw: 0, jump: false, sprint: false };
    await mover.settled();

    // The server agreed with every prediction, so the local player never rubber-banded.
    expect(mover.predictor!.maxCorrection).toBeLessThan(0.02);
    // Unacknowledged inputs stayed bounded (about one round trip plus a patch interval).
    expect(mover.predictor!.pending.length).toBeLessThan(15);

    // Remote view: updates arrived steadily and each one is a small step, so interpolating
    // between them at the fixed delay never has to snap.
    const gaps = arrivals.slice(1).map((a, i) => a.at - arrivals[i]!.at);
    const steps = arrivals.slice(1).map((a, i) => Math.hypot(a.x - arrivals[i]!.x, a.z - arrivals[i]!.z));
    const sorted = [...gaps].sort((p, q) => p - q);
    const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
    expect(arrivals.length).toBeGreaterThan(60);
    expect(p95).toBeLessThan(INTERP_DELAY_MS);
    expect(Math.max(...steps)).toBeLessThan(1.5);
    console.log(
      `latency: action round trip ${measured.toFixed(0)} ms; max correction ${(mover.predictor!.maxCorrection * 1000).toFixed(2)} mm; ` +
        `remote updates n=${arrivals.length}, median gap ${sorted[Math.floor(sorted.length / 2)]!.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms ` +
        `(patch interval ${PATCH_RATE_MS} ms), largest step ${Math.max(...steps).toFixed(2)} m`,
    );

    await mover.leave();
    await watcher.leave();
  }, 20000);
});

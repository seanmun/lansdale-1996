/**
 * Real-time soak: a full room of headless clients plays in one room against a real server
 * over WebSockets. Usage: pnpm soak [seconds]   (default 600 = ten minutes)
 */
import { MAX_PLAYERS, SnowState, Msg, isOnSnow } from "@lansdale/shared";
import { testStreet } from "@lansdale/world";
import { startServer } from "../src/app";
import { Bot, sleep, waitFor } from "../test/support/bot";

const seconds = Number(process.argv[2] ?? 600);
const PORT = 2690;
const URL = `ws://localhost:${PORT}`;

const server = await startServer({ port: PORT, quiet: true });
const bots = [await Bot.create(URL, "soak-1", "SOAK")];
for (let i = 2; i <= MAX_PLAYERS; i++) bots.push(await Bot.join(URL, "SOAK", `soak-${i}`));
await waitFor(() => bots.every((b) => b.predictor && b.state.players.size === MAX_PLAYERS), "everyone in the room");

let throws = 0;
let peakSnowballs = 0;
let peakPending = 0;
const crashes: string[] = [];
process.on("uncaughtException", (e) => crashes.push(String(e)));
process.on("unhandledRejection", (e) => crashes.push(String(e)));

for (const [i, bot] of bots.entries()) {
  let standUntil = 0;
  bot.onTick = (tick) => {
    const me = bot.me!;
    if (tick < standUntil) {
      bot.input = { mx: 0, mz: 0, yaw: bot.input.yaw, jump: false, sprint: false };
    } else if (tick % 25 === 0) {
      bot.input = {
        mx: Math.round(Math.random() * 2 - 1),
        mz: Math.round(Math.random() * 2 - 1),
        yaw: Math.random() * Math.PI * 2 - Math.PI,
        jump: Math.random() < 0.25,
        sprint: Math.random() < 0.5,
      };
    }
    if (me.snow === SnowState.Holding && tick % 11 === i) {
      bot.room.send(Msg.ThrowSnowball, { yaw: Math.random() * 6.28 - 3.14, pitch: Math.random() * 0.9 - 0.2 });
      throws++;
    } else if (me.snow === SnowState.None && tick >= standUntil && me.grounded && isOnSnow(testStreet, me.x, me.z)) {
      bot.room.send(Msg.CollectSnow);
      standUntil = tick + 30;
    }
    if (tick % 97 === i) bot.room.send(Msg.Use);
    // Hockey messages are harmless when there is no game, and a shot when there is.
    if (tick % 53 === i) bot.room.send(Msg.Shoot, { yaw: Math.random() * 6.28 - 3.14, power: Math.random() });
    // Every so often, send something illegal too.
    if (tick % 211 === 0) bot.room.send(Msg.ThrowSnowball, { yaw: "north", pitch: null });
  };
  bot.start();
}

const heapStart = process.memoryUsage().heapUsed;
const started = Date.now();
let lastReport = started;
while (Date.now() - started < seconds * 1000) {
  await sleep(250);
  peakSnowballs = Math.max(peakSnowballs, bots[0]!.state.snowballs.size);
  for (const b of bots) peakPending = Math.max(peakPending, b.predictor!.pending.length);
  if (Date.now() - lastReport >= 60_000) {
    lastReport = Date.now();
    console.log(`  ${Math.round((lastReport - started) / 1000)} s: tick ${bots[0]!.state.tick}, ${bots[0]!.impacts.length} impacts`);
  }
}
for (const b of bots) b.stop();
await sleep(6000); // let the last snowballs land or expire
globalThis.gc?.();

const impacts = bots.map((b) => b.impacts.length);
const ids = bots.map((b) => b.impacts.map((e) => e.eventId));
const duplicates = ids.some((list) => new Set(list).size !== list.length);
const sameForAll = ids.every((list) => list.length === ids[0]!.length && list.every((id, n) => id === ids[0]![n]));
const report = {
  seconds,
  serverTicks: bots[0]!.state.tick,
  expectedTicks: Math.round(((Date.now() - started) / 1000) * 30),
  playersAtEnd: bots[0]!.state.players.size,
  throwsSent: throws,
  impactsPerClient: impacts,
  impactsIdenticalAcrossClients: sameForAll,
  duplicateImpactEvents: duplicates,
  peakSnowballsInFlight: peakSnowballs,
  snowballsLeftAtEnd: bots[0]!.state.snowballs.size,
  peakUnackedInputs: peakPending,
  maxPredictionCorrectionMeters: Math.max(...bots.map((b) => b.predictor!.maxCorrection)),
  clientErrors: bots.flatMap((b) => b.errors),
  crashes,
  heapStartMB: +(heapStart / 1e6).toFixed(1),
  heapEndMB: +(process.memoryUsage().heapUsed / 1e6).toFixed(1),
};
console.log(JSON.stringify(report, null, 2));

const ok =
  crashes.length === 0 &&
  report.clientErrors.length === 0 &&
  report.playersAtEnd === MAX_PLAYERS &&
  sameForAll &&
  !duplicates &&
  report.snowballsLeftAtEnd === 0 &&
  report.peakSnowballsInFlight <= 8 * MAX_PLAYERS &&
  report.serverTicks > report.expectedTicks * 0.95;
console.log(ok ? "SOAK PASSED" : "SOAK FAILED");

await Promise.allSettled(bots.map((b) => b.leave()));
await server.gracefullyShutdown(false);
process.exit(ok ? 0 : 1);

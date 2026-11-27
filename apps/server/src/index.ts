import { PROTOCOL_VERSION, TICK_RATE } from "@lansdale/shared";
import { startServer } from "./app";

const port = Number(process.env.PORT ?? 2567);
// COLYSEUS_LATENCY=<round-trip ms> is read by Colyseus itself to simulate a slow link.
await startServer({ port });
console.log(`[lansdale] server on ws://localhost:${port} (protocol v${PROTOCOL_VERSION}, ${TICK_RATE} Hz)`);
if (process.env.COLYSEUS_LATENCY) {
  console.log(`[lansdale] simulating ${process.env.COLYSEUS_LATENCY} ms round-trip latency`);
}

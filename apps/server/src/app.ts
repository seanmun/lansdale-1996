import { matchMaker, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@lansdale/shared";
import { LansdaleRoom } from "./rooms/LansdaleRoom";

export interface StartOptions {
  port: number;
  /** Simulated round-trip latency in ms (development and tests only). */
  latencyMs?: number;
  quiet?: boolean;
}

// "No such room" and the like go out as ordinary 404s. By default Colyseus sends 520-526, which Cloudflare
// (in front of Render) takes for its own errors: it swaps the answer for a page the browser may not read,
// and the client never learns that the room just needs creating.
matchMaker.controller.standardHttpStatus = true;

/** Boot the multiplayer server. Returns the instance so tests can shut it down. */
export async function startServer({ port, latencyMs, quiet }: StartOptions): Promise<Server> {
  const server = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    gracefullyShutdown: !quiet,
  });
  server.define(ROOM_NAME, LansdaleRoom);
  await server.listen(port);
  if (latencyMs) server.simulateLatency(latencyMs);
  return server;
}

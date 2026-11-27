import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@lansdale/shared";
import { LansdaleRoom } from "./rooms/LansdaleRoom";

export interface StartOptions {
  port: number;
  /** Simulated round-trip latency in ms (development and tests only). */
  latencyMs?: number;
  quiet?: boolean;
}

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

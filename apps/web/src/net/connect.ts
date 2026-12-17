import { Client, type Room } from "@colyseus/sdk";
import { JoinError, MAX_PLAYERS, PROTOCOL_VERSION, ROOM_NAME, type JoinOptions } from "@lansdale/shared";

export function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const secure = location.protocol === "https:";
  return `${secure ? "wss" : "ws"}://${location.hostname}:2567`;
}

/**
 * The free server sleeps when nobody is playing and takes up to a minute to wake. Knocking as soon
 * as the lobby opens gets that going while the player is still picking a character.
 */
export function wakeServer(): void {
  if (!import.meta.env.VITE_SERVER_URL) return; // a local server is always awake
  fetch(serverUrl().replace(/^ws/, "http"), { mode: "no-cors", cache: "no-store" }).catch(() => {
    // Joining a room will say so if it really cannot be reached.
  });
}

interface MatchError {
  code?: number;
  message?: string;
}

/** Turn a matchmaking failure into something a player can act on. */
export function describeJoinError(e: unknown): string {
  const err = e as MatchError;
  const msg = err?.message ?? "";
  if (err?.code === JoinError.VersionMismatch) return msg;
  if (err?.code === JoinError.BadOptions) {
    return /world/.test(msg) ? "That world does not exist." : "That room code is not valid. Use 3-24 letters, numbers, - or _.";
  }
  if (/is locked/.test(msg)) return `That room is full (${MAX_PLAYERS} players).`;
  if (/not found/.test(msg)) return "That room does not exist any more.";
  if (e instanceof TypeError || /fetch|network|ECONN/i.test(msg)) {
    return `Cannot reach the game server at ${serverUrl()}. Is it running?`;
  }
  return msg || "Could not join the room.";
}

const isNotFound = (e: unknown) => /not found/.test((e as MatchError)?.message ?? "");
const isCodeTaken = (e: unknown) => (e as MatchError)?.code === JoinError.CodeTaken;

/**
 * Join the room behind an invite code, creating it if nobody is there yet,
 * so an invite link keeps working even after everyone has left.
 * With no code, start a fresh room and let the server name it.
 */
export async function joinRoom(name: string, character: string, code: string | null, world: string | null = null): Promise<Room> {
  const client = new Client(serverUrl());
  const options: JoinOptions = { name, character, protocolVersion: PROTOCOL_VERSION };
  // The world only matters to whoever creates the room; joiners get the room's world.
  if (world) options.world = world;
  if (!code) return client.create(ROOM_NAME, options);

  let lastError: unknown;
  // Two people opening the same link at once can both try to create it; the loser retries the join.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await client.joinById(code, options);
    } catch (e) {
      lastError = e;
      if (!isNotFound(e)) throw e;
    }
    try {
      return await client.create(ROOM_NAME, { ...options, code });
    } catch (e) {
      lastError = e;
      if (!isCodeTaken(e)) throw e;
    }
  }
  throw lastError;
}

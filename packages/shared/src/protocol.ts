import { CHARACTERS, DEFAULT_CHARACTER, SNOW, type CharacterId } from "./constants";
import { wrapAngle } from "./car";
import type { PlayerInput } from "./physics";
import type { ImpactKind } from "./snowball";

/** Message names. Client -> server: Input, CollectSnow, ThrowSnowball, StartFight, SwitchTeam, StartHunt, Use, StartHockey, Shoot, Heave. Server -> client: the rest. */
export const Msg = {
  Input: "input",
  CollectSnow: "collectSnow",
  ThrowSnowball: "throwSnowball",
  StartFight: "startFight",
  SwitchTeam: "switchTeam",
  StartHunt: "startHunt",
  /** Get into the hiding place you are next to, get out of it, or (seeking) look in it. */
  Use: "use",
  HuntNews: "huntNews",
  StartHockey: "startHockey",
  /** Hit the ball you are carrying. */
  Shoot: "shoot",
  HockeyNews: "hockeyNews",
  DriverNews: "driverNews",
  /** Throw the pig you are helping to carry. */
  Heave: "heave",
  PigNews: "pigNews",
  SnowballImpact: "snowballImpact",
  ActionRejected: "actionRejected",
} as const;

export interface JoinOptions {
  name: string;
  protocolVersion: number;
  /** Which kid to play as: an id from CHARACTERS. */
  character?: string;
  /** Requested room code when creating a room. */
  code?: string;
  /** World to load when creating a room. Defaults to the server's default world. */
  world?: string;
}

export interface ThrowMessage {
  left?: boolean;
  yaw: number;
  pitch: number;
  /** How far the throw was wound up: 0 (a tap) to 1. Full power when left out. */
  power?: number;
}

export interface StartFightMessage {
  /** Red against Blue. Everyone for themselves when left out. */
  teams?: boolean;
}

export interface ImpactEvent {
  /** Unique per room; clients drop duplicates. */
  eventId: number;
  snowballId: number;
  by: string;
  kind: ImpactKind;
  target: string;
  x: number;
  y: number;
  z: number;
  /** Set when the hit scored in a snowball fight: the thrower's new score. */
  score?: number;
}

/** Something everyone in a man hunt should hear about. */
export interface HuntNews {
  /**
   * tag: `by` caught `target` in the open. found: `by` pulled `target` out of hiding. empty: `by` looked
   * somewhere nobody was. free: `by` touched a prisoner and let `count` out. off: a side has nobody left.
   */
  kind: "tag" | "found" | "empty" | "free" | "off";
  by: string;
  target?: string;
  count?: number;
}

/** Something everyone should hear about an angry driver. */
export interface DriverNews {
  /**
   * out: he has got out and is after `target`. caught: he has hold of them. lost: he cannot see them
   * any more. quit: he has had enough. Either way he then goes back to his vehicle.
   */
  kind: "out" | "caught" | "lost" | "quit";
  /** Which driver: 0 is the car's, n is the nth of the rest of the traffic's. */
  driver: number;
  target: string;
}

/** Something everyone in a hockey game should hear about. */
export interface HockeyNews {
  /** goal: `by` put it in, for `team` (an own goal has no `by`). off: a side has nobody left. */
  kind: "goal" | "off";
  by: string;
  team: number;
}

export interface StartHockeyMessage {
  /** Which of the world's rinks to play on. The first when left out. */
  rink?: number;
}

/** Anything but a small whole number is the first rink. The room checks there is such a rink. */
export function parseStartHockey(raw: unknown): { rink: number } {
  const rink = isObj(raw) ? raw.rink : 0;
  return { rink: finite(rink) && Number.isInteger(rink) && rink >= 0 && rink < 64 ? rink : 0 };
}

export interface ShootMessage {
  yaw: number;
  /** How far the shot was wound up: 0 (a tap) to 1. */
  power: number;
}

export interface ActionRejected {
  action: "collectSnow" | "throwSnowball" | "startFight" | "switchTeam" | "startHunt" | "use" | "startHockey" | "shoot" | "heave";
  reason: string;
}

/** Close/error codes used by the room on top of Colyseus's own. */
export const JoinError = { VersionMismatch: 4401, BadOptions: 4402, CodeTaken: 4403 } as const;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** Validate an untrusted input message. Returns null if it is malformed. */
export function parseInput(raw: unknown): PlayerInput | null {
  if (!isObj(raw)) return null;
  const { seq, mx, mz, yaw, jump, sprint } = raw;
  if (!finite(seq) || !Number.isInteger(seq) || seq < 0 || seq > 0xffffffff) return null;
  if (!finite(mx) || !finite(mz) || !finite(yaw)) return null;
  if (Math.abs(mx) > 1.001 || Math.abs(mz) > 1.001 || Math.abs(yaw) > 1e4) return null;
  if (typeof jump !== "boolean" || typeof sprint !== "boolean") return null;
  return { seq, mx, mz, yaw: wrapAngle(yaw), jump, sprint };
}

export function parseThrow(raw: unknown): ThrowMessage | null {
  if (!isObj(raw)) return null;
  if (raw.left !== undefined && typeof raw.left !== "boolean") return null;
  const { yaw, pitch, power = 1 } = raw;
  if (!finite(yaw) || !finite(pitch) || Math.abs(yaw) > 1e4) return null;
  if (pitch < SNOW.minPitch - 1e-3 || pitch > SNOW.maxPitch + 1e-3) return null;
  if (!finite(power) || power < 0 || power > 1) return null;
  return { yaw: wrapAngle(yaw), pitch, power, ...(raw.left ? { left: true } : {}) };
}

/** Which way to heave the pig, or null if the message is malformed. */
export function parseHeave(raw: unknown): { yaw: number } | null {
  if (!isObj(raw) || !finite(raw.yaw) || Math.abs(raw.yaw) > 1e4) return null;
  return { yaw: wrapAngle(raw.yaw) };
}

export function parseShoot(raw: unknown): ShootMessage | null {
  if (!isObj(raw)) return null;
  const { yaw, power = 1 } = raw;
  if (!finite(yaw) || Math.abs(yaw) > 1e4) return null;
  if (!finite(power) || power < 0 || power > 1) return null;
  return { yaw: wrapAngle(yaw), power };
}

/** Anything but a clear request for teams is a free-for-all. */
export function parseStartFight(raw: unknown): { teams: boolean } {
  return { teams: isObj(raw) && raw.teams === true };
}

const ROOM_CODE = /^[A-Za-z0-9_-]{3,24}$/;
export function isValidRoomCode(code: unknown): code is string {
  return typeof code === "string" && ROOM_CODE.test(code);
}

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== "string") return "Player";
  // Strip control characters, collapse whitespace, cap the length.
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  return cleaned || "Player";
}

/** An untrusted character choice, or the default when it is not one of ours. */
export function sanitizeCharacter(raw: unknown): CharacterId {
  return CHARACTERS.find((c) => c.id === raw)?.id ?? DEFAULT_CHARACTER;
}

/** Short, unambiguous room code (no 0/O/1/I). */
export function randomRoomCode(rand: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
  return s;
}

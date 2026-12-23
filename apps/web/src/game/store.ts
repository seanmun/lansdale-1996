import type { HideKind } from "@lansdale/shared";
import { create } from "zustand";

export interface RosterEntry {
  id: string;
  name: string;
  character: string;
  slot: number;
  connected: boolean;
  self: boolean;
  /** Side in a team fight: an index into TEAMS. */
  team: number;
  /** Hits landed in the current snowball fight, or the last one. */
  score: number;
  /** Caught, in a man hunt. */
  jailed: boolean;
}

export type ConnectionStatus = "connected" | "reconnecting";

/**
 * UI-only state for the HUD. Positions and other per-frame data deliberately
 * stay out of React: the scene reads those straight from the Game each frame.
 */
interface HudState {
  roomCode: string;
  roster: RosterEntry[];
  snow: number;
  onSnow: boolean;
  status: ConnectionStatus;
  pointerLocked: boolean;
  toast: string;
  showHelp: boolean;
  /** The snowball fight: one of FightPhase, and whole seconds left in that phase. */
  fightPhase: number;
  fightSeconds: number;
  /** Whether it is Red against Blue, and each side's hits, in the order of TEAMS. */
  fightTeams: boolean;
  teamScores: readonly [number, number];
  /** A man hunt rather than a snowball fight: who is seeking, and each team's ticks as seekers and points as hiders. */
  hunt: boolean;
  seekers: number;
  huntTicks: readonly [number, number];
  huntPoints: readonly [number, number];
  /** Street hockey rather than a snowball fight, and whether the player has the ball. */
  hockey: boolean;
  rink: number;
  carrying: boolean;
  /** What the player is hiding in, and what is close enough to hide in ("" for nothing). */
  hiding: HideKind | "";
  sledding: boolean;
  nearDoor: boolean;
  nearSled: boolean;
  nearSpot: HideKind | "";
  /** Whole seconds until the driver who caught the player lets go (0 when free), and the vehicle of the one after them ("" for none). */
  caughtSeconds: number;
  /** The ceramic pig: within reach, a hand on it but waiting for help, or carrying it. */
  pig: "" | "near" | "wait" | "carry";
  chasedBy: string;
  /** They have packed a snowball and thrown it: no need to tell them how again, on this device. */
  knowsSnow: boolean;
  /** Bumped when key bindings change so prompts show the new keys. */
  bindingsVersion: number;
  set: (patch: Partial<Omit<HudState, "set">>) => void;
}

const TIPS_KEY = "lansdale.tips.v1";

/** Whether a tip has already done its job on this device. */
function learned(tip: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(TIPS_KEY) ?? "{}") as Record<string, unknown>)[tip] === true;
  } catch {
    return false;
  }
}

/** Remember that a tip is no longer needed. */
export function learn(tip: string): void {
  try {
    const saved = JSON.parse(localStorage.getItem(TIPS_KEY) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(TIPS_KEY, JSON.stringify({ ...saved, [tip]: true }));
  } catch {
    // Storage unavailable: the tip stays away for this visit only.
  }
}

export const useHud = create<HudState>((set) => ({
  roomCode: "",
  roster: [],
  snow: 0,
  onSnow: false,
  status: "connected",
  pointerLocked: false,
  toast: "",
  showHelp: false,
  fightPhase: 0,
  fightSeconds: 0,
  fightTeams: false,
  teamScores: [0, 0],
  hunt: false,
  seekers: 0,
  huntTicks: [0, 0],
  huntPoints: [0, 0],
  hockey: false,
  rink: 0,
  carrying: false,
  hiding: "",
  sledding: false,
  nearDoor: false,
  nearSled: false,
  nearSpot: "",
  caughtSeconds: 0,
  pig: "",
  chasedBy: "",
  knowsSnow: learned("snow"),
  bindingsVersion: 0,
  set: (patch) => set(patch),
}));

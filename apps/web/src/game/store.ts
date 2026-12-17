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
  /** Bumped when key bindings change so prompts show the new keys. */
  bindingsVersion: number;
  set: (patch: Partial<Omit<HudState, "set">>) => void;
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
  bindingsVersion: 0,
  set: (patch) => set(patch),
}));

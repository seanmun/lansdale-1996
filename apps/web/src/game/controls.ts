/** Rebindable keyboard actions. Mouse look and left-click throw are fixed. */
export type Action = "forward" | "back" | "left" | "right" | "sprint" | "jump" | "collect" | "throw" | "hide" | "lookBack" | "help";

export const ACTIONS: { action: Action; label: string }[] = [
  { action: "forward", label: "Move forward" },
  { action: "back", label: "Move back" },
  { action: "left", label: "Move left" },
  { action: "right", label: "Move right" },
  { action: "sprint", label: "Sprint" },
  { action: "jump", label: "Jump (hold against a fence to climb)" },
  { action: "collect", label: "Pack a snowball" },
  { action: "throw", label: "Aim / throw (or left mouse)" },
  { action: "hide", label: "Hide / climb a tree / search" },
  { action: "lookBack", label: "Look behind you (hold)" },
  { action: "help", label: "Show controls" },
];

export const DEFAULT_BINDINGS: Record<Action, string> = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  sprint: "ShiftLeft",
  jump: "Space",
  collect: "KeyE",
  throw: "KeyF",
  hide: "KeyQ",
  lookBack: "KeyR",
  help: "KeyH",
};

const STORAGE_KEY = "lansdale.controls.v1";

export function loadBindings(): Record<Action, string> {
  const out = { ...DEFAULT_BINDINGS };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    for (const { action } of ACTIONS) {
      const v = saved[action];
      if (typeof v === "string" && v) out[action] = v;
    }
  } catch {
    // Unreadable or blocked storage: fall back to the defaults.
  }
  return out;
}

export function saveBindings(b: Record<Action, string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(b));
  } catch {
    // Storage unavailable: the binding still applies for this session.
  }
}

/** "KeyW" -> "W", "ShiftLeft" -> "Left Shift". */
export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code === "Space") return "Space";
  const m = /^(Shift|Control|Alt|Meta)(Left|Right)$/.exec(code);
  if (m) return `${m[2]} ${m[1] === "Control" ? "Ctrl" : m[1]}`;
  return code.replace(/^Arrow/, "Arrow ");
}

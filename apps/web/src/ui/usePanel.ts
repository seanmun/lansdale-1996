import { useCallback, useState } from "react";

/**
 * Whether a corner panel is open or shrunk to its icon. It stays the way the player last left it,
 * this visit and the next; `initially` is how it starts until they choose. `choose` remembers the
 * choice, `setOpen` does not.
 */
export function usePanel(name: string, initially: boolean) {
  const key = `lansdale.${name}`;
  const [open, setOpen] = useState(() => {
    try {
      const last = localStorage.getItem(key);
      if (last) return last === "open";
    } catch {
      // Storage is blocked: fall through to the usual start.
    }
    return initially;
  });
  const choose = useCallback(
    (next: boolean) => {
      setOpen(next);
      try {
        localStorage.setItem(key, next ? "open" : "shut");
      } catch {
        // Not remembered next time; nothing else depends on it.
      }
    },
    [key],
  );
  return { open, choose, setOpen };
}

import { useState, type FormEvent } from "react";
import { MAX_PLAYERS, isValidRoomCode, sanitizeName } from "@lansdale/shared";

interface Props {
  initialCode: string | null;
  busy: boolean;
  error: string;
  onJoin: (name: string, code: string | null) => void;
}

const NAME_KEY = "lansdale.name";

export function Lobby({ initialCode, busy, error, onJoin }: Props) {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [code, setCode] = useState(initialCode ?? "");
  const trimmed = code.trim();
  const codeOk = trimmed === "" || isValidRoomCode(trimmed);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!codeOk || busy) return;
    const clean = sanitizeName(name);
    try {
      localStorage.setItem(NAME_KEY, clean);
    } catch {
      // Not remembered next time; nothing else depends on it.
    }
    onJoin(clean, trimmed || null);
  };

  return (
    <div className="lobby">
      <form className="panel card" onSubmit={submit}>
        <h1>
          LANSDALE <span>&rsquo;96</span>
        </h1>
        <p className="sub">Snow day. Meet me at the bank.</p>
        <label>
          Your name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder="Player"
            autoFocus
            data-testid="name"
          />
        </label>
        <label>
          Room code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={24}
            placeholder="Leave empty to start a new room"
            data-testid="code"
          />
        </label>
        {!codeOk && <p className="error">Room codes are 3-24 letters, numbers, - or _.</p>}
        {error && <p className="error" data-testid="error">{error}</p>}
        <button type="submit" disabled={busy || !codeOk} data-testid="join">
          {busy ? "Joining..." : trimmed ? "Join room" : "Start a room"}
        </button>
        <p className="hint">Up to {MAX_PLAYERS} players per room. Share the room link to invite friends.</p>
      </form>
    </div>
  );
}

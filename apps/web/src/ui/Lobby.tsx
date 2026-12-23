import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CHARACTERS, MAX_PLAYERS, isValidRoomCode, sanitizeCharacter, sanitizeName } from "@lansdale/shared";
import { useLoading } from "../game/loading";
import { characterUrl } from "../scene/gltf";
import { CharacterStage } from "./CharacterStage";

interface Props {
  initialCode: string | null;
  busy: boolean;
  error: string;
  /** `code` is a room code, null for a new room, or undefined to play alone. */
  onJoin: (name: string, character: string, code: string | null | undefined, poolStart?: "poolfight" | "court" | "sled" | "stans") => void;
}

const NAME_KEY = "lansdale.name";
const CHARACTER_KEY = "lansdale.character";

function remembered(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered next time; nothing else depends on it.
  }
}

export function Lobby({ initialCode, busy, error, onJoin }: Props) {
  const [name, setName] = useState(() => remembered(NAME_KEY));
  const [character, setCharacter] = useState(() => sanitizeCharacter(remembered(CHARACTER_KEY)));
  /** The character whose model has finished loading, so the stage can say when it is still on its way. */
  const [shown, setShown] = useState("");
  const arrived = useLoading((s) => s.files[characterUrl(character)] ?? 0);
  const [code, setCode] = useState(initialCode ?? "");
  // ?nostage leaves out the 3D preview: the tests that open four browsers at once do not need four of them.
  const [showStage] = useState(() => !new URLSearchParams(location.search).has("nostage"));
  const trimmed = code.trim();
  const codeOk = trimmed === "" || isValidRoomCode(trimmed);
  const index = CHARACTERS.findIndex((c) => c.id === character);
  const current = CHARACTERS[index]!;

  const turn = useCallback(
    (by: number) => setCharacter(CHARACTERS[(index + by + CHARACTERS.length) % CHARACTERS.length]!.id),
    [index],
  );
  // Left and right arrows flip through the characters, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") turn(-1);
      else if (e.key === "ArrowRight") turn(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [turn]);

  const go = (target: string | null | undefined, poolStart?: "poolfight" | "court" | "sled" | "stans") => {
    if (busy) return;
    // With no name typed, you go by your character's.
    const clean = name.trim() ? sanitizeName(name) : current.name;
    if (name.trim()) remember(NAME_KEY, clean);
    remember(CHARACTER_KEY, character);
    onJoin(clean, character, target, poolStart);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (codeOk) go(trimmed || null);
  };

  return (
    <div className="lobby">
      <div className="lobby-box panel">
        <section className="picker" aria-label="Choose your character">
          <div className="stage">
            {showStage && <CharacterStage character={character} onReady={setShown} />}
            {showStage && shown !== character && (
              <div className="stage-note">
                Loading {current.name}...
                <div className="loading-bar">
                  <div style={{ transform: `scaleX(${arrived})` }} />
                </div>
              </div>
            )}
          </div>
          <div className="picker-row">
            <button type="button" className="arrow" onClick={() => turn(-1)} aria-label="Previous character" data-testid="character-prev">
              &#8249;
            </button>
            <div className="picker-name">
              <strong data-testid="character-name">{current.name}</strong>
              <span>
                {index + 1} of {CHARACTERS.length}
              </span>
            </div>
            <button type="button" className="arrow" onClick={() => turn(1)} aria-label="Next character" data-testid="character-next">
              &#8250;
            </button>
          </div>
          <div className="dots">
            {CHARACTERS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={c.id === character ? "dot on" : "dot"}
                onClick={() => setCharacter(c.id)}
                aria-label={c.name}
                aria-pressed={c.id === character}
              />
            ))}
          </div>
        </section>
        <form className="card" onSubmit={submit}>
          <h1>
            LANSDALE <span>&rsquo;96</span>
          </h1>
          <p className="sub">Snow day. Meet me at the bank.</p>
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder={current.name} data-testid="name" />
          </label>
          <button type="button" className="primary" disabled={busy} onClick={() => go(undefined)} data-testid="solo">
            {busy ? "Starting..." : "Play solo"}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => go(undefined, "poolfight")} data-testid="pool-fight">
            Solo snowball fight · 4th Street Pool · 2 PM
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => go(undefined, "court")} data-testid="pool-court">
            Meet Miller &amp; Stine · Pool court · 2 PM
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => go(undefined, "sled")} data-testid="pool-sled">
            Sled the pool hill · 2 PM
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => go(undefined, "stans")} data-testid="stans">
            St. Stan’s · Schoolyard hoop · 2 PM
          </button>
          <div className="or">or play with friends</div>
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
          <button type="submit" className={initialCode ? "primary" : "secondary"} disabled={busy || !codeOk} data-testid="join">
            {busy ? "Joining..." : trimmed ? "Join room" : "Start a room"}
          </button>
          <p className="hint">Up to {MAX_PLAYERS} players per room. Share the room link to invite friends.</p>
        </form>
      </div>
    </div>
  );
}

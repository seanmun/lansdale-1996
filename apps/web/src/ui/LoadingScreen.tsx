import { useEffect, useState } from "react";
import { CHARACTERS } from "@lansdale/shared";
import { useLoading } from "../game/loading";
import { ANIMATIONS_URL, characterUrl } from "../scene/gltf";

/** What the player is waiting on: the game server's answer, or their own browser building the scene. */
export type LoadingStep = "room" | "world";

/** A sleeping server takes this long to look slow; then we say what is going on. */
const SLOW_SECONDS = 4;

const FLAKES = Array.from({ length: 28 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  size: 4 + ((i * 7) % 6),
  seconds: 6 + ((i * 5) % 7),
  delay: -((i * 11) % 13),
}));

/** The time on the tape: whatever the clock says now, on a Saturday in the January of the blizzard of '96. */
function stamp(): string {
  const now = new Date();
  const h = now.getHours();
  return `${h < 12 ? "AM" : "PM"} ${h % 12 === 0 ? 12 : h % 12}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/**
 * Drawn as the viewfinder of a camcorder: REC, the tape speed, the date stamp and a running counter
 * round the title.
 */
/** Covers everything from the click on "Play" until the first finished picture of the game. */
export function LoadingScreen({ step, character }: { step: LoadingStep; character: string }) {
  const model = useLoading((s) => s.files[characterUrl(character)] ?? 0);
  const clips = useLoading((s) => s.files[ANIMATIONS_URL] ?? 0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const who = CHARACTERS.find((c) => c.id === character)?.name ?? "your character";
  const files = model * 0.8 + clips * 0.2;
  const waking = step === "room" && seconds >= SLOW_SECONDS;
  let text = "Finding the room";
  if (waking) text = "Waking up the game server";
  else if (step === "world") text = files < 1 ? `Getting ${who} dressed for the snow` : "Shovelling out the neighborhood";
  // The room is the first fifth, the downloads most of the rest; the last of it is building the scene.
  const part = step === "room" ? 0.05 + 0.15 * Math.min(1, seconds / 45) : 0.2 + 0.7 * files;

  return (
    <div className="loading" role="status" data-testid="loading">
      {FLAKES.map((f, i) => (
        <i key={i} className="flake" style={{ left: f.left, width: f.size, height: f.size, animationDuration: `${f.seconds}s`, animationDelay: `${f.delay}s` }} />
      ))}
      <span className="tc-rec">
        <i />
        REC
      </span>
      <span className="tc-mode">SP</span>
      <h1>
        Lansdale, Pennsylvania.
        <span>Winter, 1996.</span>
      </h1>
      <div className="loading-bar">
        <div style={{ transform: `scaleX(${part})` }} />
      </div>
      <p className="loading-text">{text}...</p>
      <p className="loading-note">
        {waking ? `It naps when nobody is playing. This can take up to a minute (${seconds}s so far).` : " "}
      </p>
      <span className="tc-date">
        {stamp()}
        <br />
        JAN. 13 1996
      </span>
      <span className="tc-count">{`0:${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`}</span>
    </div>
  );
}

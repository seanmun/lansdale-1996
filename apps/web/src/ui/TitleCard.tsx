import { useEffect, useState } from "react";

/** How long the card is up, fades included. Kept in step with the `title-card` animation in styles.css. */
const SECONDS = 5.5;

/** The time on the tape: whatever the clock says now, on the day after the blizzard of '96. */
function stamp(): string {
  const now = new Date();
  const h = now.getHours();
  return `${h < 12 ? "AM" : "PM"} ${h % 12 === 0 ? 12 : h % 12}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/**
 * The opening shot, as a home video would have it: a few seconds of camcorder lettering over the
 * first picture of the game. It never takes a click, so play starts underneath it.
 */
export function TitleCard() {
  const [up, setUp] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setUp(false), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  if (!up) return null;
  return (
    <div className="title-card" data-testid="title-card" aria-hidden="true">
      <span className="tc-rec">
        <i />
        REC
      </span>
      <span className="tc-mode">SP</span>
      <div className="tc-title">
        <strong>Lansdale, Pennsylvania.</strong>
        <em>Winter, 1996.</em>
      </div>
      <span className="tc-date">
        {stamp()}
        <br />
        JAN. 8 1996
      </span>
    </div>
  );
}

/** Lansdale, PA. */
export const LANSDALE = { lat: 40.2415, lon: -75.2838 };

const RAD = Math.PI / 180;

export interface SunVector {
  /** Unit vector toward the sun: east, up, north. */
  east: number;
  up: number;
  north: number;
  /** Degrees above the horizon (negative at night). */
  elevation: number;
}

/** Where the sun is in the sky at a moment in time (accurate to a fraction of a degree). */
export function sunVector(date: Date, lat = LANSDALE.lat, lon = LANSDALE.lon): SunVector {
  const d = date.getTime() / 86_400_000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmstHours = 18.697374558 + 24.06570982441908 * d;
  const ha = (gmstHours * 15 + lon) * RAD - ra;
  const la = lat * RAD;
  const up = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha);
  return {
    east: -Math.cos(dec) * Math.sin(ha),
    up,
    north: Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.cos(ha) * Math.sin(la),
    elevation: Math.asin(up) / RAD,
  };
}

const EASTERN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutes after midnight in Lansdale (US Eastern) at a moment in time. */
export function easternMinutes(date: Date): number {
  const parts = EASTERN.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

/** "21:30" or "9:30pm" -> minutes after midnight, or null. */
export function parseClock(text: string | null): number | null {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(text ?? "");
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const half = m[3]?.toLowerCase();
  if (half === "pm" && h < 12) h += 12;
  if (half === "am" && h === 12) h = 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * The moment the game's sky shows: right now, or today at a fixed Eastern time
 * when one is forced (the ?time= address option).
 */
export function skyDate(now: Date, forcedMinutes: number | null): Date {
  if (forcedMinutes === null) return now;
  return new Date(now.getTime() + (forcedMinutes - easternMinutes(now)) * 60_000);
}

export function clockLabel(date: Date): string {
  const m = easternMinutes(date);
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Man hunt is played after dark: while one is on it is half past eight, whatever the real time. */
const HUNT_MINUTES = 20 * 60 + 30;
let huntNight = false;
export function setHuntNight(on: boolean): void {
  huntNight = on;
}
export function huntMinutes(): number | null {
  return huntNight ? HUNT_MINUTES : null;
}

let poolAfternoon = false;
export function setPoolAfternoon(on: boolean) {
  poolAfternoon = on;
}

/** ?time=21:30 (Eastern) pins the sky to a time of day, and so does a man hunt; otherwise it follows the real clock. */
export function forcedMinutes(): number | null {
  return parseClock(new URLSearchParams(location.search).get("time")) ?? huntMinutes() ?? (poolAfternoon ? 14 * 60 : null);
}
export function currentSkyDate(): Date {
  return skyDate(new Date(), forcedMinutes());
}

/** Minutes into lights-out. Reverse the schedule for the 5–7 AM wake-up. */
export function bedtimeProgress(minutes: number): number {
  if (minutes >= 22 * 60) return minutes - 22 * 60;
  if (minutes < 2 * 60) return minutes + 2 * 60;
  return Math.min(240, Math.max(0, (7 * 60 - minutes) * 2));
}

export function homeLights(random: () => number) {
  const downstairs = 1 + Math.floor(random() * 165);
  const upstairs = downstairs + 30 + Math.floor(random() * 46);
  const tvEnd = random() < 0.3 ? Math.min(240, upstairs + 15) : 0;
  return { downstairs, upstairs, tvEnd };
}

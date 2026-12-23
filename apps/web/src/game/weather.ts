import { TICK_RATE } from "@lansdale/shared";

// Everyone in a room experiences the same passing squalls. Evening winds settle.
export function weatherAt(tick: number, minutes: number) {
  const t = Number.isFinite(tick) ? tick / TICK_RATE : 0;
  const day = Math.max(0, Math.min(1, (minutes-360)/120, (1200-minutes)/180));
  const front = 0.5 - 0.5*Math.cos(t*Math.PI/90);
  const gust = (0.5 + 0.5*Math.sin(t*0.41)) ** 4;
  const strength = front * (0.3 + 0.7*day);
  return {
    flakes: 0.22 + strength*0.78,
    wind: 0.35 + strength*(1.8 + 3.6*gust),
    haze: strength ** 4 * (0.8 + 0.2*gust),
  };
}

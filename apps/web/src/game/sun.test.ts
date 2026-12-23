import { describe, expect, it } from "vitest";
import { bedtimeProgress, homeLights, clockLabel, easternMinutes, parseClock, skyDate, sunVector } from "./sun";

describe("sun over Lansdale", () => {
  it("is low in the south at midday in late November", () => {
    const s = sunVector(new Date("2026-11-28T17:00:00Z")); // noon EST
    expect(s.elevation).toBeGreaterThan(26);
    expect(s.elevation).toBeLessThan(30);
    expect(s.north).toBeLessThan(-0.8);
  });
  it("is high at midday in June and far below the horizon at midnight", () => {
    expect(sunVector(new Date("2026-06-21T17:00:00Z")).elevation).toBeGreaterThan(70);
    expect(sunVector(new Date("2026-11-28T05:00:00Z")).elevation).toBeLessThan(-60);
  });
  it("rises in the east and sets in the west near the published times", () => {
    // 28 Nov 2026: sunrise about 7:02 EST, sunset about 4:37 EST.
    const rise = sunVector(new Date("2026-11-28T12:02:00Z"));
    const set = sunVector(new Date("2026-11-28T21:37:00Z"));
    expect(Math.abs(rise.elevation)).toBeLessThan(1.5);
    expect(Math.abs(set.elevation)).toBeLessThan(1.5);
    expect(rise.east).toBeGreaterThan(0.8);
    expect(set.east).toBeLessThan(-0.8);
  });
});

describe("Eastern clock", () => {
  it("reads Eastern time in winter and summer", () => {
    expect(easternMinutes(new Date("2026-11-28T17:30:00Z"))).toBe(12 * 60 + 30);
    expect(easternMinutes(new Date("2026-06-21T17:30:00Z"))).toBe(13 * 60 + 30);
    expect(clockLabel(new Date("2026-11-28T02:05:00Z"))).toBe("9:05 PM");
  });
  it("parses and applies a forced time", () => {
    expect(parseClock("21:30")).toBe(1290);
    expect(parseClock("9pm")).toBe(1260);
    expect(parseClock("noon")).toBeNull();
    const forced = skyDate(new Date("2026-11-28T17:30:00Z"), 1290);
    expect(easternMinutes(forced)).toBe(1290);
  });
});

it("staggered window shutoff continues past midnight and holds until morning", () => {
  const times = ["19:59", "21:59", "22:00", "23:59", "00:00", "02:00", "04:59", "06:00", "07:00", "14:00"];
  expect(times.map(t => bedtimeProgress(parseClock(t)!))).toEqual([0, 0, 0, 119, 120, 240, 240, 120, 0, 0]);
});

it("downstairs goes dark first and even late TVs shut off by 2 AM", () => {
  expect(homeLights(() => 0)).toEqual({ downstairs: 1, upstairs: 31, tvEnd: 46 });
  expect(homeLights(() => 0.999)).toEqual({ downstairs: 165, upstairs: 240, tvEnd: 0 });
  const draws = [0.999, 0.999, 0.1];
  expect(homeLights(() => draws.shift()!).tvEnd).toBe(240);
});

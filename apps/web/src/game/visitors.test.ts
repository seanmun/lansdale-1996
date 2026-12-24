import { expect, test } from "vitest";
import { lansdale } from "@lansdale/world";
import { playSchedule, schoolPlayers, drivewayCrews, neighborhoodAt, porchChance, visitors } from "./visitors";

const winter = (time: string) => neighborhoodAt(new Date("1996-12-22T" + time + ":00-05:00"), visitors);

test("Lansdale neighbors stagger shifts and stop at sunset", () => {
  expect(winter("07:59").neighbors).toHaveLength(0);
  expect(winter("08:00").neighbors.map(h => h.id)).toEqual(["neighbor-pool"]);
  expect(winter("12:00").neighbors).toHaveLength(2);
  expect(winter("15:59").neighbors).toHaveLength(2);
  expect(winter("16:00").neighbors.map(h => h.id)).toEqual(["neighbor-fourth"]);
  expect(winter("16:50").neighbors).toHaveLength(0);
});

test("Miller and Stine arrive later and the kids stay through twilight", () => {
  expect(winter("09:59").poolFight).toBe(false);
  expect(winter("10:00")).toMatchObject({poolFight:true, guests:[]});
  expect(winter("11:00").guests).toEqual(visitors);
  expect(winter("16:50")).toMatchObject({poolFight:true, guests:[]});
  expect(winter("20:30")).toEqual({poolFight:false, guests:[], neighbors:[]});
});

test("porch activity peaks noon to four, then winds down", () => {
  expect([2, 7, 8, 12, 15, 16, 18, 20, 21, 23].map(h => porchChance(h*60)))
    .toEqual([0, 0, 0.2, 1, 1, 1, 0.6, 0.2, 0, 0]);
});

test("driveway shovelers peak in the afternoon and go home before dark", () => {
  const crews = drivewayCrews(lansdale);
  const count = (hour:string) => neighborhoodAt(new Date("1996-12-22T"+hour+":00:00-05:00"),[],crews).neighbors.length;
  expect(count("13")).toBeGreaterThan(count("10"));
  expect(count("15")).toBeGreaterThan(count("16"));
  expect(count("18")).toBe(0);
});

test("school pickup excludes the player and winds down with light and snowfall", () => {
  expect(schoolPlayers("jason").map(p => p.character)).toEqual(["gerry","hanna"]);
  expect(playSchedule(840, 20, 0.4)).toMatchObject({school:true,mound:true,fightSize:3});
  expect(playSchedule(840, 20, 1)).toMatchObject({school:false,mound:false,fightSize:2,sled:false});
  expect(playSchedule(960, 4, 0)).toMatchObject({school:false,mound:false,fightSize:2,sled:true});
  expect(playSchedule(840, -1, 0)).toMatchObject({school:false,court:false,sled:false});
});

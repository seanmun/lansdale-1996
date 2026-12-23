import { expect, test } from "vitest";
import { neighborhoodAt, visitors } from "./visitors";

const winter = (time: string) => neighborhoodAt(new Date("1996-12-22T" + time + ":00-05:00"), visitors);

test("Lansdale neighbors stagger shifts and stop at sunset", () => {
  expect(winter("07:59").neighbors).toHaveLength(0);
  expect(winter("08:00").neighbors.map(h => h.id)).toEqual(["neighbor-pool"]);
  expect(winter("12:00").neighbors).toHaveLength(2);
  expect(winter("14:00").neighbors.map(h => h.id)).toEqual(["neighbor-fourth"]);
  expect(winter("16:50").neighbors).toHaveLength(0);
});

test("Miller arrives later and the kids stay through twilight", () => {
  expect(winter("09:59").poolFight).toBe(false);
  expect(winter("10:00")).toMatchObject({poolFight:true, guests:[]});
  expect(winter("11:00").guests).toEqual(visitors);
  expect(winter("16:50")).toMatchObject({poolFight:true, guests:[]});
  expect(winter("20:30")).toEqual({poolFight:false, guests:[], neighbors:[]});
});

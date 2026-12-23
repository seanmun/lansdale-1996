import { expect, test } from "@playwright/test";

test("Fourth Street has buried, cleared and occupied parking spots", async ({page}) => {
  await page.setViewportSize({width:1100,height:680});
  await page.goto("/?solo&at=-130,155&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  const focus = async (z:number, name:string) => {
    await page.evaluate(`{
      const g = window.__lansdale;
      g.room.sim.players.get("solo").state.z = ${z};
      Object.assign(g.input, {yaw:-2.06,pitch:-0.18,distance:2.8});
    }`);
    await page.waitForTimeout(2100);
    await page.screenshot({path:"test-results/parking-"+name+".png"});
  };
  await focus(155,"dig");
  expect(await page.evaluate("window.__lansdale.room.activity.neighbors.some(h=>h.id.startsWith('digger-'))")).toBe(true);
  await page.evaluate("history.replaceState(null,'','?solo&time=22:00')");
  await page.waitForFunction("!window.__lansdale.room.activity.neighbors.length");
  await page.evaluate("history.replaceState(null,'','?solo&time=13:30')");
  await focus(102,"clear");
  await focus(135,"buried");
  expect(await page.pageErrors()).toEqual([]);
});

test("Fourth Street sidewalk walk",async ({page}) => {
  await page.goto("/?solo&at=-126,83&time=13:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:1.93,pitch:-0.2,distance:2})");
  await page.waitForTimeout(3100);
  await page.screenshot({path:"test-results/dog-walk.png"});
  expect(await page.pageErrors()).toEqual([]);
});

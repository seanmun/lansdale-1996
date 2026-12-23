import { expect, test } from "@playwright/test";

test("a shoveling neighbor reacts to a direct hit outside the playable roster", async ({page}) => {
  await page.setViewportSize({width:1100,height:720});
  await page.goto("/?solo&at=shovel&time=12:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.19,distance:2.6})");
  await page.keyboard.press("KeyE");
  await page.waitForFunction("window.__lansdale.self.snow===2", undefined, { timeout:12000 });
  await page.waitForTimeout(1100);
  await page.screenshot({path:"test-results/shoveler.png"});
  await page.keyboard.down("KeyF");
  await page.waitForFunction("window.__lansdale.throwPower===1");
  await page.keyboard.up("KeyF");
  await page.waitForFunction("window.__lansdale.hitAt.has('neighbor-pool')", undefined, {timeout:6500});
  await expect(page.getByText("Hey! I just cleared that!")).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({path:"test-results/shoveler-hit.png"});
  expect(await page.evaluate("window.__lansdale.remotes.has('neighbor-pool')")).toBe(false);
  expect(await page.pageErrors()).toEqual([]);
});

test("night clears the yard and its snowball target", async ({page}) => {
  await page.goto("/?solo&at=shovel&time=22:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.19,distance:2.6})");
  await page.keyboard.press("KeyE");
  await page.waitForFunction("window.__lansdale.self.snow===2");
  await page.keyboard.down("KeyF");
  await page.waitForFunction("window.__lansdale.throwPower===1");
  await page.keyboard.up("KeyF");
  await page.waitForFunction("window.__lansdale.throwAt.size && window.__lansdale.self.snow === 0 && !window.__lansdale.snowballs.size");
  expect(await page.evaluate("window.__lansdale.hitAt.has('neighbor-pool')")).toBe(false);
  expect(await page.evaluate("window.__lansdale.room.sim.visitors")).toEqual([]);
  expect(await page.evaluate("window.__lansdale.room.activity")).toEqual({neighbors:[], guests:[], poolFight:false});
});

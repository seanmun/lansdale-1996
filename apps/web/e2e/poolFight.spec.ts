import { expect, test } from "@playwright/test";

test("pool fight opens beside packable snow and three active kids", async ({ page }) => {
  await page.setViewportSize({width:1200,height:750});
  await page.goto("/?nostage");
  await page.getByTestId("pool-fight").click();
  await page.waitForFunction("window.__lansdale?.modelReady && window.__lansdale.remotes.size === 3");
  await page.keyboard.press("KeyE");
  await page.waitForFunction("window.__lansdale.self.snow === 2", undefined, {timeout:12000});
  await page.waitForFunction("window.__lansdale.throwAt.size >= 3");
  await page.waitForFunction("window.__lansdale.snowballs.size > 0");
  await page.screenshot({path:"test-results/pool-fight.png"});
  expect(await page.pageErrors()).toEqual([]);
});

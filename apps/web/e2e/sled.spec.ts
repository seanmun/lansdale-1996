import { expect, test } from "@playwright/test";

test("solo pool hill runs downhill and stops before the next bank", async ({page}) => {
  await page.goto("/?solo&at=sled&time=13:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await expect(page.getByText("Ride sled", {exact:false}).first()).toBeVisible();
  await page.keyboard.press("KeyQ");
  await page.waitForFunction("window.__lansdale.sledding");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:0,pitch:-0.22})");
  await page.waitForFunction("window.__lansdale.self.x > -112");
  await page.screenshot({path:"test-results/sled.png"});
  await page.waitForFunction("!window.__lansdale.sledding");
  expect(await page.evaluate("window.__lansdale.self.x")).toBeCloseTo(-100.9,1);
  expect(await page.evaluate("window.__lansdale.self.y")).toBeCloseTo(0,1);
});

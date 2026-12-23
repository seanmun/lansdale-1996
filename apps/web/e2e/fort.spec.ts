import {expect,test} from "@playwright/test";

test("the pool fort gives cover next to the afternoon sled run",async ({page})=>{
  await page.goto("/?solo&at=-116,685&time=14:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:0,pitch:-0.32})");
  await page.waitForTimeout(1400);
  await page.screenshot({path:"test-results/fort.png"});
  await page.keyboard.down("KeyW");
  await page.waitForFunction("window.__lansdale.self.z<681.2");
  await page.waitForTimeout(600);
  await page.keyboard.up("KeyW");
  expect(await page.evaluate("window.__lansdale.self.z")).toBeGreaterThan(680.5);
  expect(await page.pageErrors()).toEqual([]);
});

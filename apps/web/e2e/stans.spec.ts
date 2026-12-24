import { expect, test } from "@playwright/test";

test("St. Stan's opens facing the wooden backboard",async ({page})=>{
  await page.goto("/?solo&at=stans&time=14:00&nointro");
  await page.waitForFunction("window.__lansdale?.modelReady");
  expect(await page.evaluate("window.__lansdale.input.yaw")).toBeCloseTo(0);
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:0.08,distance:1.6})");
  await page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))");
  await page.screenshot({path:"test-results/stans.png"});
  expect(await page.evaluate("window.__lansdale.self.x")).toBe(-340);
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-2.85,pitch:-0.14,distance:3})");
  await page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))");
  await page.screenshot({path:"test-results/stans-lot.png"});
  expect(await page.evaluate("window.__lansdale.room.activity.guests.map(g=>g.id)")).toEqual([expect.stringMatching(/^school-/),expect.stringMatching(/^school-/)]);
  await page.evaluate("history.replaceState(null,'','?solo&time=21:00')");
  await page.waitForFunction("!window.__lansdale.room.activity.guests.length");
  expect(await page.pageErrors()).toEqual([]);
});

test("school facade from Main",async ({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.goto("/?solo&at=-401,905&time=14:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-Math.PI/2,pitch:0.05})");
  await page.waitForTimeout(1500);
  await page.screenshot({path:"test-results/stans-main.png"});
  expect(await page.pageErrors()).toEqual([]);
});

test("classroom wing and projecting school sign",async ({page})=>{
  await page.setViewportSize({width:1280,height:720});
  await page.goto("/?solo&at=-330,924&time=14:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:1.42,pitch:0.11})");
  await page.waitForTimeout(1500);
  await page.screenshot({path:"test-results/stans-wing.png"});
  expect(await page.pageErrors()).toEqual([]);
});

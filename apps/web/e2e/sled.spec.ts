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

for (const [name,x,z,endX,endZ,yaw] of [
  ["street",37,61.5,47.35,61.5,-Math.PI/2],
  ["alley",23,48.5,23,38.35,0],
  ["fifth",13.8,59,3.55,59,Math.PI/2],
] as const) test("Fairview sled "+name,async({page})=>{
  await page.goto("/?solo&time=13:00&at="+x+","+z);
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.25,yaw:"+yaw+"})");
  await expect(page.getByText("Ride sled",{exact:false}).first()).toBeVisible();
  await page.screenshot({path:"test-results/fairview-"+name+".png"});
  await page.keyboard.press("KeyQ");
  await page.waitForFunction("window.__lansdale.sledding");
  await page.waitForFunction("!window.__lansdale.sledding");
  const pos=await page.evaluate<{x:number;y:number;z:number}>("window.__lansdale.selfPos");
  expect(pos.x).toBeCloseTo(endX,1);
  expect(pos.z).toBeCloseTo(endZ,1);
  expect(pos.y).toBeCloseTo(0,1);
  expect(await page.pageErrors()).toEqual([]);
});

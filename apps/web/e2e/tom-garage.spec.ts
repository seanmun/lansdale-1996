import { test, expect } from "@playwright/test";

test("Tom and Matt's garage and covered balcony",async ({page})=>{
  await page.goto("/?solo&time=14:00&at=166,482");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,y,z,yaw,pitch,distance] of [
    ["stone",170,0,473,-1.61,0.22,3],
    ["bay",172,0,474,-1.97,0.06,0.9],
    ["front",171.8,0,481.5,-1.56,0.21,0.55],
    ["stairs",173,0,488,-0.83,0.17,2],
    ["deck",183.5,3,484.64,0.65,-0.12,1.2]
  ] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},y:${y},z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/tom-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

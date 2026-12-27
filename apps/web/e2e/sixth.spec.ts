import { test, expect } from "@playwright/test";

test("Sixth and Chestnut from the street",async ({page})=>{
  await page.goto("/?solo&time=14:00&at=154,175");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,yaw,pitch] of [["hoop",134,2.68,0.12],["steps",154,2.36,0.2],["corner",154,2.38,0.16],["fence",128,2.58,-0.04],["daycare",115,2.52,0.05]] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},z:${name==="steps"?182:name==="hoop"?173:175},y:0});
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:3});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/sixth-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

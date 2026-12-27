import { test, expect } from "@playwright/test";

test("Jason's winter garden and porch",async ({page})=>{
  await page.goto("/?solo&time=14:00&at=-127,87");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,y,z,yaw,pitch,distance] of [
    ["house",-127,0,87,1.57,0.19,3],
    ["walk",-132,0,84.25,1.57,0.17,1.5],
    ["side",-139.65,1.75,85.6,3.11,-0.16,1],
    ["swing",-139.08,1.75,86.96,2.68,-0.28,0.65]
  ] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},y:${y},z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/jason-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

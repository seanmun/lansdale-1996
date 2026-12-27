import { test, expect } from "@playwright/test";

test("Pig corner",async ({page})=>{
  await page.goto("/?solo&time=14:00&at=-12,651");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,y,z,yaw,pitch,distance] of [
    ["close",-11.62,-0.65,649.83,-2.12,-0.25,0.35],
    ["corner",-13,0,654,-0.66,-0.22,2]
  ] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      const place = () => Object.assign(g.room.sim.players.get("solo").state,{x:${x},y:${y},z:${z},vy:0});
      place();
      if (${y} !== 0) window.poolCamera = setInterval(place, 10);
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/pig-"+name+".png"});
    await page.evaluate("clearInterval(window.poolCamera)");
  }
  expect(await page.pageErrors()).toEqual([]);
});

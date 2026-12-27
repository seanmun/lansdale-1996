import { test, expect } from "@playwright/test";

test("Pool fence around the equipment garage",async ({page})=>{
  await page.goto("/?solo&time=14:00&at=-49,672");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,y,z,yaw,pitch,distance] of [
    ["garage",-49,0,672,-0.24,0.05,2],
    ["overhead",-39,56,676,-Math.PI/2,-1.55,12]
  ] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      const place = () => Object.assign(g.room.sim.players.get("solo").state,{x:${x},y:${y},z:${z},vy:0});
      place();
      if (${y} > 0) window.poolCamera = setInterval(place, 10);
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/pool-fence-"+name+".png"});
    await page.evaluate("clearInterval(window.poolCamera)");
  }
  expect(await page.pageErrors()).toEqual([]);
});

import { test, expect } from "@playwright/test";

test("Fairview pair and angled bedroom bays from the street", async ({page})=>{
  await page.goto("/?solo&time=14:00&at=54,59.5");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const [name,z,yaw,distance] of [["pair",59.5,-Math.PI/2,1.3],["angle",54,-2.05,2],["row",87,-1.38,6]] as const) {
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:54,z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:.22,distance:${distance}});
    }`);
    await page.waitForTimeout(1600);
    await page.screenshot({path:"test-results/fairview96-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

test("Brick house from 27 Fairview and the street", async ({page})=>{
  await page.goto("/?solo&time=14:00&at=54,49");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const [name,x,y,z,yaw,pitch,distance] of [
    ["street",53,0,49,Math.PI/2,.14,2.7],
    ["porch",63.55,1.75,57.75,1.14,-.05,0.5],
    ["slope",48,0,57,0.75,-.14,5],
    ["steps",46.1,0,50.55,1.05,-.10,3.5]
  ] as const) {
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},y:${y},z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    if (name==="steps") await expect(page.getByText("268 Fairview Ave",{exact:true})).toBeVisible();
    await page.screenshot({path:"test-results/brick268-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

test("Fifth Street garages seen from Fairview", async ({page})=>{
  await page.goto("/?solo&time=14:00&at=53,102");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const [name,z,yaw,distance] of [
    ["pair",102,Math.PI/2,4.8],["white",74,1.97,3],["brick",105.5,Math.PI/2,1.4]
  ] as const) {
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:53,y:0,z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:.08,distance:${distance}});
    }`);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/garages-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

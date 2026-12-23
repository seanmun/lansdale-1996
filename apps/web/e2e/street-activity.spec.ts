import { test, expect } from "@playwright/test";

test("neighbors chat and clear windshields during daylight",async ({page})=>{
  await page.goto("/?solo&at=53,89&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  const jobs = await page.evaluate("window.__lansdale.room.activity.neighbors.map(n=>n.job)");
  expect(jobs).toContain("brush");
  expect(jobs).toContain("chat");
  for (const [name,x,z,yaw] of [["chat",53,89,-1],["brush",58,102,2.86]]) {
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},z:${z}});
      Object.assign(g.input,{yaw:${yaw},pitch:-0.15,distance:2});
    }`);
    await page.waitForTimeout(2100);
    await page.screenshot({path:"test-results/"+name+".png"});
  }
  await page.evaluate("history.replaceState(null,'','?solo&time=23:00')");
  await page.waitForFunction("!window.__lansdale.room.activity.neighbors.length");
  expect(await page.pageErrors()).toEqual([]);
});

test("a second pane gets a stronger warning",async ({page})=>{
  await page.goto("/?solo&time=12:00&at=58,51");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const z of [50.84,53.66]) {
    await page.evaluate(`{
      const sim=window.__lansdale.room.sim;
      sim.wallHits.push({x:65.5,y:3.65,z:${z},tick:sim.tick});
    }`);
    await page.waitForTimeout(1000);
  }
  await expect(page.getByText("Again? Knock it off!")).toBeVisible();
  expect(await page.pageErrors()).toEqual([]);
});

import {expect,test} from "@playwright/test";

test("Fourth Street plow throws powder from its working blade", async ({page}) => {
  await page.goto("/?solo&at=-121,683&time=14:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  // Keep the blade in the frame while the particles settle into a steady plume.
  await page.evaluate(`{
    const g=window.__lansdale, sim=g.room.sim;
    const step=sim.step.bind(sim);
    sim.step=()=>{
      step();
      Object.assign(sim.plows[1],{x:-126,z:676,yaw:Math.PI,speed:5.5,odo:20.9,dryUntil:0,coveredUntil:0});
    };
    Object.assign(g.input,{yaw:0.66,pitch:-0.16,distance:2});
  }`);
  await page.waitForFunction("window.__lansdale.plows[1].odo === 20.9");
  await page.waitForTimeout(2300);
  await page.screenshot({path:"test-results/plume.png"});
  expect(await page.pageErrors()).toEqual([]);
});

import {expect,test} from "@playwright/test";

test("Fourth Street plow throws powder from its working blade", async ({page}) => {
  const errors: string[] = [];
  page.on("console", msg => { if (msg.text().includes("Shader Error")) errors.push(msg.text()); });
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
  await page.evaluate("Object.assign(window.__lansdale.room.sim.players.get('solo').state,{x:-126,z:667});Object.assign(window.__lansdale.input,{yaw:Math.PI,pitch:-0.43,distance:4})");
  await page.waitForTimeout(1100);
  await page.screenshot({path:"test-results/blade.png"});
  await page.evaluate("Object.assign(window.__lansdale.room.sim.players.get('solo').state,{x:-121,z:683});Object.assign(window.__lansdale.input,{yaw:0.66,pitch:-0.16,distance:2})");
  // Advance the storm and let the same patch of cleared road fill back in.
  await page.evaluate(`{
    const sim = window.__lansdale.room.sim;
    sim.tick += 120 * 30;
    const step = sim.step.bind(sim);
    sim.step = () => {
      step();
      Object.assign(sim.plows[1], {speed:0, dryUntil:20.9, coveredUntil:20.9});
    };
  }`);
  await page.waitForFunction("window.__lansdale.plows[1].coveredUntil === 20.9");
  await page.waitForTimeout(1200);
  await page.screenshot({path:"test-results/refilled.png"});
  expect(errors).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});

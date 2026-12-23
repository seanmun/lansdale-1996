import { test, expect } from "@playwright/test";

test("snowmobile rider keeps the suit when dismounting and returning", async ({page})=>{
  await page.goto("/?solo&at=53,89&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate(`{
    const g=window.__lansdale, sim=g.room.sim;
    const index=sim.vehicles.findIndex(v=>v.kind==="snowmobile");
    const step=sim.step.bind(sim);
    sim.step=()=>{
      step();
      Object.assign(sim.vehicles[index].state,{x:53,z:84,yaw:2.1,speed:0});
      const d=sim.drivers[index+1];
      Object.assign(d,{mode:window.testMode||0,yaw:2.95});
      Object.assign(d.state,{x:54.6,y:0,z:85});
    };
    Object.assign(g.input,{pitch:-0.12,distance:1.3,yaw:-0.12});
  }`);
  for (const [name,mode] of [["seated",0],["dismounted",3],["returned",0]]) {
    await page.evaluate(m=>Reflect.set(window,"testMode",m),mode);
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/rider-"+name+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

test("the plow stacks the pool lot at the far end",async ({page})=>{
  await page.goto("/?solo&at=-83,650&time=13:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.17,distance:3,yaw:-1.6})");
  await page.waitForTimeout(1800);
  await page.screenshot({path:"test-results/pool-mountain.png"});
  expect(await page.pageErrors()).toEqual([]);
});

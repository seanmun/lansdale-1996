import { test, expect } from "@playwright/test";


test("a knock at a front door brings a resident outside", async ({page})=>{
  await page.goto("/?solo&at=53,89&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady && window.__lansdale.doors.size");
  await page.evaluate(`{
    const g=window.__lansdale;
    const door=[...g.doors.values()].sort((a,b)=>Math.hypot(a.x-53,a.z-89)-Math.hypot(b.x-53,b.z-89))[0];
    const point={x:door.x+1.35*Math.sin(door.yaw),y:door.y,z:door.z+1.35*Math.cos(door.yaw)};
    const sim=g.room.sim;
    const step=sim.step.bind(sim);
    sim.step=()=>{ step(); Object.assign(sim.players.get("solo").state,point); };
    Object.assign(g.input,{yaw:door.yaw,pitch:-0.1,distance:2.7});
    const toast=g.toast.bind(g);
    g.toast=text=>{window.answer=text;toast(text);};
  }`);
  await expect(page.getByText(/Knock on door/)).toBeVisible({timeout:8000});
  await page.keyboard.press("q");
  await page.waitForFunction("window.answer?.includes('Snow day')",null,{timeout:9000});
  await page.screenshot({path:"test-results/knock.png"});
  expect(await page.pageErrors()).toEqual([]);
});

test("family doors stay reserved while a neighbor answers a snowball", async ({page}) => {
  await page.goto("/?solo&at=58,51&time=13:30");
  await page.waitForFunction("window.__lansdale?.doors.has('b0270') && window.__lansdale.modelReady");
  // 27 Fairview is shared by Sean and Patrick, next door to 25.
  expect(await page.evaluate("window.__lansdale.doors.has('b0272')")).toBe(true);
  await page.evaluate(`{
    const g=window.__lansdale;
    g.onImpact({eventId:12345, kind:"object", target:"b0270", x:65.5,y:1,z:52.22});
    Object.assign(g.input,{yaw:-Math.PI/2,distance:2,pitch:0.12});
  }`);
  await expect(page.getByText("Hey! Watch the windows!")).toBeVisible();
  await page.screenshot({path:"test-results/neighbor.png"});
  expect(await page.pageErrors()).toEqual([]);
});

for (const character of ["sean","patrick","sam"]) test("Gail answers the door for "+character, async ({page}) => {
  test.setTimeout(60000);
  await page.goto("/?solo&at=58,57&time=13:30&character="+character);
  await page.waitForFunction("window.__lansdale?.modelReady && window.__lansdale.doors.has('b0272')");
  await page.evaluate(`{
    const g=window.__lansdale, sim=g.room.sim, door=g.doors.get('b0272');
    const step=sim.step.bind(sim);
    sim.step=()=>{ step(); Object.assign(sim.players.get("solo").state,
      {x:door.x-1.6,y:door.y,z:door.z+0.7}); };
    Object.assign(g.input,{yaw:door.yaw-0.3,pitch:-0.1,distance:1.6});
  }`);
  await expect(page.getByText(/Knock on door/)).toBeVisible();
  const model=page.waitForResponse(r=>r.url().endsWith("/models/gail-meshy.glb"));
  await page.keyboard.press("q");
  expect((await model).ok()).toBe(true);
  if(character==="sam"){
    await expect(page.getByText("You: Can Sean and Pat come out to play?")).toBeVisible();
    await expect(page.getByText(/Good luck finding them!/)).toBeVisible();
  }else await expect(page.getByText("Gail: Come on in for some hot cocoa!")).toBeVisible();
  await page.screenshot({path:"test-results/gail-"+character+".png"});
  expect(await page.pageErrors()).toEqual([]);
});

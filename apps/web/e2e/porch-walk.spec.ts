import {expect,test} from "@playwright/test";

test("sidewalk views of steps and windows", async ({page})=>{
  const errors:string[]=[];
  page.on("console",m=>{if(/Shader Error|VALIDATE_STATUS|WebGLProgram/.test(m.text())) errors.push(m.text().slice(-600));});
  await page.goto("/?solo&time=13:00&at=-121,50");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(const [name,x,z,pitch,distance] of [
    ["steps",-121,50,-.14,2],["west",-121,44,.11,5.5],["east",-121,48,.11,5.5],
    ["row",-121,61,.11,5.5],["close",-116.9,46.45,-.15,3.5]
  ] as const){
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:${x},z:${z},y:${name==="close"?2.6:0.5}});
      Object.assign(g.input,{yaw:-Math.PI/2,pitch:${pitch},distance:${distance}});
    }`);
    await page.waitForTimeout(1200);
    if(name==="close") expect(await page.evaluate("window.__lansdale.selfPos.x")).toBeCloseTo(-116.9,1);
    await page.screenshot({path:"test-results/walk-"+name+".png"});
  }
  expect(errors).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});

test("walk past the 4th Street bay at default camera distance",async({page})=>{
  test.setTimeout(180000);
  await page.goto("/?solo&time=20:00&at=-121,44");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for(let i=0;i<=12;i++){
    const z=43.6+i*.4;
    await page.evaluate(`{
      const g=window.__lansdale;
      Object.assign(g.room.sim.players.get("solo").state,{x:-121,z:${z}});
      Object.assign(g.input,{yaw:-Math.PI/2,pitch:.12,distance:5.5});
    }`);
    await page.waitForTimeout(i ? 400 : 1400);
    // Follow the center of the same bay, keeping the window frame stationary.
    if(i%3===0)await page.screenshot({path:"test-results/desktop-"+i+".png"});
    const x=Math.round(400+(46.45-z-.45)*250/Math.tan(31*Math.PI/180)/10.25);
    await page.screenshot({path:"test-results/pass-"+i+".png",clip:{x:x-104,y:124,width:208,height:166}});
  }
  expect(await page.pageErrors()).toEqual([]);
});

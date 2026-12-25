import {test,expect} from "@playwright/test";
test("4th Street porch windows from three angles",async({page})=>{
  const errors:string[]=[];
  page.on("console",msg=>{if(/Shader Error|VALIDATE_STATUS|WebGLProgram|mergeGeometries/.test(msg.text()))errors.push(msg.text().slice(0,1400));});
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const lookup = gl.getUniformLocation, upload = gl.uniform1f;
    const bedtime = new WeakSet<WebGLUniformLocation>();
    gl.getUniformLocation = function(program, name) {
      const location = lookup.call(this, program, name);
      if (name === "uBedtime" && location) bedtime.add(location);
      return location;
    };
    gl.uniform1f = function(location, value) {
      if (location && bedtime.has(location)) document.body.dataset.bedtime = String(value);
      upload.call(this, location, value);
    };
  });
  await page.setViewportSize({width:1200,height:750});
  await page.goto("/?solo&time=20:00&at=-119,46.5");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const [name,z] of [["left",44.4],["center",46.5],["right",48.6],["neighbor",53.55]] as const){
    await page.evaluate(`{
      const z = ${z};
      const g=Reflect.get(window,"__lansdale");
      Object.assign(g.room.sim.players.get("solo").state,{x:-119,z});
      Object.assign(g.input,{yaw:-Math.PI/2-Math.atan2((z>51?53.55:46.5)-z,3),pitch:0.43,distance:0.2});
    }`);
    await page.waitForTimeout(1150);
    await page.screenshot({path:"test-results/pane-"+name+".png"});
  }
  for(const [hour,bedtime] of [["02","240"],["13","0"]] as const) {
    await page.evaluate(h=>history.replaceState(null,"","?solo&at=-119,46.5&time="+h+":00"),hour);
    await expect(page.locator("body")).toHaveAttribute("data-bedtime",bedtime);
    await page.waitForTimeout(500);
    await page.screenshot({path:"test-results/pane-"+hour+".png"});
  }
  expect(errors).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});

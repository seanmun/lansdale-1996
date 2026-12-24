import {test,expect} from "@playwright/test";
for(const [name,x,z,yaw] of [
  ["hoop",-58.85,215,0],["pitch",-154.85,12,0],["fence",-96.8,65.3,0],
  ["grill",50.5,10,0]
] as const){
  test("winter backyard "+name,async({page})=>{
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(/Shader Error|mergeGeometries|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
    await page.setViewportSize({width:1080,height:675});
    await page.goto('/?solo&time=12:00&at='+x+','+z);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate("Object.assign(window.__lansdale.input,{yaw:"+yaw+",distance:2.3,pitch:-0.13})");
    await page.waitForTimeout(1800);
    await page.screenshot({path:"test-results/yard-"+name+".png"});
    if(name==="fence"){
      await page.keyboard.down("ArrowUp");
      await page.waitForFunction("window.__lansdale.selfPos.z < 61.3",undefined,{timeout:15000});
      await page.keyboard.up("ArrowUp");
      await page.screenshot({path:"test-results/yard-contact.png"});
      expect(await page.evaluate("window.__lansdale.selfPos.z")).toBeGreaterThan(61.18);
    }
    expect(errors).toEqual([]);
  });
}

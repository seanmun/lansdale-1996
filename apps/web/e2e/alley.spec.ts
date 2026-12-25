import {test, expect} from "@playwright/test";

for (const [quality, at, yaw] of [["full","24,36.5",-Math.PI/2],["light","-288.6,100",0]] as const) {
  test(`frozen alley on ${quality}`, async ({page})=>{
    const errors:string[]=[];
    page.on("console", msg=>{if (/Shader Error|GL_INVALID|WebGLProgram/.test(msg.text())) errors.push(msg.text().slice(0,1200));});
    await page.setViewportSize({width:1000,height:650});
    await page.goto(`/?solo&time=13:00&at=${at}&quality=${quality}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input,{yaw:${yaw},pitch:-0.38,distance:3})`);
    await page.waitForTimeout(1750);
    await page.screenshot({path:`test-results/alley-${quality}.png`});
    expect(errors).toEqual([]);
    expect(await page.pageErrors()).toEqual([]);
    expect(await page.evaluate("window.__lansdale.self.y")).toBeGreaterThan(0.02);
  });
}

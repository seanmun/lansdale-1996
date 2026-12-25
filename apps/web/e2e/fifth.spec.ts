import { expect, test } from "@playwright/test";
test("Fifth Street from the field", async ({page}) => {
  await page.goto("/?solo&time=15:00&at=39,80");
  await page.waitForFunction("window.__lansdale?.modelReady");
  for (const [name,pitch,distance] of [["rear",0.19,5.5],["yard",-0.58,9]]) {
    await page.evaluate(`Object.assign(window.__lansdale.input,{yaw:Math.PI/2,pitch:${pitch},distance:${distance}})`);
    await page.waitForTimeout(1800);
    expect(await page.evaluate("window.__lansdale.room.sim.players.get('solo').state.x")).toBeCloseTo(39,0);
    await page.screenshot({path:`test-results/fifth-${name}.png`});
  }
});

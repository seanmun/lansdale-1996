import { expect, test } from "@playwright/test";

for (const [name,x] of [["miller",16],["stine",13]] as const) {
  test(`${name} at the pool court takes snowball hits without a player slot or score`, async ({page}) => {
    await page.goto(`/?solo&at=${x},702.1&time=12:00`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.21})");
    await page.keyboard.press("KeyE");
    await page.waitForFunction("window.__lansdale.self.snow===2");
    await page.screenshot({path:`test-results/${name}-court.png`});
    await page.keyboard.down("KeyF");
    await page.waitForFunction("window.__lansdale.throwPower===1");
    await page.keyboard.up("KeyF");
    await page.waitForFunction("window.__lansdale.impactCount===1");
    expect(await page.evaluate("window.__lansdale.lastImpact.target")).toBe(`guest-${name}`);
    expect(await page.evaluate(`window.__lansdale.hitAt.has('guest-${name}')`)).toBe(true);
    expect(await page.evaluate("window.__lansdale.remotes.size")).toBe(0);
    expect(await page.evaluate("window.__lansdale.self.score")).toBe(0);
    expect(await page.pageErrors()).toEqual([]);
  });

  test(`${name} guest studio shows both sides`, async ({page}) => {
    await page.setViewportSize({width: 900,height: 960});
    await page.goto(`/?studio=${name}`);
    await expect(page.getByText(/· Neighborhood guest/)).toBeVisible();
    await page.waitForFunction(id => {
      const gl = document.querySelector("canvas")?.getContext("webgl2");
      return !!gl && performance.getEntriesByType("resource").some(e => e.name.includes(id+"-meshy.glb"));
    }, name);
    await page.waitForTimeout(1800);
    await page.screenshot({path:`test-results/${name}-front.png`});
    await page.getByRole("slider").press("End");
    await page.waitForTimeout(700);
    await page.screenshot({path:`test-results/${name}-back.png`});
    expect(await page.pageErrors()).toEqual([]);
  });
}

test("the lobby court shortcut starts with both guests in daylight",async ({page})=>{
  await page.goto("/");
  await page.getByTestId("pool-court").click();
  await page.waitForFunction("window.__lansdale?.modelReady");
  expect(await page.evaluate("window.__lansdale.room.activity.guests.map(g=>g.name)")).toEqual(["Miller","Stine"]);
  await page.waitForTimeout(2000);
  await page.screenshot({path:"test-results/court-guests.png"});
  expect(await page.pageErrors()).toEqual([]);
});

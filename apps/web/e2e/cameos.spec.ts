import { expect, test } from "@playwright/test";

test("Miller at the pool court takes snowball hits without a player slot or score", async ({page}) => {
  await page.goto("/?solo&cameos&at=16,702.1&time=12:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.21})");
  await page.keyboard.press("KeyE");
  await page.waitForFunction("window.__lansdale.self.snow===2");
  await page.screenshot({path:"test-results/miller-court.png"});
  await page.keyboard.down("KeyF");
  await page.waitForFunction("window.__lansdale.throwPower===1");
  await page.keyboard.up("KeyF");
  await page.waitForFunction("window.__lansdale.impactCount===1");
  expect(await page.evaluate("window.__lansdale.lastImpact.target")).toBe("guest-miller");
  expect(await page.evaluate("window.__lansdale.hitAt.has('guest-miller')")).toBe(true);
  expect(await page.evaluate("window.__lansdale.remotes.size")).toBe(0);
  expect(await page.evaluate("window.__lansdale.self.score")).toBe(0);
  expect(await page.pageErrors()).toEqual([]);
});

test("Miller guest studio shows his jersey on both sides", async ({page}) => {
  await page.setViewportSize({width: 900,height: 960});
  await page.goto("/?studio=miller");
  await expect(page.getByText("Miller · Neighborhood guest")).toBeVisible();
  await page.waitForFunction(() => {
    const gl = document.querySelector("canvas")?.getContext("webgl2");
    return !!gl && performance.getEntriesByType("resource").some(e => e.name.includes("miller-meshy.glb"));
  });
  await page.waitForTimeout(1800);
  await page.screenshot({path:"test-results/miller-front.png"});
  await page.getByRole("slider").press("End");
  await page.waitForTimeout(700);
  await page.screenshot({path:"test-results/miller-back.png"});
  expect(await page.pageErrors()).toEqual([]);
});

import { expect, test } from "@playwright/test";

for (const [street, at, yaw] of [
  ["sam", "-122,50", -Math.PI / 2],
  ["fairview", "58,51", -1.85],
  ["seventh", "307,57", 1.75],
] as const) {
  test(`winter houses on ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", msg => {
      if (msg.type() === "error" && /mergeGeometries/.test(msg.text())) errors.push(msg.text());
    });
    page.on("pageerror", e => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 750 });
    await page.goto(`/?solo&time=12:00&at=${at}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input, {yaw: ${yaw}, pitch: 0.08})`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/houses-${street}.png` });
    expect(errors).toEqual([]);
  });
}

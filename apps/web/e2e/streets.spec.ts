import { expect, test } from "@playwright/test";

for (const [street, at, yaw] of [
  ["fairview", "52.75,54", 3.04],
  ["crossing", "52.75,40", 0.38],
] as const) {
  test(`winter streets on ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 750 });
    await page.goto(`/?solo&time=12:00&at=${at}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input, {yaw: ${yaw}, pitch: -0.27})`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/streets-${street}.png` });
    expect(errors).toEqual([]);
  });
}

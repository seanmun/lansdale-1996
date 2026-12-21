import { expect, test } from "@playwright/test";

for (const [street, at, yaw, time] of [
  ["fairview", "58,51", -1.85, "21:00"],
  ["seventh", "307,57", 1.75, "12:00"],
  ["van", "52,46", -2.34, "12:00"],
] as const) {
  test(`winter details on ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 750 });
    await page.goto(`/?solo&time=${time}&at=${at}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input, {yaw: ${yaw}, pitch: 0.08})`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/details-${street}.png` });
    expect(errors).toEqual([]);
  });
}

import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** ?time= pins the sky to an Eastern time of day. Screenshots are kept for review. */
for (const [time, label, file] of [
  ["12:00", "12:00 PM", "noon"],
  ["16:35", "4:35 PM", "dusk"],
  ["21:00", "9:00 PM", "night"],
] as const) {
  test(`sky at ${time} Eastern`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1100, height: 650 });
    await page.goto(`/?solo&time=${time}`);
    await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
    await expect(page.locator(".tag").nth(1)).toHaveText(label);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `test-results/sky-${file}-bank.png` });
    // Look south-east down the hockey aisle.
    await page.evaluate(`(${game}.input.yaw = -2.2, ${game}.input.pitch = -0.25, ${game}.input.distance = 7)`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/sky-${file}-lot.png` });
    expect(errors).toEqual([]);
  });
}

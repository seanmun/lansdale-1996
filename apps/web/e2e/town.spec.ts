import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** The neighbourhood beyond the bank: sections load where you are. Screenshots are kept for review. */
for (const [at, street, file, time] of [
  ["fairview", "Fairview Ave", "fairview", "12:00"],
  ["e 2nd", "E 2nd St", "second", "12:00"],
  ["n line", "N Line St", "line-night", "21:00"],
] as const) {
  test(`town at ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1100, height: 650 });
    await page.goto(`/?solo&time=${time}&at=${encodeURIComponent(at)}`);
    await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
    await expect(page.getByTestId("where")).toContainText(/ (St|Ave)/);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/town-${file}.png` });
    await page.evaluate(`(${game}.input.yaw = 1.2, ${game}.input.pitch = -0.5, ${game}.input.distance = 12)`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/town-${file}-high.png` });
    // Walk a few seconds and stay on the map.
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(2500);
    await page.keyboard.up("ArrowUp");
    expect(errors).toEqual([]);
  });
}

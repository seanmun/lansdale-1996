import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** Street signs, building numbers and the map, so the town can be told apart. Screenshots are kept for review. */
test("signs, number plates and the map", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1100, height: 650 });
  // On E 5th St, a block along from the bank.
  await page.goto("/?solo&time=12:00&at=-2,150");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  for (const [i, yaw] of [0.6, 2.2, -2.2, -0.6].entries()) {
    await page.evaluate(`(${game}.input.yaw = ${yaw}, ${game}.input.pitch = 0.05, ${game}.input.distance = 4)`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/signs-corner-${i}.png` });
  }
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("minimap")).toHaveClass(/big/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/signs-map-big.png" });
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("minimap")).not.toHaveClass(/big/);

  // The map shrinks to an icon. M still opens the large one from there, and goes back to the icon.
  await page.getByTestId("map-close").click();
  await expect(page.getByTestId("minimap")).toHaveCount(0);
  await page.screenshot({ path: "test-results/corner-icons.png" });
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("minimap")).toHaveClass(/big/);
  await page.keyboard.press("KeyM");
  await expect(page.getByTestId("map-open")).toBeVisible();
  await page.getByTestId("map-open").click();
  await expect(page.getByTestId("minimap")).toBeVisible();
  expect(errors).toEqual([]);
});

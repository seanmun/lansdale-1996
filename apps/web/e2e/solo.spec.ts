import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** Opening the site with no room goes straight into a one-player game that needs no server. */
test("solo: open the page, run, pack a snowball and throw it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
  await page.screenshot({ path: "test-results/solo-start.png" });

  const z0 = (await page.evaluate(`${game}.selfPos.z`)) as number;
  await page.keyboard.down("KeyS");
  await page.waitForTimeout(900);
  await page.screenshot({ path: "test-results/solo-run-toward-camera.png" });
  await page.keyboard.up("KeyS");
  expect((await page.evaluate(`${game}.selfPos.z`)) as number).toBeGreaterThan(z0 + 2);

  await page.keyboard.down("KeyD");
  await page.waitForTimeout(700);
  await page.keyboard.up("KeyD");
  await page.screenshot({ path: "test-results/solo-after-right.png" });

  await expect(page.getByTestId("prompt")).toContainText("to pack a snowball");
  await page.keyboard.press("KeyE");
  await expect(page.getByTestId("prompt")).toContainText("release to throw");
  await page.keyboard.down("KeyF");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/solo-aiming.png" });
  await page.keyboard.up("KeyF");
  await page.waitForFunction(`${game}.impactCount === 1`);
  expect(errors).toEqual([]);
});

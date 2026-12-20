import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** Opening the site with no room goes straight into a one-player game that needs no server. */
test("solo: open the page, run, pack a snowball and throw it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?solo&at=17.3,27.8");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
  await page.screenshot({ path: "test-results/solo-start.png" });

  // Started by the bank instead of at home, so look east, the way the run goes.
  await page.evaluate(`${game}.input.yaw = ${-Math.PI / 2}`);
  const x0 = (await page.evaluate(`${game}.selfPos.x`)) as number;
  await page.keyboard.down("ArrowUp");
  // A short run east, staying on the unplowed snow. It ends at a distance, not a time: a slow software
  // renderer may draw one frame in half a second. The screenshot is not waited for, for the same reason.
  const running = page.screenshot({ path: "test-results/solo-running.png" });
  await page.waitForFunction(`${game}.selfPos.x > ${x0 + 0.8}`);
  await page.keyboard.up("ArrowUp");
  await running;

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

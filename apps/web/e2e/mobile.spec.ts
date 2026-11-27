import { devices, expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** A phone: no keyboard or mouse, only the on-screen stick and buttons. */
test("phone: stick moves, Pack and Throw buttons work", async ({ browser }) => {
  const { defaultBrowserType: _, ...phone } = devices["iPhone 13 landscape"];
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });

  const stick = page.locator(".stick");
  const box = (await stick.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const z0 = (await page.evaluate(`${game}.selfPos.z`)) as number;
  // Pull the stick down: run toward the camera.
  await stick.dispatchEvent("pointerdown", { pointerId: 7, clientX: cx, clientY: cy + 50, bubbles: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: "test-results/mobile-running.png" });
  await stick.dispatchEvent("pointerup", { pointerId: 7, clientX: cx, clientY: cy + 50, bubbles: true });
  expect((await page.evaluate(`${game}.selfPos.z`)) as number).toBeGreaterThan(z0 + 2);

  const press = async (name: string, holdMs: number) => {
    const b = page.getByRole("button", { name });
    await b.dispatchEvent("pointerdown", { pointerId: 9, bubbles: true });
    await page.waitForTimeout(holdMs);
    await b.dispatchEvent("pointerup", { pointerId: 9, bubbles: true });
  };
  await press("Pack", 80);
  await expect(page.getByRole("button", { name: "Throw" })).toBeVisible();
  await page.screenshot({ path: "test-results/mobile-holding.png" });
  await press("Throw", 300);
  await page.waitForFunction(`${game}.impactCount === 1`);
  expect(errors).toEqual([]);
  await context.close();
});

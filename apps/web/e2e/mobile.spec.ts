import { devices, expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** A phone: no keyboard or mouse, only the on-screen stick and buttons. */
test("phone: stick moves, Pack and Throw buttons work", async ({ browser }) => {
  const { defaultBrowserType: _, ...phone } = devices["iPhone 13 landscape"];
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?solo&at=17.3,27.8");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });

  const stick = page.locator(".stick");
  const box = (await stick.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Started by the bank instead of at home, so look east, the way the run goes.
  await page.evaluate(`${game}.input.yaw = ${-Math.PI / 2}`);
  const x0 = (await page.evaluate(`${game}.selfPos.x`)) as number;
  // Push the stick up: run east across the lot, staying on the unplowed snow.
  await stick.dispatchEvent("pointerdown", { pointerId: 7, clientX: cx, clientY: cy - 30, bubbles: true });
  await page.waitForFunction(`${game}.selfPos.x > ${x0} + 1`);
  await stick.dispatchEvent("pointerup", { pointerId: 7, clientX: cx, clientY: cy - 30, bubbles: true });
  expect((await page.evaluate(`${game}.selfPos.x`)) as number).toBeGreaterThan(x0 + 1);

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

  // Two fingers spreading apart on the scene bring the camera closer.
  const before = (await page.evaluate(`${game}.input.distance`)) as number;
  const cdp = await context.newCDPSession(page);
  const pts = (gap: number) => [
    { x: 420 - gap, y: 150, id: 1 },
    { x: 420 + gap, y: 150, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(30) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(60) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(90) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  expect((await page.evaluate(`${game}.input.distance`)) as number).toBeLessThan(before * 0.6);
  expect(errors).toEqual([]);
  await context.close();
});

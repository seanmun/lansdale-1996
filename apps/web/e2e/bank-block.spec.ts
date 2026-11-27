import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

/** Smoke test of the default world and the character model, with screenshots for review. */
test("the bank block loads with the character model", async ({ browser }) => {
  const code = `BANK-${Date.now().toString(36)}`;
  const errors: string[] = [];
  const open = async (name: string) => {
    const page = await (await browser.newContext()).newPage();
    page.on("pageerror", (e) => errors.push(`${name} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/status of 522/.test(m.text())) errors.push(`${name} console: ${m.text()}`);
    });
    await page.goto(`/?room=${code}`);
    await page.getByTestId("name").fill(name);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    return page;
  };
  const p1 = await open("Sean");
  const p2 = await open("Friend");
  await expect(p1.locator(".tag")).toHaveText("The bank");
  await expect(p1.getByTestId("roster").locator("li")).toHaveCount(2);

  // The character model is a large download; wait until it is on screen.
  await p1.waitForFunction(`${game}.modelReady === true`, undefined, { timeout: 60_000 });
  await p2.waitForFunction(`${game}.modelReady === true`, undefined, { timeout: 60_000 });

  const look = async (page: typeof p1, yaw: number, pitch: number, file: string) => {
    await page.evaluate(`(${game}.input.yaw = ${yaw}, ${game}.input.pitch = ${pitch})`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/${file}.png` });
  };
  await look(p1, 0, -0.05, "bank-north");
  await look(p1, Math.PI, -0.1, "bank-south");
  await look(p1, Math.PI / 2, -0.1, "bank-west");
  // P1 turns to face P2, and P2 looks back at them: a front view of the model.
  await p1.evaluate(`${game}.input.yaw = ${-Math.PI / 2}`);
  await look(p2, Math.PI / 2, -0.05, "character-front");

  // Running toward the camera shows the local player from the front.
  await p1.locator("canvas").click({ position: { x: 600, y: 300 } });
  await p1.keyboard.down("KeyS");
  await p1.waitForTimeout(700);
  await p1.screenshot({ path: "test-results/self-front-running.png" });
  await p1.keyboard.up("KeyS");
  await p1.waitForTimeout(400);
  await p1.screenshot({ path: "test-results/self-front-idle.png" });
  // Running sideways turns the character side-on.
  await p1.keyboard.down("KeyA");
  await p1.waitForTimeout(350);
  await p1.screenshot({ path: "test-results/self-side-running.png" });
  await p1.keyboard.up("KeyA");

  // Walk out of the lot toward Broad St and check the walk animation from behind.
  await p1.evaluate(`${game}.input.yaw = ${Math.PI / 2}`);
  await p1.locator("canvas").click({ position: { x: 600, y: 300 } });
  await p1.keyboard.down("KeyW");
  await p1.waitForTimeout(900);
  await p1.screenshot({ path: "test-results/character-walking.png" });
  // A low hedge edges the lot: hop it.
  await p1.keyboard.down("Space");
  await p1.waitForFunction(`${game}.selfPos.x < 6.3`);
  await p1.keyboard.up("Space");
  await p1.keyboard.up("KeyW");
  // Past the hedge is unplowed snow: pack one and throw it.
  await expect(p1.getByTestId("prompt")).toContainText("to pack a snowball");
  await p1.keyboard.press("KeyE");
  await p1.waitForTimeout(450);
  await p1.screenshot({ path: "test-results/character-packing.png" });
  await expect(p1.getByTestId("prompt")).toContainText("release to throw");
  await p1.screenshot({ path: "test-results/character-holding.png" });
  await p1.keyboard.down("KeyF");
  await p1.waitForTimeout(200);
  await p1.keyboard.up("KeyF");
  await p1.waitForTimeout(280);
  await p1.screenshot({ path: "test-results/character-throwing.png" });
  await p1.waitForFunction(`${game}.impactCount === 1`);
  await p2.waitForFunction(`${game}.impactCount === 1`);

  expect(errors).toEqual([]);
});

import { expect, test, type Page } from "@playwright/test";

const game = "window.__lansdale";

test("street hockey: take the ball off the face-off, shoot it into the net, and the game goes on", async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
  const code = `HOCKEY-${Date.now().toString(36)}`;
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/?room=${code}&world=test-street&nostage`);
    await page.getByTestId("name").fill(`Kid ${i + 1}`);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    pages.push(page);
  }
  // The first into a room is Red, who shoot east.
  const [red, blue] = pages as [Page, Page];
  await red.getByTestId("start-hockey").click();
  // The face-off is over in three seconds, so only what lasts is checked here.
  await expect(red.getByTestId("team-scores")).toHaveText("Red 0Blue 0");
  await expect(blue.getByTestId("team-scores")).toHaveText("Red 0Blue 0");

  // The ball drops. Blue steps out of the way, and Red runs straight up the street onto it.
  await expect(red.getByTestId("prompt")).toContainText("Run into the ball", { timeout: 20_000 });
  await blue.keyboard.down("KeyA");
  await red.keyboard.down("KeyW");
  await expect(red.getByTestId("prompt")).toContainText("release to shoot", { timeout: 20_000 });
  await blue.keyboard.up("KeyA");
  expect(await red.evaluate(`${game}.carrying`)).toBe(true);
  expect(await blue.evaluate(`${game}.ballCarrier !== "" && ${game}.ballCarrier !== ${game}.selfId`)).toBe(true);
  await red.waitForFunction(`${game}.selfPos.x > 34`, undefined, { timeout: 20_000 });
  await red.keyboard.up("KeyW");

  // Wind up and let go: it is in, everyone hears about it, and they line up again.
  await red.keyboard.down("KeyF");
  await red.waitForTimeout(900);
  await red.keyboard.up("KeyF");
  await expect(blue.getByTestId("toast")).toContainText("GOAL! Kid 1 scores for Red", { timeout: 20_000 });
  await expect(blue.getByTestId("team-scores")).toHaveText("Red 1Blue 0");
  await expect(blue.getByTestId("fight")).toContainText("Face-off in");
  const at = await red.evaluate<{ x: number }>(`({ x: ${game}.predictor.state.x })`);
  expect(at.x).toBeLessThan(30);

  // With one side gone there is no game.
  await blue.context().close();
  await expect(red.getByTestId("toast")).toContainText("The game is off", { timeout: 30_000 });
  await expect(red.getByTestId("fight")).toHaveCount(0);
});

import { expect, test, type Page } from "@playwright/test";

const game = "window.__lansdale";

test("two players start a snowball fight, a hit scores, and both see the scoreboard", async ({ browser }) => {
  // Pages an earlier test left running would share this one CPU with the two here.
  for (const context of browser.contexts()) await context.close();
  const code = `FIGHT-${Date.now().toString(36)}`;
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/?room=${code}&world=test-street&nostage`);
    await page.getByTestId("name").fill(`Kid ${i + 1}`);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    pages.push(page);
    // It takes two: alone, the button is there but cannot be pressed.
    if (i === 0) await expect(page.getByTestId("start-fight")).toBeDisabled();
  }
  const [p1, p2] = pages as [Page, Page];
  await expect(p1.getByTestId("roster").locator("li")).toHaveCount(2);

  // The corner menu shrinks to an icon and comes back, and gets out of the way by itself for a fight.
  await p1.getByTestId("menu-close").click();
  await expect(p1.getByTestId("room-code")).toBeHidden();
  await p1.getByTestId("menu-open").click();
  await p1.getByTestId("start-fight").click();
  await expect(p1.getByTestId("menu-open")).toBeVisible();
  await p1.getByTestId("map-close").click();
  // The countdown lasts three seconds, so a slow machine may only catch the clock that follows it.
  for (const page of pages) await expect(page.getByTestId("fight")).toContainText(/Snowball fight in|\d:\d\d/);
  await p2.screenshot({ path: "test-results/fight-countdown.png" });
  // Once it is on, nobody can start another.
  await expect(p2.getByTestId("start-fight")).toHaveCount(0);

  // Player 1 backs onto the lawn and packs while the countdown runs.
  const startZ = await p1.evaluate<number>(`${game}.selfPos.z`);
  await p1.locator("canvas").first().click({ position: { x: 600, y: 300 } });
  await p1.keyboard.down("KeyS");
  await p1.waitForFunction(`${game}.selfPos.z > ${startZ + 2.5}`);
  await p1.keyboard.up("KeyS");
  await p1.keyboard.press("KeyE");
  await expect(p1.getByTestId("prompt")).toContainText("release to throw");
  for (const page of pages) await expect(page.getByTestId("scores")).toBeVisible();

  // Thrown straight at player 2, as the client would send it.
  const p2Id = await p2.evaluate<string>(`${game}.selfId`);
  await p1.evaluate(`(() => {
    const g = ${game};
    const t = g.remotes.get(${JSON.stringify(p2Id)}).view;
    const yaw = Math.atan2(-(t.x - g.selfPos.x), -(t.z - g.selfPos.z));
    g.room.send("throwSnowball", { yaw, pitch: 0.05, power: 1 });
  })()`);
  for (const page of pages) await page.waitForFunction(`${game}.lastImpact?.kind === "player"`);
  expect(await p1.evaluate(`${game}.lastImpact`)).toMatchObject({ target: p2Id, score: 1 });

  // Both scoreboards put player 1 on top with one point.
  for (const page of pages) {
    const top = page.getByTestId("scores").locator("li").first();
    await expect(top).toContainText("Kid 1");
    await expect(top.locator("strong")).toHaveText("1");
  }
  await expect(p1.getByTestId("toast")).toContainText("You got Kid 2! 1 point.");
  await p1.screenshot({ path: "test-results/fight-scored.png" });
  await p2.screenshot({ path: "test-results/fight-hit.png" });
});

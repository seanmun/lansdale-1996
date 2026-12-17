import { expect, test, type Page } from "@playwright/test";

const game = "window.__lansdale";

test("Red vs Blue: pick sides, see your team, and a hit counts for it", async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
  const code = `TEAM-${Date.now().toString(36)}`;
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/?room=${code}&world=test-street&nostage`);
    await page.getByTestId("name").fill(`Kid ${i + 1}`);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    pages.push(page);
  }
  const [p1, p2] = pages as [Page, Page];
  // Newcomers even up the sides.
  await expect(p1.getByTestId("roster").locator("li").nth(0)).toContainText("Red");
  await expect(p1.getByTestId("roster").locator("li").nth(1)).toContainText("Blue");

  // With both on Red there is nobody to fight.
  await p2.getByTestId("switch-team").click();
  await expect(p1.getByTestId("roster").locator("li").nth(1)).toContainText("Red");
  await p1.getByTestId("start-teams").click();
  await expect(p1.getByTestId("toast")).toContainText("Both teams need at least one player");
  await p2.screenshot({ path: "test-results/team-menu.png" });
  await p2.getByTestId("switch-team").click();
  await expect(p1.getByTestId("roster").locator("li").nth(1)).toContainText("Blue");

  await p1.getByTestId("start-teams").click();
  await expect(p1.getByTestId("team-scores")).toBeVisible();
  const startZ = await p1.evaluate<number>(`${game}.selfPos.z`);
  await p1.locator("canvas").first().click({ position: { x: 600, y: 300 } });
  await p1.keyboard.down("KeyS");
  await p1.waitForFunction(`${game}.selfPos.z > ${startZ + 2.5}`);
  await p1.keyboard.up("KeyS");
  await p1.keyboard.press("KeyE");
  await expect(p1.getByTestId("prompt")).toContainText("release to throw");
  const p2Id = await p2.evaluate<string>(`${game}.selfId`);
  await p1.evaluate(`(() => {
    const g = ${game};
    const t = g.remotes.get(${JSON.stringify(p2Id)}).view;
    const yaw = Math.atan2(-(t.x - g.selfPos.x), -(t.z - g.selfPos.z));
    g.input.yaw = yaw;
    g.room.send("throwSnowball", { yaw, pitch: 0.05, power: 1 });
  })()`);
  for (const page of pages) await expect(page.getByTestId("team-scores")).toHaveText(/Red 1\s*Blue 0/);
  await p1.screenshot({ path: "test-results/team-scored.png" });
});

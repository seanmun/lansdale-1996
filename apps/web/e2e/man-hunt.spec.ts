import { expect, test, type Page } from "@playwright/test";

const game = "window.__lansdale";

test("man hunt: the seekers count blind in the yard while the hiders go and hide", async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
  const code = `HUNT-${Date.now().toString(36)}`;
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/?room=${code}&world=test-street&nostage`);
    await page.getByTestId("name").fill(`Kid ${i + 1}`);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    pages.push(page);
  }
  await pages[0]!.getByTestId("start-hunt").click();
  await expect(pages[0]!.getByTestId("your-team").or(pages[0]!.getByTestId("fight"))).toBeVisible();
  // Which side seeks first is down to luck.
  const firstSeeks = await pages[0]!.getByTestId("counting").isVisible();
  const [seeker, hider] = (firstSeeks ? pages : [...pages].reverse()) as [Page, Page];
  await expect(seeker.getByTestId("counting")).toContainText("you're seeking");
  await expect(hider.getByTestId("fight")).toContainText("Go hide!");
  await expect(hider.getByTestId("hunt-count")).toHaveText("0 of 1 in jail");

  // Nobody is stuck behind the black screen, and it is dark out whatever the real time.
  await seeker.getByTestId("menu-open").click();
  await expect(seeker.getByRole("button", { name: "Leave" })).toBeVisible();
  await expect(seeker.locator(".top-left")).toContainText("8:30 PM", { timeout: 20_000 });

  // The seeker runs, and gets no further than the fence.
  await seeker.getByTestId("menu-close").click();
  await seeker.keyboard.down("KeyW");
  await seeker.keyboard.down("KeyD");
  await seeker.waitForTimeout(2500);
  const at = await seeker.evaluate<{ x: number; z: number }>(`({ x: ${game}.selfPos.x, z: ${game}.selfPos.z })`);
  expect(at.x).toBeLessThan(-6);
  expect(at.z).toBeLessThan(-22);

  // With the seeker gone there is no game.
  await seeker.context().close();
  await expect(hider.getByTestId("toast")).toContainText("Man hunt is off", { timeout: 30_000 });
  await expect(hider.getByTestId("fight")).toHaveCount(0);
});

test("hiding works on your own too: into a trash can and out again", async ({ page }) => {
  // Beside the can behind 25 Fairview Ave.
  await page.goto("/?solo&at=78.7,51.3");
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
  await expect(page.getByTestId("prompt")).toContainText("hide in the trash can");
  await page.keyboard.press("KeyQ");
  await expect(page.getByTestId("prompt")).toContainText("Nobody can see you");
  // The simulated position, not the drawn one, which takes a moment to slide into the can.
  const at = () => page.evaluate<number[]>(`[${game}.predictor.state.x, ${game}.predictor.state.z]`);
  const inside = await at();
  await page.keyboard.down("KeyS");
  await page.waitForTimeout(600);
  await page.keyboard.up("KeyS");
  expect(await at()).toEqual(inside);
  await page.keyboard.press("KeyQ");
  await expect(page.getByTestId("prompt")).toContainText("hide in the trash can");
});

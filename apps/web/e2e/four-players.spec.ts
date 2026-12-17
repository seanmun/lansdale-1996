import { Client } from "@colyseus/sdk";
import { MAX_PLAYERS, PROTOCOL_VERSION } from "@lansdale/shared";
import { expect, test, type Page } from "@playwright/test";

/** Shape of the debug handle the client exposes as window.__lansdale. */
interface DebugGame {
  selfId: string;
  selfPos: { x: number; y: number; z: number };
  impactCount: number;
  lastImpact: unknown;
  snowballs: Map<string, unknown>;
  remotes: Map<string, { view: { x: number; z: number; name: string } }>;
}
const game = "window.__lansdale";

test("four browsers share a room, see each other move, and see the same snowball land", async ({ browser }) => {
  // Pages an earlier test left running would share this one CPU with the four here.
  for (const context of browser.contexts()) await context.close();
  const code = `E2E-${Date.now().toString(36)}`;
  const pages: Page[] = [];
  const errors: string[] = [];

  for (let i = 0; i < 4; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`P${i + 1} pageerror: ${e.message}`));
    page.on("console", (m) => {
      // The first player probes for the room before creating it; the browser logs that 404 itself.
      if (m.type() === "error" && !m.location().url.includes("/matchmake/joinById/")) errors.push(`P${i + 1} console: ${m.text()}`);
    });
    await page.goto(`/?room=${code}&world=test-street&nostage`);
    await expect(page.getByTestId("code")).toHaveValue(code);
    await page.getByTestId("name").fill(`Kid ${i + 1}`);
    await page.getByTestId("join").click();
    await expect(page.getByTestId("room-code")).toHaveText(code);
    pages.push(page);
  }

  // Everyone sees all four players, by name.
  for (const page of pages) {
    await expect(page.getByTestId("roster").locator("li")).toHaveCount(4);
    for (let i = 0; i < 4; i++) await expect(page.getByTestId("roster")).toContainText(`Kid ${i + 1}`);
  }
  // Fill the other seats without a browser each; the next player is told the room is full.
  const client = new Client("ws://localhost:2567");
  const fillers = [];
  for (let i = 4; i < MAX_PLAYERS; i++) {
    const room = await client.joinById(code, { name: `Filler ${i + 1}`, protocolVersion: PROTOCOL_VERSION });
    room.onMessage("*", () => {});
    fillers.push(room);
  }
  const extra = await (await browser.newContext()).newPage();
  await extra.goto(`/?room=${code}&nostage`);
  await extra.getByTestId("join").click();
  await expect(extra.getByTestId("error")).toContainText("full");
  await extra.close();
  for (const room of fillers) await room.leave();
  await expect(pages[0]!.getByTestId("roster").locator("li")).toHaveCount(4);

  const [p1, p2] = pages as [Page, Page, Page, Page];
  const p1Id = await p1.evaluate<string>(`${game}.selfId`);
  const startZ = await p1.evaluate<number>(`${game}.selfPos.z`);

  // Player 1 spawns on the shovelled sidewalk: no snow there.
  await expect(p1.getByTestId("prompt")).toContainText("Find some snow");

  // Back up onto the lawn with the keyboard.
  await p1.locator("canvas").first().click({ position: { x: 600, y: 300 } });
  await p1.keyboard.down("KeyS");
  await p1.waitForFunction(`${game}.selfPos.z > ${startZ + 2.5}`);
  await p1.keyboard.up("KeyS");
  await expect(p1.getByTestId("prompt")).toContainText("to pack a snowball");

  // Player 2 sees player 1 in the new place.
  await p2.waitForFunction(`${game}.remotes.get(${JSON.stringify(p1Id)})?.view.z > ${startZ + 2.5}`);

  // Throwing with empty hands does nothing.
  await p1.keyboard.press("KeyF");
  await p1.waitForTimeout(400);
  expect(await p1.evaluate<number>(`${game}.snowballs.size + ${game}.impactCount`)).toBe(0);

  // Pack, aim, throw.
  await p1.keyboard.press("KeyE");
  await expect(p1.getByTestId("prompt")).toContainText("release to throw");
  await p1.keyboard.down("KeyF");
  await p1.waitForTimeout(250);
  await p1.screenshot({ path: "test-results/p1-aiming.png" });
  await p1.keyboard.up("KeyF");

  // All four clients get the same impact, once.
  for (const page of pages) await page.waitForFunction(`${game}.impactCount === 1`);
  const impacts = await Promise.all(pages.map((p) => p.evaluate<unknown>(`${game}.lastImpact`)));
  for (const impact of impacts) expect(impact).toEqual(impacts[0]);
  expect(impacts[0]).toMatchObject({ by: p1Id });
  await p1.waitForTimeout(600);
  for (const page of pages) {
    const g = await page.evaluate<Pick<DebugGame, "impactCount">>(`({ impactCount: ${game}.impactCount })`);
    expect(g.impactCount).toBe(1);
    expect(await page.evaluate<number>(`${game}.snowballs.size`)).toBe(0);
  }
  await p2.screenshot({ path: "test-results/p2-view.png" });

  // A player who leaves disappears for everyone else.
  await pages[3]!.getByRole("button", { name: "Leave" }).click();
  for (const page of pages.slice(0, 3)) await expect(page.getByTestId("roster").locator("li")).toHaveCount(3);

  expect(errors).toEqual([]);
});

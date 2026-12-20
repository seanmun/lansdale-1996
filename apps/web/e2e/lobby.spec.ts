import { expect, test } from "@playwright/test";

const game = "window.__lansdale";

test("lobby: flip through the characters, pick Tom and play solo as him", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1100, height: 650 });
  await page.goto("/");
  await expect(page.getByTestId("character-name")).toHaveText("Sean");
  await expect(page.getByText("Loading Sean")).toBeHidden({ timeout: 60_000 });
  await page.screenshot({ path: "test-results/lobby-sean.png" });

  await page.getByTestId("character-next").click();
  await expect(page.getByTestId("character-name")).toHaveText("Tom");
  await expect(page.getByText("Loading Tom")).toBeHidden({ timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "test-results/lobby-tom.png" });
  // On through the rest from the keyboard and round to the start, then back to Tom.
  for (const name of ["Matt", "Anthony", "Kevin", "Tommy", "Jason", "Lisa", "Hanna", "Patrick", "Gerry", "Sam", "Sean"]) {
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("character-name")).toHaveText(name);
  }
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("character-name")).toHaveText("Tom");

  await page.getByTestId("solo").click();
  await page.waitForFunction(`${game}?.modelReady === true`, undefined, { timeout: 60_000 });
  expect(await page.evaluate(`${game}.self.character`)).toBe("tom");
  // No name typed: he goes by the character's.
  expect(await page.evaluate(`${game}.self.name`)).toBe("Tom");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "test-results/lobby-playing-tom.png" });

  // The choice is remembered for next time.
  await page.goto("/");
  await expect(page.getByTestId("character-name")).toHaveText("Tom");
  expect(errors).toEqual([]);
});

test("lobby: the character picked is the one the server gives you in a room", async ({ page }) => {
  await page.goto(`/?room=TOM-${Date.now().toString(36)}&world=test-street`);
  await page.getByTestId("character-next").click();
  await expect(page.getByTestId("character-name")).toHaveText("Tom");
  await page.getByTestId("name").fill("Tommy");
  await page.getByTestId("join").click();
  await page.waitForFunction(`${game}?.self?.character === "tom"`, undefined, { timeout: 60_000 });
  expect(await page.evaluate(`${game}.self.name`)).toBe("Tommy");
});

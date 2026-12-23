import { expect, test } from "@playwright/test";

test("Sean packs, winds up and releases with the recorded snow bank available", async ({ page }) => {
  await page.goto("/?studio=sean");
  await page.waitForFunction(() => performance.getEntriesByType("resource").some(e => e.name.includes("animations.glb")));
  const length = await page.evaluate(async () => {
    const data = await (await fetch("/audio/steps.mp3")).arrayBuffer();
    return (await new OfflineAudioContext(1, 48000, 48000).decodeAudioData(data)).duration;
  });
  expect(length).toBeCloseTo(6.6, 1);
  await page.waitForTimeout(1500);
  await page.screenshot({path:"test-results/standing.png"});
  await page.getByRole("button", {name:"Throw", exact:true}).click();
  const start = Date.now();
  for (const [phase, ms] of [["pack", 350], ["wind", 2280], ["release", 2860]] as const) {
    await page.waitForTimeout(Math.max(0, start + ms - Date.now()));
    await page.screenshot({path:"test-results/" + phase + ".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

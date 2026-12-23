import { expect, test } from "@playwright/test";

test("chasing steps render in the correct ear and get louder as a driver closes in", async ({ page }) => {
  await page.goto("/audio/credits.txt");
  const levels = await page.evaluate(`(async () => {
    const { sfx } = await import("/src/game/audio.ts");
    const bytes = await (await fetch("/audio/steps.mp3")).arrayBuffer();
    const buffer = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes);
    const levels = [];
    for (const [x,z] of [[-3, 1], [3, 1], [0, 16], [0, 3]]) {
      const ctx = new OfflineAudioContext(2, 24000, 48000);
      // Schedule each strike at the start of a fresh stereo render.
      const player = Object.create(sfx);
      player.ctx = ctx;
      Object.defineProperty(ctx, "state", { value: "running" });
      player.steps = buffer;
      player.lastStep = { chase: -1 };
      Math.random = () => 0.5;
      player.chaseStep(x, 0, z, 0);
      const output = await ctx.startRendering();
      levels.push([0,1].map(c => output.getChannelData(c).reduce((sum,v) => sum + v*v, 0)));
    }
    return levels;
  })()`) as [number, number][];
  const [left, right, far, near] = levels;
  expect(left![0]).toBeGreaterThan(left![1]);
  expect(right![1]).toBeGreaterThan(right![0]);
  expect(far![0]).toBeGreaterThan(0);
  expect(near![0]).toBeGreaterThan(far![0] * 4);
});

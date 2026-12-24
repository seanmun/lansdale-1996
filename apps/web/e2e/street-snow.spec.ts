import { expect, test } from "@playwright/test";

test("Fairview tire tracks remain visible as powder accumulates", async ({ page }) => {
  await page.goto("/?solo&time=13:00&at=53,63");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{pitch:-0.32,yaw:Math.PI,distance:4})");
  await page.waitForTimeout(2100);

  for (const stage of ["check", "late"]) {
    if (stage === "late") {
      await page.evaluate("window.__lansdale.room.sim.tick+=4200");
      await page.waitForTimeout(1300);
    }
    const png = await page.screenshot({ path: `test-results/road-${stage}.png` });
    // A missing shader output can leave a flat street without any WebGL errors.
    // Compare the right wheel rut with powder on either side, away from the player.
    const contrast = await page.evaluate(async data => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 470;
      canvas.height = 293;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      function green(x: number) {
        const pixels = ctx.getImageData(x, 180, 8, 25).data;
        let sum = 0;
        for (let i = 1; i < pixels.length; i += 4) sum += pixels[i]!;
        return sum / (pixels.length / 4);
      }
      return Math.min(green(233), green(282)) - green(255);
    }, png.toString("base64"));
    expect(contrast, stage).toBeGreaterThan(5);
  }
});

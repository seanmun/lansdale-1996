import { expect, test } from "@playwright/test";

for (const [street, at, yaw] of [
  ["fairview", "52.75,54", 3.04],
  ["crossing", "52.75,40", 0.38],
] as const) {
  test(`winter streets on ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 750 });
    await page.goto(`/?solo&time=12:00&at=${at}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input, {yaw: ${yaw}, pitch: -0.27})`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/streets-${street}.png` });
    expect(errors).toEqual([]);
  });
}

for (const [quality, far] of [["full", 150], ["light", 105]] as const) {
  test(`houses stay visible during peak snowfall on ${quality}`, async ({page}) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const lookup = gl.getUniformLocation, upload = gl.uniform1f;
      const fog = new Map<WebGLUniformLocation, string>();
      gl.getUniformLocation = function(program, name) {
        const loc = lookup.call(this, program, name);
        if (loc && (name === "fogNear" || name === "fogFar")) fog.set(loc, name);
        return loc;
      };
      gl.uniform1f = function(loc, value) {
        const name = loc && fog.get(loc);
        if (name) Reflect.set(window, name, value);
        upload.call(this, loc, value);
      };
    });
    await page.goto(`/?solo&quality=${quality}&time=12:00&at=52.75,54`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`{
      const game = window.__lansdale;
      game.serverTick = () => 90 * 30;
      Object.assign(game.input, {yaw:3.04, pitch:-0.12});
    }`);
    await page.waitForTimeout(2000);
    await page.screenshot({path:`test-results/squall-${quality}.png`});
    expect(await page.evaluate("window.fogFar")).toBeCloseTo(far);
    expect(await page.evaluate("window.fogNear")).toBeGreaterThanOrEqual(far * 0.4);
  });
}

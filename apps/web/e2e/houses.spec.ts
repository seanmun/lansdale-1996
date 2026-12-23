import { expect, test } from "@playwright/test";

for (const [street, at, yaw] of [
  ["pool-lot", "-96,642", 0.35],
  ["sam", "-122,50", -Math.PI / 2],
  ["fairview", "58,51", -1.85],
  ["seventh", "307,57", 1.75],
] as const) {
  test(`winter houses on ${street}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", msg => {
      if (msg.type() === "error" && /mergeGeometries/.test(msg.text())) errors.push(msg.text());
    });
    page.on("pageerror", e => errors.push(e.message));
    await page.setViewportSize({ width: 1200, height: 750 });
    await page.goto(`/?solo&time=12:00&at=${at}`);
    await page.waitForFunction("window.__lansdale?.modelReady");
    await page.evaluate(`Object.assign(window.__lansdale.input, {yaw: ${yaw}, pitch: ${street === "pool-lot" ? -0.43 : 0.08}})`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/houses-${street}.png` });
    expect(errors).toEqual([]);
  });
}

test("house windows follow bedtime without reloading the neighborhood", async ({page}) => {
  const errors: string[] = [];
  page.on("console", msg => {
    if (/Shader Error|mergeGeometries|VALIDATE_STATUS/.test(msg.text())) errors.push(msg.text());
  });
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const lookup = gl.getUniformLocation, upload = gl.uniform1f;
    const bedtime = new WeakSet<WebGLUniformLocation>();
    gl.getUniformLocation = function(program, name) {
      const location = lookup.call(this, program, name);
      if (name === "uBedtime" && location) bedtime.add(location);
      return location;
    };
    gl.uniform1f = function(location, value) {
      if (location && bedtime.has(location)) document.body.dataset.bedtime = String(value);
      upload.call(this, location, value);
    };
  });
  await page.goto("/?solo&time=20:00&at=58,51");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-1.85,pitch:0.08})");
  for (const [hour, cutoff] of [["20", "0"], ["22", "0"], ["23", "60"], ["00", "120"], ["01", "180"], ["02", "240"]] as const) {
    await page.evaluate(h => history.replaceState(null, "", "?solo&at=58,51&time=" + h + ":00"), hour);
    await expect(page.locator("body")).toHaveAttribute("data-bedtime", cutoff);
    await page.screenshot({path: "test-results/windows-" + hour + ".png"});
  }
  expect(errors).toEqual([]);
  expect(await page.pageErrors()).toEqual([]);
});

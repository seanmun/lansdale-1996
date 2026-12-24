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

test("a late window hit wakes the next room on Fairview", async ({ page }) => {
  await page.setViewportSize({width:800, height:500});
  // Average a patch inside the intact right-hand window, away from the trim.
  const warmth = async (name: string) => {
    const png = await page.screenshot({path: "test-results/fairview-" + name + ".png"});
    return page.evaluate(async data => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.drawImage(img, 385, 160, 30, 15, 0, 0, 1, 1);
      const pixel = ctx.getImageData(0, 0, 1, 1).data;
      return pixel[0]! - pixel[2]!;
    }, png.toString("base64"));
  };
  await page.goto("/?solo&time=02:00&at=58,51");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-1.85,pitch:0.08})");
  await page.waitForTimeout(1800);
  expect(await warmth("before")).toBeLessThan(55);
  // Replay a server wall hit on the raised first floor of 25 Fairview.
  await page.evaluate(`{
    const game = window.__lansdale;
    const sim = game.room.sim;
    sim.wallHits.push({x:65.5, y:3.65, z:50.84, tick:sim.tick});
  }`);
  await page.waitForTimeout(2800);
  expect(await warmth("awake")).toBeGreaterThan(65);
  await page.waitForTimeout(12000);
  expect(await warmth("asleep")).toBeLessThan(55);
  expect(await page.pageErrors()).toEqual([]);
});

test("a noon window hit brings the resident onto the porch", async ({page}) => {
  await page.goto("/?solo&time=12:00&at=58,51");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-1.85,pitch:0.08})");
  await page.waitForTimeout(1800);
  await page.evaluate(`{
    const sim = window.__lansdale.room.sim;
    sim.wallHits.push({x:65.5,y:3.65,z:50.84,tick:sim.tick});
  }`);
  await page.waitForTimeout(2450);
  await page.screenshot({path:"test-results/peek.png"});
  await expect(page.getByText("Hey! Watch the windows!")).toBeVisible();
  await page.screenshot({path:"test-results/porch.png"});
  await page.waitForTimeout(6000);
  await page.screenshot({path:"test-results/returned.png"});
  expect(await page.pageErrors()).toEqual([]);
});

test("the field opposite 27 Fairview rises above the sidewalk",async({page})=>{
  await page.setViewportSize({width:1200,height:750});
  await page.goto("/?solo&at=53,63&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:1.52,pitch:-0.12,distance:3})");
  await page.waitForTimeout(2000);
  await page.screenshot({path:"test-results/fairview-field.png"});
  await page.goto("/?solo&at=32,104&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-Math.PI/2,pitch:-0.95,distance:63})");
  await page.waitForTimeout(1800);
  await page.screenshot({path:"test-results/fairview-overview.png"});
  await page.goto("/?solo&at=0,68&time=13:30");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.evaluate("Object.assign(window.__lansdale.input,{yaw:-1.85,pitch:-0.12,distance:4})");
  await page.waitForTimeout(1800);
  await page.screenshot({path:"test-results/fifth-grade.png"});
  expect(await page.pageErrors()).toEqual([]);
});

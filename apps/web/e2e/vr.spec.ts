import { expect, test } from "@playwright/test";

// Stub only the headset boundary. Three still renders both eyes and the real solo game runs.
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    const pulses: number[] = [];
    Object.assign(window,{ pulses });
    const pad = () => ({ hapticActuators: [{pulse: async (strength:number) => { pulses.push(strength); return true; }}], axes: [0,0,0,0], buttons: Array.from({length:6}, () => ({pressed:false})) });
    const left = pad(), right = pad();
    const mirror = { renders: 0 };
    Object.assign(window, { mirror });
    const viewport = WebGL2RenderingContext.prototype.viewport;
    WebGL2RenderingContext.prototype.viewport = function (...args) {
      if (args[2] === 512 && args[3] === 192) mirror.renders++;
      return viewport.apply(this, args);
    };
    const guide = { raised:false, labels: new Set<string>() };
    Object.assign(window, { guide });
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      guide.labels.add(args[0]);
      return draw.apply(this,args);
    };
    const session = Object.assign(new EventTarget(), {
      visibilityState: "visible", environmentBlendMode: "opaque", renderState: {},
      inputSources: [left,right].map((gamepad,i) => ({
        handedness: i ? "right" : "left", gripSpace: i+1, targetRaySpace: i+1, gamepad,
      })),
      requestReferenceSpace: async () => ({}),
      updateRenderState: () => {},
      cancelAnimationFrame: (id:number) => cancelAnimationFrame(id),
      requestAnimationFrame: (cb: (t:number, frame:unknown) => void) => requestAnimationFrame(t => cb(t, frame)),
      end: async () => { session.dispatchEvent(new Event("end")); },
    });
    const transform = (x:number,y:number,z:number) => ({
      position:{x,y,z}, orientation:{x:0,y:0,z:0,w:1},
      matrix:[1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1],
    });
    const eye = (x:number) => {
      const pose = transform(x + Number(Reflect.get(window,"headX") ?? 0),1.6,0);
      const pitch = Number(Reflect.get(window,"headPitch") ?? 0);
      pose.orientation.x = Math.sin(pitch/2);
      pose.orientation.w = Math.cos(pitch/2);
      pose.matrix[5] = pose.matrix[10] = Math.cos(pitch);
      pose.matrix[6] = Math.sin(pitch);
      pose.matrix[9] = -Math.sin(pitch);
      return pose;
    };
    const frame = {
      session,
      getViewerPose: () => ({
        transform:eye(0),
        views:[-1,1].map(i => ({
          i, transform:eye(i*0.032),
          projectionMatrix:[1,0,0,0, 0,1,0,0, 0,0,-1.001,-1, 0,0,-0.07,0],
        })),
      }),
      getPose:(i:number) => ({transform:guide.raised && i===1 ? transform(0,1.55,-0.55) : transform(i===1?-0.23:0.23,1.35,-0.48)}),
    };
    Object.assign(window,{left,right,session});
    Reflect.deleteProperty(window,"XRWebGLBinding");
    Object.defineProperty(window,"XRWebGLLayer",{value:class {
      framebufferWidth=800;
      framebufferHeight=500;
      framebuffer=null;
      getViewport(view:{i:number}) { return {x:view.i<0?0:400,y:0,width:400,height:500}; }
    }});
    Object.defineProperty(navigator,"xr",{value:{
      isSessionSupported:async()=>true, requestSession:async()=>session,
    }});
    WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  });
});

test.afterEach(async ({page}) => {
  expect(await page.pageErrors()).toEqual([]);
});

test("VR pig grab, wait, drop and heave with a helper", async ({page}) => {
  await page.goto("/?solo&quality=light&at=-10.3,669.6");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.getByRole("button",{name:"Enter VR"}).click();
  await page.waitForFunction("window.guide.labels.has('Y   Grab the pig')");
  await page.evaluate("window.left.buttons[5].pressed=true");
  await page.waitForFunction("window.guide.labels.has('Waiting for help')");
  await page.evaluate("window.left.buttons[5].pressed=false");
  await page.screenshot({path:"test-results/pig-wait.png"});
  await page.waitForFunction("window.__lansdale.pig.holders.length===1");
  await page.evaluate("window.left.buttons[5].pressed=true");
  await page.waitForFunction("window.__lansdale.pig.holders.length===0");
  await page.evaluate("window.left.buttons[5].pressed=false");
  // A second player joins in the real simulation so both hands can lift the pig.
  await page.evaluate(`(() => {
    const sim = window.__lansdale.room.sim;
    const helper = sim.addPlayer("helper", "Helper");
    helper.state.x = sim.pig.x;
    helper.state.z = sim.pig.z - 0.8;
    sim.requestUse("helper");
  })()`);
  await page.waitForFunction("window.__lansdale.pig.holders.includes('helper')");
  await page.evaluate("window.left.buttons[5].pressed=true");
  await page.waitForFunction("window.guide.labels.has('Carrying the pig')");
  await page.evaluate("window.left.buttons[5].pressed=false; window.left.buttons[0].pressed=true");
  await page.screenshot({path:"test-results/pig-carry.png"});
  await page.evaluate("window.left.buttons[0].pressed=false");
  await page.waitForFunction("window.__lansdale.pig.mode===2");
  await page.evaluate("window.session.end()");
});

test("VR enters, packs, releases a ball and exits", async ({page}) => {
  await page.goto("/?solo&quality=light&at=17.3,27.8");
  await page.waitForFunction("window.__lansdale?.modelReady");
  const enter = page.getByRole("button",{name:"Enter VR"});
  await enter.click();
  await page.waitForFunction("window.guide.labels.has(\"Look around\")");
  await page.evaluate("window.left.buttons[4].pressed=true");
  await page.waitForFunction("window.guide.labels.has(\"Move\")");
  await page.evaluate("window.left.buttons[4].pressed=false; window.guide.raised=true");
  await page.waitForFunction("window.guide.labels.has(\"LANSDALE  /  CONTROLS\")");
  await page.screenshot({path:"test-results/wrist.png"});
  await page.evaluate("window.guide.raised=false");
  await page.evaluate("window.left.buttons[1].pressed=true");
  await expect(page.getByTestId("prompt")).toContainText("release to throw");
  await page.evaluate("window.right.buttons[0].pressed=true");
  await page.waitForFunction("window.__lansdale.throwPower>0.1");
  await page.screenshot({path:"test-results/vr.png"});
  await page.evaluate("window.right.buttons[0].pressed=false");
  await page.waitForFunction("window.__lansdale.impactCount===1");
  expect(await page.evaluate("window.pulses")).toEqual(expect.arrayContaining([0.18,0.36,0.48]));
  await page.evaluate("window.__lansdale.hitAt.set(window.__lansdale.selfId,performance.now())");
  await page.waitForFunction("window.pulses.filter(v => v === 0.68).length===2");
  await page.evaluate("window.left.buttons[1].pressed=false");
  await page.waitForFunction("window.__lansdale.input.aiming===false && !window.__lansdale.vrAim");
  await page.waitForTimeout(500);
  await page.evaluate("window.right.buttons[1].pressed=true");
  await page.waitForFunction("window.__lansdale.self.snow===2");
  await page.evaluate("window.left.buttons[0].pressed=true");
  await page.waitForFunction("window.__lansdale.vrAim?.power===1");
  expect(await page.evaluate("window.__lansdale.vrAim.left")).toBe(true);
  await page.screenshot({path:"test-results/vr-left.png"});
  await page.evaluate("window.left.buttons[0].pressed=false");
  await page.waitForFunction("window.__lansdale.impactCount===2");
  const yaw = Number(await page.evaluate("window.__lansdale.input.yaw"));
  expect(await page.evaluate("window.mirror.renders")).toBe(0);
  await page.evaluate("window.right.buttons[3].pressed=true; window.right.axes[2]=0.9");
  await page.waitForFunction("window.mirror.renders >= 2");
  await page.screenshot({path:"test-results/vr-mirror.png"});
  expect(await page.evaluate("window.__lansdale.input.yaw")).toBeCloseTo(yaw);
  await page.evaluate("window.right.buttons[3].pressed=false");
  const count = Number(await page.evaluate("window.mirror.renders"));
  await page.waitForTimeout(500);
  expect(await page.evaluate("window.mirror.renders")).toBe(count);
  expect(await page.evaluate("window.__lansdale.input.yaw")).toBeCloseTo(yaw);
  await page.evaluate("window.right.axes[2]=0");
  const start = await page.evaluate(() => ({ ...window.__lansdale!.selfPos }));
  await page.evaluate("window.right.buttons[5].pressed=true; window.left.axes[3]=-1");
  await page.waitForFunction(`window.mirror.renders > ${count}`);
  await page.waitForFunction(({ x, z }) => {
    const p = window.__lansdale!.selfPos;
    return Math.hypot(p.x - x, p.z - z) > 0.4;
  }, start);
  expect(await page.evaluate("window.__lansdale.input.axes().sprint")).toBe(true);
  expect(await page.evaluate("window.__lansdale.input.yaw")).toBeCloseTo(yaw);
  await page.evaluate("window.right.buttons[5].pressed=false; window.left.axes[3]=0");
  await page.evaluate("window.right.axes[2]=1");
  await page.waitForFunction(`Math.abs(window.__lansdale.input.yaw - (${yaw} - Math.PI/6)) < 0.001`);
  const y = Number(await page.evaluate("window.__lansdale.selfPos.y"));
  await page.evaluate("window.right.buttons[4].pressed=true; window.left.axes[3]=-0.6");
  await page.waitForFunction(`window.__lansdale.selfPos.y > ${y}+0.1`);
  await page.evaluate(`{
    const game = window.__lansdale;
    const frame = game.frame.bind(game);
    game.frame = (...args) => { frame(...args); game.self.caughtUntil = 999999; };
  }`);
  await page.waitForFunction("window.pulses.filter(v => v === 0.94).length===2");
  await page.waitForTimeout(600);
  expect(await page.evaluate("window.pulses.filter(v => v === 0.94).length")).toBe(2);
  await page.evaluate("window.session.end()");
  await expect(enter).toBeVisible();
  expect(await page.evaluate("window.__lansdale.input.axes().jump")).toBe(false);
  expect(await page.evaluate("window.__lansdale.input.axes().mz")).toBe(0);

});

test("VR player can look down during the catch and return to first person", async ({page}) => {
  await page.goto("/?solo&quality=light&at=17.3,27.8&time=13:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.getByRole("button",{name:"Enter VR"}).click();
  await page.waitForFunction("window.guide.labels.has('Look around')");
  await page.evaluate(`{
    const g=window.__lansdale, sim=g.room.sim;
    const p=sim.players.get("solo");
    p.caughtUntil=sim.tick+170;
    window.headPitch=-1.22;
  }`);
  await page.waitForFunction("window.pulses.includes(0.94)");
  await page.waitForTimeout(1100);
  await page.screenshot({path:"test-results/flight.png"});
  await page.waitForFunction("!window.__lansdale.self.caughtUntil",null,{timeout:20000});
  await page.evaluate("window.headPitch=0");
  await page.waitForTimeout(900);
  expect(await page.evaluate("window.pulses.filter(v=>v===0.94).length")).toBe(2);
  await page.evaluate("window.session.end()");
});

test("VR sled seats a rider who stepped sideways after calibration", async ({page}) => {
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const lookup = gl.getUniformLocation;
    const cameras = new WeakSet<WebGLUniformLocation>();
    gl.getUniformLocation = function(program, name) {
      const loc = lookup.call(this, program, name);
      if (loc && name === "cameraPosition") cameras.add(loc);
      return loc;
    };
    const upload = gl.uniform3f;
    gl.uniform3f = function(loc, x, y, z) {
      if (loc && cameras.has(loc)) {
        const game = Reflect.get(window, "__lansdale");
        if (game?.sledding) Reflect.set(window, "seatError", Math.hypot(x-game.selfPos.x,z-game.selfPos.z));
      }
      upload.call(this, loc, x, y, z);
    };
  });
  await page.goto("/?solo&quality=light&at=sled&time=13:00");
  await page.waitForFunction("window.__lansdale?.modelReady");
  await page.getByRole("button",{name:"Enter VR"}).click();
  await page.waitForFunction("window.guide.labels.has('Y   Ride sled')");
  await page.evaluate("window.headX = -0.91");
  await page.waitForTimeout(300);
  await page.evaluate("window.left.buttons[5].pressed=true");
  await page.waitForFunction("window.seatError !== undefined", null, {timeout:8000});
  expect(await page.evaluate("window.seatError")).toBeLessThan(0.05);
});

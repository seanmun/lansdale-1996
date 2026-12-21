import {test,expect} from "@playwright/test";

// Same street, camera and clock for repeatable renderer workload comparisons.
// Count WebGL submissions across all passes, including shadow maps.
for (const quality of ["auto", "light", "quest"]) {
  test("Fairview rendering workload " + quality, async ({page}) => {
    await page.addInitScript(() => {
      const stats = {calls:0, triangles:0};
      Object.assign(window,{stats});
      const proto = WebGL2RenderingContext.prototype;
      for (const key of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"] as const) {
        const fn = proto[key];
        Object.defineProperty(proto,key,{value:function(this: WebGL2RenderingContext,...args:number[]){
          stats.calls++;
          if(args[0]===4) stats.triangles+=args[key.includes("Elements")?1:2]!*(key.endsWith("Instanced")?args[args.length-1]!:1)/3;
          return Reflect.apply(fn,this,args);
        }});
      }
    });
    if (quality === "quest") {
      await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { value: "OculusBrowser" }));
    }
    const query = quality === "quest" ? "" : "&quality=" + quality;
    await page.goto("/?solo&at=52.75,54&time=12:00" + query);
    await page.waitForFunction("window.__lansdale?.modelReady",undefined,{timeout:60000});
    await page.evaluate("Object.assign(window.__lansdale.input,{yaw:3.04,pitch:-0.27})");
    await page.waitForTimeout(2000);
    const result=await page.evaluate(async()=>{
      const stats=(window as unknown as {stats:{calls:number;triangles:number}}).stats;
      const samples=[];
      for(let i=0;i<12;i++){
        await new Promise(requestAnimationFrame);
        if(i>1) samples.push({...stats});
        stats.calls=stats.triangles=0;
      }
      return samples.sort((a,b)=>a.calls-b.calls)[5]!;
    });
    console.log(quality,result);
    expect(result.calls).toBeGreaterThan(0);
    if (quality !== "auto") expect(result.triangles).toBeLessThan(750000);
    await page.screenshot({path:'test-results/budget-'+quality+'.png'});
  });
}

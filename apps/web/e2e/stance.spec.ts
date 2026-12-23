import { expect, test } from "@playwright/test";

test("winter lineup stands, walks, runs and returns to idle",async ({page})=>{
  await page.setViewportSize({width:1800,height:480});
  await page.goto("/?studio=crew");
  await page.waitForFunction(()=>performance.getEntriesByType("resource").filter(r=>r.name.includes("meshy.glb")).length>=12);
  await page.waitForTimeout(1800);
  for (const [name,label] of [["Idle","Initial"],["Walk","Walk"],["Run","Run"],["Idle","Idle"]] as const) {
    await page.getByRole("button",{name,exact:true}).click();
    await page.waitForTimeout(800);
    await page.screenshot({path:"test-results/stance-"+label+".png"});
  }
  expect(await page.pageErrors()).toEqual([]);
});

import { expect, test } from "@playwright/test";

test("adult wardrobe and walking rigs",async ({page})=>{
  await page.setViewportSize({width:1300,height:660});
  for (const lineup of ["adults","adults2"]) {
    await page.goto("/?studio="+lineup);
    await expect(page.getByText("Neighborhood adults")).toBeVisible();
    await page.waitForTimeout(3400);
    await page.screenshot({path:"test-results/"+lineup+".png"});
    await page.getByRole("button",{name:"Walk",exact:true}).click();
    await page.waitForTimeout(1200);
    await page.screenshot({path:"test-results/"+lineup+"-walk.png"});
    expect(await page.pageErrors()).toEqual([]);
  }
});

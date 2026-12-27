import { DT, stepPlayer } from "@lansdale/shared";
import { expect, it } from "vitest";
import { lansdale } from "./lansdale";

it("connects the Chestnut privacy fence to the daycare and the corner house", () => {
  const find = (id:string) => lansdale.boxes.find(b => b.id === id)!;
  const home = find("b0179"), daycare = find("b0178");
  const fence = find("chestnut-privacy"), end = find("chestnut-return");
  expect(home.address).toBe("100 E 6th St");
  expect(daycare.hy*2).toBeLessThan(3.5);
  expect(find("b0178-porch")).toBeUndefined();
  expect(fence.x-fence.hx).toBeCloseTo(daycare.x+daycare.hx);
  expect(fence.x+fence.hx).toBeCloseTo(end.x);
  expect(end.z+end.hz).toBeCloseTo(home.z-home.hz);
});

it("walks diagonally onto the corner porch without jumping",()=>{
  const player={x:152.7,z:183.3,y:0,vy:0,grounded:true};
  for(let i=0;i<65 && player.x>149;i++)
    stepPlayer(player,{mx:0,mz:1,yaw:3*Math.PI/4,jump:false,sprint:false,seq:i},lansdale,DT);
  expect(player.y).toBeCloseTo(1.75);
  expect(player.x).toBeLessThan(149.4);
  expect(player.z).toBeGreaterThan(186.6);
});

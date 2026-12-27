import { expect, it } from "vitest";
import { DT, stepPlayer } from "@lansdale/shared";
import { lansdale } from "./lansdale";
import { SECRET_GARDEN, JASON_ENTRY } from "./fourth";

it("walks through Jason's winter shrubs and up the right-hand steps",()=>{
  const porch=lansdale.boxes.find(b=>b.address===SECRET_GARDEN && b.variant==="porch-hi-e")!;
  const player={x:-133.1,z:porch.z+JASON_ENTRY,y:0,vy:0,grounded:true};
  for(let i=0;i<80 && player.x>porch.x;i++)
    stepPlayer(player,{mx:0,mz:1,yaw:Math.PI/2,jump:false,sprint:false,seq:i},lansdale,DT);
  expect(player.y).toBeCloseTo(porch.y+porch.hy);
  expect(player.x).toBeLessThan(porch.x+porch.hx);
});

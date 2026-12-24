import { describe,expect,it } from "vitest";
import { canPackAt,TICK_RATE,traceSnowball,type WorldBox } from "@lansdale/shared";
import { lansdale } from "./lansdale";

describe("winter yards",()=>{
  it("lets snow return to a shoveled walk without filling a parking lot",()=>{
    const area={minX:0,maxX:2,minZ:0,maxZ:2};
    const world={...lansdale,boxes:[],roads:[],sidewalks:[area],paved:[{...area,minX:3,maxX:6}]};
    expect(canPackAt(world,[],1,1,0,0)).toBe(false);
    expect(canPackAt(world,[],1,1,0,180*TICK_RATE)).toBe(true);
    expect(canPackAt(world,[],4,1,0,300*TICK_RATE)).toBe(false);
  });
  it("intercepts throws at the eaves without blocking the porch entrance",()=>{
    const b:WorldBox={kind:"prop",variant:"porch-s",id:"porch",x:0,y:0.15,z:0,hx:3,hy:0.15,hz:1};
    const world={...lansdale,boxes:[b]};
    const shot=(oy:number)=>traceSnowball({id:1,owner:"a",ox:0,oy,oz:2.6,vx:0,vy:0,vz:-15,spawnTick:0},
      0,0.15,{world,players:[],car:null});
    expect(shot(2.7)?.target).toBe("porch");
    expect(shot(1.5)).toBeNull();
  });
  it("spreads all seven kinds of yard equipment across the town",()=>{
    const types=new Set(lansdale.boxes.filter(b=>b.variant?.startsWith("backyard-")).map(b=>b.variant!.split("-")[1]));
    expect(types).toEqual(new Set(["pitch","hoop","grill","pool","line","swing","wood"]));
    const fences=lansdale.boxes.filter(b=>b.kind==="fence");
    expect(fences.filter(b=>b.variant==="chainlink").length).toBeGreaterThan(fences.length/2);
  });
});

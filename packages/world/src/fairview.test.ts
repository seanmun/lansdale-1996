import { fairviewField, pileHeight } from "@lansdale/shared";
import { expect, it } from "vitest";
import { FAIRVIEW, fairviewDoor } from "./fairview";
import { lansdale } from "./lansdale";

it("keeps the Fairview steps and walks clear of hedges at each side entrance", () => {
  const houses = lansdale.boxes.filter(b => b.kind === "house" && FAIRVIEW.has(b.id));
  expect(houses).toHaveLength(16);
  const hedges = lansdale.boxes.filter(b => b.variant === "hedge");
  const planted = [];
  for (const house of houses) {
    const index = FAIRVIEW.get(house.id)!;
    const steps = lansdale.boxes.filter(b => b.id.startsWith(house.id+"-") && b.variant === "stair");
    expect(steps).toHaveLength(6);
    for (const step of steps) {
      expect(step.z).toBeCloseTo(house.z + fairviewDoor(index));
      expect(hedges.some(h => Math.abs(h.z-step.z)<h.hz+step.hz && Math.abs(h.x-step.x)<h.hx+step.hx)).toBe(false);
    }
    if (hedges.some(h => h.id.startsWith(house.id+"-"))) planted.push(house.address);
  }
  expect(planted).toContain("27 Fairview Ave");
  expect(planted).toContain("29 Fairview Ave");
  expect(planted.length).toBeLessThan(houses.length);
});

it("fits the brick house and its two low steps at street grade",()=>{
  const find = (id:string) => lansdale.boxes.find(b=>b.id===id)!;
  const house=find("b0268"), stoop=find("b0268-porch"), tread=find("b0268-tread");
  expect(house.address).toBe("268 Fairview Ave");
  expect(stoop.address).toBe(house.address);
  expect(house.x+house.hx).toBeCloseTo(stoop.x-stoop.hx);
  expect(stoop.x+stoop.hx).toBeCloseTo(tread.x-tread.hx);
  expect(stoop.y+stoop.hy-(tread.y+tread.hy)).toBeCloseTo(0.16);
  expect(tread.y-tread.hy).toBeCloseTo(house.y-house.hy);
  expect(house.y-house.hy).toBeCloseTo(0);
  expect(stoop.y-stoop.hy).toBeCloseTo(0);
  for(const x of [36.7,44.7,46]) for(const z of [43.85,49.05,54.25])
    expect(pileHeight(fairviewField,x,z)).toBeCloseTo(0);
  expect(pileHeight(fairviewField,32,49)).toBeCloseTo(0.8,1);
  expect(pileHeight(fairviewField,37,58)).toBeCloseTo(0.83,1);
  expect(pileHeight(fairviewField,37,61.5)).toBeCloseTo(1.56);
  expect(stoop.hz).toBeLessThan(house.hz);
});

it("keeps 29, 35 and 37 as separate Fifth Street garages at Fairview street grade", () => {
  expect(lansdale.boxes.some(b => b.id === "fifth-33-garage")).toBe(false);
  const garages = [29,35,37].map(n => lansdale.boxes.find(b => b.id === `fifth-${n}-garage`)!);
  expect(lansdale.boxes.some(b => b.id === "b0287" || b.id === "b0287-porch")).toBe(false);
  garages.forEach((garage,i) => {
    const {x,z,hx,hz,y,hy} = garage;
    expect(garage.variant).toBe("garage-e");
    expect(Math.abs(x+hx-47)).toBeLessThan(0.25);
    expect(y-hy).toBeCloseTo(0);
    for (const edge of [x-hx,x,x+hx]) for (const lateral of [z-hz,z,z+hz])
      expect(pileHeight(fairviewField,edge,lateral)).toBeCloseTo(0);
    const previous = garages[i-1];
    if (previous) expect(previous.z+previous.hz).toBeLessThan(z-hz);
  });
});

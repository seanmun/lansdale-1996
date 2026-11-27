import { describe, expect, it } from "vitest";
import { inRect, validateManifest } from "@lansdale/shared";
import { worlds } from "./index";

describe.each(Object.values(worlds))("world $id", (world) => {
  it("passes manifest validation", () => {
    expect(validateManifest(world)).toEqual([]);
  });

  it("keeps the car route on the road", () => {
    for (const w of world.carRoute) {
      expect(world.roads.some((r) => inRect(r, w.x, w.z))).toBe(true);
    }
  });

  it("keeps every box inside the bounds", () => {
    for (const b of world.boxes) {
      expect(inRect(world.bounds, b.x - b.hx, b.z - b.hz)).toBe(true);
      expect(inRect(world.bounds, b.x + b.hx, b.z + b.hz)).toBe(true);
    }
  });
});

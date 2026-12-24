import type { WorldBox } from "@lansdale/shared";

// The west-facing row from 15 through 23. Sam and his neighbor share one stair.
export function fourthStair(b: WorldBox) {
  return b.variant === "stair" && /^(sam|b0415|b0420|b0423)-/.test(b.id);
}

// Extend the bottom tread to the inner sidewalk edge. The snow field and
// pavement use the same cut, including the wider approach to the shared steps.
export function fourthWalk(b: WorldBox) {
  if (!fourthStair(b) || b.y+b.hy > 0.26) return;
  const half = b.id === "sam-step2" ? 1.17 : b.hz - 0.06;
  return {minX:-122.8, maxX:b.x-b.hx, minZ:b.z-half, maxZ:b.z+half};
}

import type { WorldBox } from "@lansdale/shared";

/**
 * 32 E 4th St: the two big shrubs in the front yard that met over the walk, so the way to the
 * porch ran through an arch of branches. The shrubs are solid; the arch overhead is only drawn.
 */
export const SECRET_GARDEN = "32 E 4th St";

export const JASON_ENTRY = -2.6;
const GAP = 1.8;
/** How far the shrubs stand over a kid on the walk. */
const HEIGHT = 3.1;
/** The level lawn in front of a raised porch, and how far down its bank the shrubs are rooted. */
const YARD_TOP = 1;
const ROOT = 0.5;

function prop(id: string, variant: string, minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number): WorldBox {
  return { id, kind: "prop", variant, x: (minX + maxX) / 2, y: base + height / 2, z: (minZ + maxZ) / 2, hx: (maxX - minX) / 2, hy: height / 2, hz: (maxZ - minZ) / 2 };
}

export function secretGarden(porches: WorldBox[]): { boxes: WorldBox[]; decor: WorldBox[] } {
  // The house faces the street to the east (+X), with the entrance to the right from the street.
  const porch = porches.find((p) => p.address === SECRET_GARDEN);
  if (!porch) return { boxes: [], decor: [] };
  const raised = porch.variant?.startsWith("porch-hi") ?? false;
  const ground = raised ? YARD_TOP : 0;
  const base = raised ? ground - ROOT : 0;
  const near = porch.x + porch.hx + 0.3;
  // On a banked yard the shrubs spill over the top of the bank toward the sidewalk.
  const far = near + (raised ? 3.6 : 3);
  const entry = porch.z + JASON_ENTRY;
  const from = porch.z - porch.hz + 0.1;
  const to = porch.z + porch.hz - 0.1;
  return {
    boxes: [
      prop("garden-shrub1", "bigbush", near, far, from, entry - GAP / 2, base, ground + HEIGHT - base),
      prop("garden-shrub2", "bigbush", near, far, entry + GAP / 2, to, base, ground + HEIGHT - base),
    ],
    decor: [prop("garden-arch", "bush-arch", near + 0.3, far - 0.3, entry - GAP / 2 - 0.5, entry + GAP / 2 + 0.5, ground + 2, 1.3)],
  };
}

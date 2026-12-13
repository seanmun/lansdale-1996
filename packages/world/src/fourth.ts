import type { WorldBox } from "@lansdale/shared";

/**
 * 32 E 4th St: the two big shrubs in the front yard that met over the walk, so the way to the
 * porch ran through an arch of branches. The shrubs are solid; the arch overhead is only drawn.
 */
export const SECRET_GARDEN = "32 E 4th St";

const GAP = 1.8;
const HEIGHT = 3.3;

function prop(id: string, variant: string, minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number): WorldBox {
  return { id, kind: "prop", variant, x: (minX + maxX) / 2, y: base + height / 2, z: (minZ + maxZ) / 2, hx: (maxX - minX) / 2, hy: height / 2, hz: (maxZ - minZ) / 2 };
}

export function secretGarden(porches: WorldBox[]): { boxes: WorldBox[]; decor: WorldBox[] } {
  // The house faces the street to the east (+X), with its walk down the middle of the yard.
  const porch = porches.find((p) => p.address === SECRET_GARDEN);
  if (!porch) return { boxes: [], decor: [] };
  const near = porch.x + porch.hx + 0.5;
  const far = near + 3;
  const from = porch.z - porch.hz + 0.1;
  const to = porch.z + porch.hz - 0.1;
  return {
    boxes: [
      prop("garden-shrub1", "bigbush", near, far, from, porch.z - GAP / 2, 0, HEIGHT),
      prop("garden-shrub2", "bigbush", near, far, porch.z + GAP / 2, to, 0, HEIGHT),
    ],
    decor: [prop("garden-arch", "bush-arch", near + 0.3, far - 0.3, porch.z - GAP / 2 - 0.5, porch.z + GAP / 2 + 0.5, 2, 1.3)],
  };
}

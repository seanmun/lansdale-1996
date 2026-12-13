import type { WorldBox } from "@lansdale/shared";

/**
 * The brick row on Fairview Ave, numbers 21 to 51, dressed from photographs taken in the 1990s:
 * hedges and small trees in the banked yards, cars at the kerb and the ONE WAY sign at the alley.
 * The renderer looks houses up in `FAIRVIEW` to draw the row's own porches, doors and roofline.
 */

/** Where the row stands. Its homes face the street to the west (-X). */
const ROW = { minX: 64, maxX: 78, minZ: 39, maxZ: 121 };
const FIRST_NUMBER = 21;
/** The top of a banked front yard, as the generator builds it. */
const YARD_TOP = 1;

/** House id and porch id to the home's place in the row: 0 is number 21. */
export const FAIRVIEW = new Map<string, number>();

const HEDGED = [4, 5, 9, 13]; // 29 and 31 from the photographs; the others are guesses
const YARD_TREES = [3, 11];
const STONE_STEPS = [6];
const STONE = "#b3a488";

export interface FairviewRow {
  /** Solid additions: hedges, yard trees, parked cars. */
  boxes: WorldBox[];
  /** Drawn only: the ONE WAY sign. */
  decor: WorldBox[];
  /** Corrections to the generated boxes of the row. */
  dress(box: WorldBox): WorldBox;
}

function solid(id: string, kind: WorldBox["kind"], minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number, extra: Partial<WorldBox>): WorldBox {
  return { id, kind, x: (minX + maxX) / 2, y: base + height / 2, z: (minZ + maxZ) / 2, hx: (maxX - minX) / 2, hy: height / 2, hz: (maxZ - minZ) / 2, ...extra };
}

export function fairviewRow(buildings: WorldBox[], porches: WorldBox[]): FairviewRow {
  const homes = buildings
    .filter((b) => b.kind === "house" && (b.variant ?? "").startsWith("row") && b.x > ROW.minX && b.x < ROW.maxX && b.z > ROW.minZ && b.z < ROW.maxZ)
    .sort((a, b) => a.z - b.z);
  FAIRVIEW.clear();
  const address = new Map<string, string>();
  const stone = new Set<string>();
  const boxes: WorldBox[] = [];
  homes.forEach((home, i) => {
    FAIRVIEW.set(home.id, i);
    FAIRVIEW.set(`${home.id}-porch`, i);
    // One home in the row has no address in the map data.
    if (!home.address) {
      address.set(home.id, `${FIRST_NUMBER + i * 2} Fairview Ave`);
      address.set(`${home.id}-porch`, `${FIRST_NUMBER + i * 2} Fairview Ave`);
    }
    if (STONE_STEPS.includes(i)) stone.add(home.id);
    const porch = porches.find((p) => p.id === `${home.id}-porch`);
    if (!porch) return;
    const front = porch.x - porch.hx;
    if (HEDGED.includes(i)) {
      // A clipped hedge along the front of the porch, either side of the walk.
      const reach = porch.hz - 0.1;
      boxes.push(solid(`${home.id}-hedge1`, "prop", front - 0.85, front - 0.2, porch.z - reach, porch.z - 1.5, YARD_TOP, 0.85, { variant: "hedge" }));
      boxes.push(solid(`${home.id}-hedge2`, "prop", front - 0.85, front - 0.2, porch.z + 1.5, porch.z + reach, YARD_TOP, 0.85, { variant: "hedge" }));
    }
    if (YARD_TREES.includes(i)) {
      const z = porch.z - porch.hz + 1;
      boxes.push(solid(`${home.id}-yardtree`, "tree", front - 1.9, front - 1.5, z - 0.2, z + 0.2, 0, 3.6, { variant: "bare" }));
    }
  });

  const first = homes[0];
  const decor: WorldBox[] = [];
  if (first) {
    // Cars against the kerb, half up on the snow bank, pointing the one way the street runs.
    const kerb = { minX: 55.1, maxX: 56.8 };
    const park = (id: string, variant: string, home: WorldBox | undefined, length: number, height: number, color: string) => {
      if (home) boxes.push(solid(id, "prop", kerb.minX, kerb.maxX, home.z + home.hz - length / 2, home.z + home.hz + length / 2, 0, height, { variant, color }));
    };
    park("fairview-minivan", "parked-minivan-n", homes[1], 4.7, 1.7, "#1f2440");
    park("fairview-wagon", "parked-wagon-n", homes[6], 4.6, 1.4, "#2e4a44");
    const z = first.z - first.hz - 0.4;
    decor.push(solid("fairview-one-way", "prop", 58.55, 58.65, z - 0.05, z + 0.05, 0, 2.7, { variant: "one-way" }));
  }

  return {
    boxes,
    decor,
    dress(box) {
      const owner = box.id.replace(/-(porch|step\d|stair\d|walk)$/, "");
      const named = address.get(box.id);
      if (named) return { ...box, address: named };
      if (box.variant === "stair" && owner !== box.id && stone.has(owner)) return { ...box, color: STONE };
      return box;
    },
  };
}

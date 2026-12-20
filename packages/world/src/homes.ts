import { inRect, type SpawnPoint, type WorldManifest } from "@lansdale/shared";

/**
 * Where each kid lived, and so where they start: on the sidewalk outside their own front door,
 * looking at the street. `front` is the side of the house the street is on, in the game's axes.
 */
export const HOME_OF: Record<string, { address: string; front: "n" | "s" | "e" | "w" }> = {
  sean: { address: "27 Fairview Ave", front: "w" },
  patrick: { address: "27 Fairview Ave", front: "w" },
  anthony: { address: "124 E 4th St", front: "e" },
  kevin: { address: "124 E 4th St", front: "e" },
  tommy: { address: "124 E 4th St", front: "e" },
  jason: { address: "32 E 4th St", front: "e" },
  sam: { address: "17 E 4th St", front: "w" },
  lisa: { address: "108 E 3rd St", front: "e" },
  gerry: { address: "118 E 3rd St", front: "e" },
  hanna: { address: "208 E 3rd St", front: "e" },
  tom: { address: "301 E 6th St", front: "w" },
  matt: { address: "301 E 6th St", front: "w" },
};

const OUT = { n: { x: 0, z: -1, yaw: 0 }, s: { x: 0, z: 1, yaw: Math.PI }, e: { x: 1, z: 0, yaw: -Math.PI / 2 }, w: { x: -1, z: 0, yaw: Math.PI / 2 } } as const;
/** How far from the front wall to look for the sidewalk, and how many places to find along it. */
const REACH = 22;
const PLACES = 6;

/** The places on the sidewalk outside each kid's house, nearest the front door first. Kids whose house is not in this world have none. */
export function homes(world: WorldManifest): Record<string, SpawnPoint[]> {
  const out: Record<string, SpawnPoint[]> = {};
  const clear = (x: number, z: number) => !world.boxes.some((b) => b.y - b.hy < 1.7 && Math.abs(b.x - x) < b.hx + 0.6 && Math.abs(b.z - z) < b.hz + 0.6);
  for (const [kid, { address, front }] of Object.entries(HOME_OF)) {
    const house = world.boxes.find((b) => b.address === address && (b.kind === "house" || b.kind === "building"));
    if (!house) continue;
    const dir = OUT[front];
    // From the middle of the front wall, straight out to the first sidewalk.
    const wall = { x: house.x + dir.x * house.hx, z: house.z + dir.z * house.hz };
    let walk: { x: number; z: number } | null = null;
    for (let d = 0.5; d <= REACH && !walk; d += 0.25) {
      const p = { x: wall.x + dir.x * d, z: wall.z + dir.z * d };
      if (world.sidewalks.some((r) => inRect(r, p.x, p.z))) walk = { x: p.x + dir.x * 0.9, z: p.z + dir.z * 0.9 };
    }
    if (!walk) continue;
    // Along the sidewalk, either side of that point, skipping anything standing on it.
    const spots: SpawnPoint[] = [];
    for (let i = 0; spots.length < PLACES && i < 40; i++) {
      const along = Math.ceil(i / 2) * 1.3 * (i % 2 ? 1 : -1);
      const p = { x: walk.x + dir.z * along, z: walk.z + dir.x * along };
      if (world.sidewalks.some((r) => inRect(r, p.x, p.z)) && clear(p.x, p.z)) spots.push({ x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, yaw: dir.yaw });
    }
    if (spots.length) out[kid] = spots;
  }
  return out;
}

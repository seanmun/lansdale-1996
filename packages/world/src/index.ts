import type { WorldManifest } from "@lansdale/shared";
import { lansdale } from "./lansdale";
import { pncBlock } from "./pncBlock";
import { testStreet } from "./testStreet";

export { lansdale, pncBlock, testStreet };
export { TOM_HOUSE, houseFrame } from "./tomsHouse";
export { DELI } from "./deli";
export { SONS } from "./sonsOfItaly";
export { TWIN, twinFrame, twinSteps } from "./twin";
export { POOL } from "./pool";
export { POOL_HOUSE } from "./poolHouse";
export { POOL_GARAGE, SNACK_STAND } from "./poolGrounds";
export { HOME_OF } from "./homes";
export { FAIRVIEW, fairviewDoor } from "./fairview";
export { christmasTrim } from "./christmas";
export type { Strand, Trim } from "./christmas";
export type { Facing, HouseFrame } from "./tomsHouse";

/** Versioned world manifests by id. Server and client must load the same one. */
export const worlds: Record<string, WorldManifest> = {
  [lansdale.id]: lansdale,
  [pncBlock.id]: pncBlock,
  [testStreet.id]: testStreet,
};

export const DEFAULT_WORLD_ID = lansdale.id;

export function hasWorld(id: unknown): id is string {
  return typeof id === "string" && Object.hasOwn(worlds, id);
}

export function getWorld(id: string): WorldManifest {
  const w = worlds[id];
  if (!w) throw new Error(`unknown world "${id}"`);
  return w;
}
export { stStans } from "./stStans";
export { fourthWalk, fourthStair } from "./fourthWinter";

export { cornerSteps, cornerPoint } from "./lansdale";
export { JASON_ENTRY } from "./fourth";

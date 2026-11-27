import type { WorldManifest } from "@lansdale/shared";
import { pncBlock } from "./pncBlock";
import { testStreet } from "./testStreet";

export { pncBlock, testStreet };

/** Versioned world manifests by id. Server and client must load the same one. */
export const worlds: Record<string, WorldManifest> = {
  [pncBlock.id]: pncBlock,
  [testStreet.id]: testStreet,
};

export const DEFAULT_WORLD_ID = pncBlock.id;

export function hasWorld(id: unknown): id is string {
  return typeof id === "string" && Object.hasOwn(worlds, id);
}

export function getWorld(id: string): WorldManifest {
  const w = worlds[id];
  if (!w) throw new Error(`unknown world "${id}"`);
  return w;
}

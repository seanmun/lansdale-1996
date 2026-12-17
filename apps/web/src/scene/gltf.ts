import { useLoader } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { sanitizeCharacter } from "@lansdale/shared";
import { useLoading } from "../game/loading";

/**
 * The rigged characters (Mixamo skeleton, exported from Meshy). Each player picks one in the lobby.
 * A character file is the model alone: they all share one skeleton, so they all play the one set
 * of clips in animations.glb (see tools/characters/build-animations.mjs).
 */
export const characterUrl = (id: string) => `/models/${sanitizeCharacter(id)}.glb`;
export const ANIMATIONS_URL = "/models/animations.glb";

/** Loads a model, suspending until it is here, and reports how far along it is. */
export function useModel(url: string) {
  return useLoader(
    GLTFLoader,
    url,
    (loader) => void loader.setMeshoptDecoder(MeshoptDecoder), // characters are packed by tools/characters/shrink.mjs
    (e) => useLoading.getState().progress(url, e.lengthComputable ? e.loaded / e.total : 0),
  );
}

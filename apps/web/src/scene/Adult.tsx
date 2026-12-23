import type { RefObject } from "react";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";
import { adultFor, type AdultLook } from "./adults";

export function Adult({id,state,look}: {look?: AdultLook; id:string | number; state:RefObject<AvatarState>}) {
  const adult = look ?? adultFor(id);
  return <CharacterModel character="" url={`/models/${adult.rig}.glb`} state={state} faded={false} height={adult.height} adult={adult}/>;
}

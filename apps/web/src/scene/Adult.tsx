import type { RefObject } from "react";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";
import { adultFor } from "./adults";

export function Adult({id,state}: {id:string | number; state:RefObject<AvatarState>}) {
  const adult = adultFor(id);
  return <CharacterModel character="" url={`/models/${adult.rig}.glb`} state={state} faded={false} height={adult.height} adult={adult}/>;
}

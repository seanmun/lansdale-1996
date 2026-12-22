import { Suspense, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Anim, SnowState } from "@lansdale/shared";
import type { Group } from "three";
import type { Game } from "../game/Game";
import type { AvatarState } from "./Avatar";
import { CharacterModel } from "./CharacterModel";
import { soloVisitors, type visitors } from "../game/visitors";
import { SoloRoom } from "../net/solo";

function Visitor({ game, guest }: { game: Game; guest: typeof visitors[number] }) {
  const body = useRef<Group>(null!);
  const state = useRef<AvatarState>({ anim: Anim.Idle, snow: SnowState.None, sinceThrow: 100, sinceHit: 100, aiming: false });
  useFrame(() => {
    const dx = game.selfPos.x - guest.x, dz = game.selfPos.z - guest.z;
    const distance = Math.hypot(dx, dz);
    body.current.visible = distance < 55;
    if (!body.current.visible) return;
    const age = (performance.now() - (game.hitAt.get(guest.id) ?? -1e6)) / 1000;
    state.current.sinceHit = age;
    // A short double take, even for guest models with no dedicated hit clip.
    const recoil = Math.sin(Math.min(1, age / 0.55) * Math.PI);
    body.current.rotation.set(0.24 * recoil, distance < 9 ? Math.atan2(-dx,-dz) : guest.yaw, 0.12 * recoil, "YXZ");
  });
  return <group ref={body} position={[guest.x,guest.y,guest.z]}>
    <CharacterModel character={guest.character} url={guest.url} height={1.7} faded={false} state={state} />
  </group>;
}

export function Visitors({ game }: { game: Game }) {
  if (!(game.room instanceof SoloRoom)) return null;
  return <Suspense fallback={null}>
    {soloVisitors(game.world.id).map(guest => <Visitor key={guest.id} guest={guest} game={game} />)}
  </Suspense>;
}

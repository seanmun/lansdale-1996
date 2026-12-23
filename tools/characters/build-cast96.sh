#!/bin/sh
# Run from the repository root with glTF Transform CLI 4.5.1 on PATH.
set -eu
work=$(mktemp -d)
if [ "$#" -eq 0 ]; then
  set -- giants anthony kevin tommy jason lisa tom matt gerry sam hanna
fi
for name do
  src="assets/characters/$name-meshy-rigged.glb"
  out="apps/web/public/models/$name-meshy.glb"
  node tools/characters/adopt.mjs "$src" "$work/$name.glb"
  if [ "$name" = giants ]; then
    node tools/characters/sean-smile.mjs "$work/$name.glb" "$work/$name.glb" giants
  elif [ "$name" = stine ]; then
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/stine-kit.cjs "$work/$name.glb"
  elif [ "$name" = miller ]; then
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/miller-jersey.cjs "$work/$name.glb"
  elif [ "$name" = anthony ]; then
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/anthony-number.cjs "$work/$name.glb"
  elif [ "$name" = gerry ] || [ "$name" = sam ]; then
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/jersey-backs.cjs "$work/$name.glb" "$name"
  elif [ "$name" = lisa ]; then
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/lisa-jacket.cjs "$work/$name.glb"
    NODE_PATH="$(dirname "$(command -v gltf-transform)")/.." node tools/characters/lisa-finish.cjs "$work/$name.glb"
  fi
  gltf-transform optimize "$work/$name.glb" "$work/$name-web.glb" \
    --compress meshopt --texture-compress webp --texture-size 2048 \
    --simplify false --join false --flatten false --instance false --palette false
  node tools/characters/check-meshy.mjs "$work/$name-web.glb"
  cp "$work/$name-web.glb" "$out"
done

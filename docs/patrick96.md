# Patrick at 10

With Vite on port 5173, open [both brothers](http://localhost:5173/?studio&sean=meshy&patrick=meshy),
[Patrick before and after](http://localhost:5173/?studio&patrick=meshy), or
[Patrick in solo play](http://localhost:5173/?solo&character=patrick&patrick=meshy).
The model switch only affects rendering. Patrick keeps his existing 0.92 gameplay size factor.

The Meshy input was the generated illustration in `assets/reference/patrick-unc.png`.
The textured triangle mesh targeted 30,000 faces with PBR and a 1.40 m rig.
The shared game clips animate the body. The expression stays fixed.
Rebuild from the saved rig without another API request from the repository root.

```sh
node tools/characters/adopt.mjs assets/characters/patrick-meshy-rigged.glb /tmp/patrick-adopt.glb
deps=$(mktemp -d)
npm install --prefix "$deps" @gltf-transform/core@4.5.1 sharp@0.35.6
NODE_PATH="$deps/node_modules" node tools/characters/patrick-nape.cjs /tmp/patrick-adopt.glb /tmp/patrick-nape.glb
npx @gltf-transform/cli@4.5.1 optimize /tmp/patrick-nape.glb apps/web/public/models/patrick-meshy.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false --join false --flatten false --instance false --palette false
node tools/characters/check-meshy.mjs apps/web/public/models/patrick-meshy.glb
```

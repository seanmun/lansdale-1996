# Sean at 12

The FILA prototype is opt-in. With `pnpm dev` running, open
[the studio](http://localhost:5173/?studio&sean=96),
[the face comparison](http://localhost:5173/?studio=face&sean=96), or
[solo play](http://localhost:5173/?solo&sean=96).
The studio Expression menu holds Smile, Focus or Blink for inspection. Auto returns control to the game.
Use `sean=96-lite` for the lower detail hair. The option changes what this
browser draws for Sean, including other players using Sean. It leaves the
multiplayer protocol and collision dimensions alone.

## Rebuilding both versions

Run `node apps/web/tools/bake-sean.mjs` at the repository root while the local
Vite server is on port 5173. The script uses Playwright Chromium to load
`apps/web/tools/sean96.js`, bake geometry and a color atlas, export both
GLBs, and check that the rig, texture and hair load again. It overwrites
`apps/web/public/models/sean96.glb` and `sean96-lite.glb`. Both depend on the
existing topology of `sean.glb` and the glove and jacket fit in
`src/scene/winterGear.ts`. No family photographs are build inputs.

| Variant | Body and eyelids | Hair triangles | Total |
| --- | ---: | ---: | ---: |
| Full | 15,895 | 10,480 | 26,375 |
| Lite | 15,895 | 1,648 | 17,543 |

## Platform checks

Both versions use a skinned body, a rigid hair mesh attached to the head,
a strand texture over vertex colors, and an embedded 2048 × 1536 PNG atlas.
The body has Smile and Focus morph targets. The separate Eyelids mesh has Blink.
Run `blender --background --factory-startup --python-exit-code 1 --python tools/characters/check-sean.py`
from the repo root to verify the imported skeleton and morph displacements for both GLBs. The web client supplies motion from animations.glb and procedural
upper-body posing. These GLBs contain no animation clips.

Before choosing a headset variant, measure frame times in stereo with a full
room and inspect the hair silhouette at conversational distance. Before a
Roblox release, validate rig mapping, bone scale, rigid hair attachment,
vertex color support and animation retargeting in Studio. Compare idle,
running and throwing from the same angles. Neither platform is integrated
or benchmarked yet.

## Portrait study

Open [the face comparison](http://localhost:5173/?studio=face&sean=study)
to rotate the previous FILA model on the left and the portrait on the right.
Use [solo play](http://localhost:5173/?solo&sean=study&at=17.3,27.8&time=15:30)
to see the study at gameplay distance. The default character stays unchanged.

After building sean96.glb, run Vite on port 5173 and run
`node apps/web/tools/bake-portrait.mjs` from the repository root.
The script builds sean-study.glb from the FILA body and rig, a new
head mesh and generated illustrations in apps/web/tools. The projection
includes the hair and eyes. The head has a Smile morph, fixed gaze and
no blinking. Check the neck join and profile in motion before production use.

## Meshy comparison

Open [the studio](http://localhost:5173/?studio&sean=fila) for the portrait
study on the left and the full Meshy character on the right. Use
[solo play](http://localhost:5173/?solo&sean=fila) to try the new rig.
The face has a fixed expression. The game supplies body animation.

The generated A-pose illustration is in assets/reference/sean-fila.png.
The rigged source is retained outside the public folder. Rebuild locally
with glTF Transform 4.5.1 from the repository root.

```sh
node tools/characters/adopt.mjs assets/characters/sean-meshy-rigged.glb /tmp/sean-adopt.glb
node tools/characters/sean-smile.mjs /tmp/sean-adopt.glb /tmp/sean-smile.glb
npx @gltf-transform/cli@4.5.1 optimize /tmp/sean-smile.glb apps/web/public/models/sean-meshy.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false --join false --flatten false --instance false --palette false
```

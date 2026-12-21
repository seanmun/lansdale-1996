# Winter lineup

Open [the studio](http://localhost:5173/?studio=crew) and select a name for
the original and new versions. [The lobby](http://localhost:5173/) and
gameplay now use all twelve updated models by default. Existing links
with `?cast=96` still work.

Use [the classic lobby](http://localhost:5173/?cast=classic) or
[the original lineup](http://localhost:5173/?studio=crew&cast=classic)
to revisit the originals. The switch affects only your browser.
The original model URLs remain available for comparisons. A separate
backup of all twelve original GLBs and their original animation library
is in `assets/archive/original-cast.zip`.
Sean's Meshy version wears Giants gear. Use `?sean=fila` for his earlier jacket.

Anthony, 12, wears Cannoneers 15. Kevin, 10, keeps his green 92 jersey.
Tommy is an interpretation of their younger brother at about six or seven.
The brothers use the existing relative sizes and shared collision dimensions.

[Jason](http://localhost:5173/?studio=jason) and
[Lisa](http://localhost:5173/?studio=lisa) are both 13. Jason wears a gray
beanie, navy puffer, jeans and white sneakers. Lisa wears a white pom hat,
a white Penn State Starter pullover with navy panels and silver stripes,
baby blue snow pants and white shoes.

[Tom Lavelle](http://localhost:5173/?studio=tom) wears an Eagles Starter
jacket and a backward red fitted cap over a buzz cut.
[Matt Lavelle](http://localhost:5173/?studio=matt) wears a Flyers jacket
and matching knit hat. Use `?solo&cast=96&character=tom` or
`?solo&cast=96&character=matt` for solo play.

[Gerry](http://localhost:5173/?studio=gerry) wears red number 80 and
[Sam](http://localhost:5173/?studio=sam) wears white number 19.
[Hanna](http://localhost:5173/?studio=hanna) wears a Bulls pullover and
stands about as tall as Jason. Both use the same visual height scale.

## Character references

Use `node tools/characters/reference-prompt.mjs "Name, age, likeness and outfit"`
to generate the illustration prompt for every new character. Check for a
closed mouth and zero visible teeth before sending the illustration to
Meshy. Check the rig again in the studio's Face view. Lisa's original
illustration predates this rule. Her local build corrects the mouth after rigging.

The eleven generated references in assets/reference have filenames ending in
96.png. The rigged sources in assets/characters can be rebuilt without API
access. Run the following from the repository root. Append `tom matt`
to the first command to rebuild just the Lavelle brothers.

```sh
npx --package=@gltf-transform/cli@4.5.1 -- sh tools/characters/build-cast96.sh
node tools/characters/check-meshy.mjs apps/web/public/models/*-meshy.glb
```

See [Patrick](patrick96.md) and [Sean](sean96.md) for the UNC and FILA builds.

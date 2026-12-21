// Bake the supplied embroidery onto the rear UV island before compression.
const { NodeIO } = require("@gltf-transform/core");
const sharp = require("sharp");
const assert = require("node:assert/strict");

async function jacket(path) {
  const io = new NodeIO();
  const doc = await io.read(path);
  const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const base = mesh.getMaterial().getBaseColorTexture();
  assert.deepEqual(base.getSize(), [2048, 2048]);
  const cloth = await sharp(base.getImage()).removeAlpha().raw().toBuffer();
  const photo = await sharp("assets/reference/penn-state-back.jpeg").removeAlpha().raw().toBuffer();
  // Atlas +X points toward the collar, +Y toward the wearer's right.
  for (let x = 70; x < 385; x++) {
    for (let y = 70; y < 374; y++) {
      const v = y - 222;
      if (Math.abs(v) > 107 + Math.abs(x - 290) * 0.39) continue;
      const offset = ((y + 1190) * 2048 + x + 70) * 3;
      const shade = Math.min(250, 215 + cloth[offset + 1] * 0.85);
      const u = Math.round(395 + v * 2.15);
      const w = Math.round(422 - (x - 239) * 2.15 - v * 0.23);
      // Threshold fabric luminance to discard discoloration and retain the navy stitching.
      const ink = w >= 260 && w <= 575 && u >= 145 && u <= 650
        ? Math.max(0, Math.min(1, (145 - photo[(750 * w + u) * 3 + 1]) / 80)) : 0;
      for (const [channel, navy] of [12, 24, 57].entries())
        cloth[offset + channel] = Math.round(shade * (1 - ink) + navy * ink);
    }
  }
  const image = await sharp(cloth, {raw:{width:2048,height:2048,channels:3}}).png().toBuffer();
  base.setImage(image).setMimeType("image/png");
  await io.write(path, doc);
}
jacket(process.argv[2]);

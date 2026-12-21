// Rear panels on both adopted rigs are rotated clockwise in the UV atlas.
const { NodeIO } = require("@gltf-transform/core");
const sharp = require("sharp");
const assert = require("node:assert/strict");

async function bake(path, name) {
  const io = new NodeIO();
  const doc = await io.read(path);
  const base = doc.getRoot().listMeshes()[0].listPrimitives()[0].getMaterial().getBaseColorTexture();
  assert.deepEqual(base.getSize(), [2048, 2048]);
  assert(["gerry", "sam"].includes(name));
  const gerry = name === "gerry";
  const pixels = await sharp(base.getImage()).removeAlpha().raw().toBuffer();
  if (gerry) {
    // Patch the spurious 7 with fabric from the adjacent unprinted stripe.
    for (let y = 1540; y < 1665; y++) {
      for (let x = 215; x < 410; x++) {
        const p = (2048*y+x)*3;
        if (pixels[p] > 75 && pixels[p+1] < 45) continue;
        pixels.copy(pixels, p, p-2048*3*130, p-2048*3*130+3);
      }
    }
  }
  const digits = gerry
    ? 'M26 8H98L116 26V95L104 108L116 121V196L98 214H26L8 196V121L20 108L8 95V26Z M43 42V92H81V42Z M43 125V180H81V125Z M155 8H227L245 26V196L227 214H155L137 196V26Z M172 42V180H210V42Z'
    : 'M18 33L50 8H88V180H115V214H15V180H49V53L18 71Z M155 8H227L245 26V196L227 214H155L137 196V165H172V180H210V129H155L137 111V26Z M172 42V94H210V42Z';
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="253" height="222">
    <path d="${digits}" fill-rule="evenodd" fill="${gerry ? "#f6f4f0" : "#b81f20"}"
      stroke="${gerry ? "#20191a" : "#efac22"}" stroke-width="${gerry ? 4 : 7}"/>
  </svg>`);
  const input = await sharp(svg).rotate(90).png().toBuffer();
  const image = await sharp(pixels,{raw:{width:2048,height:2048,channels:3}})
    .composite([{input,left:gerry ? 187 : 176,top:gerry ? 1482 : 1268}]).png().toBuffer();
  base.setImage(image).setMimeType("image/png");
  await io.write(path,doc);
}
bake(process.argv[2], process.argv[3]);

// Print the varsity digits directly on the rear jersey UV island of Anthony's
// original Meshy rig. The print follows the skinned fabric without a draw call.
const { NodeIO } = require("@gltf-transform/core");
const sharp = require("sharp");
const assert = require("node:assert/strict");

async function printNumber(path) {
  const io = new NodeIO();
  const doc = await io.read(path);
  const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const base = mesh.getMaterial().getBaseColorTexture();
  assert.deepEqual(base.getSize(), [2048, 2048]);
  // This panel slopes slightly in the atlas. Align the baseline to the hem.
  const digits = Buffer.from(`<svg width="270" height="280" xmlns="http://www.w3.org/2000/svg">
    <g fill="#f5f4f0" transform="translate(10 4) rotate(2.6) skewX(0.5)">
      <path d="M6 28 L34 0 H82 V208 H110 V254 H0 V208 H30 V51 H6 Z"/>
      <path d="M127 0 H251 V47 H177 V99 H229 L254 124 V230 L230 254 H150 L126 230 V182 H176 V207 H204 V146 H151 L127 122 Z"/>
    </g>
  </svg>`);
  const image = await sharp(base.getImage()).composite([{input:digits,left:1099,top:1309}]).png().toBuffer();
  base.setImage(image).setMimeType("image/png");
  await io.write(path, doc);
}
printNumber(process.argv[2]);

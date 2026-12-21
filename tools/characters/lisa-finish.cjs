// Finish Lisa's face and hair on the adopted rig before mesh compression.
const { NodeIO } = require("@gltf-transform/core");
const sharp = require("sharp");
const assert = require("node:assert/strict");

async function finishLisa(path) {
  const io = new NodeIO();
  const doc = await io.read(path);
  const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const pos = mesh.getAttribute("POSITION");
  assert.equal(pos.getCount(), 22106);
  // Smooth the hollow inside the open mouth into the lip surface.
  for (let i = 0; i < pos.getCount(); i++) {
    const [x,y,z] = pos.getElement(i, []);
    if (z < .09 || y < 1.293 || y > 1.303 || x < -.01 || x > .023) continue;
    pos.setElement(i, [x,y, Math.max(z, .109 - 26 * (x - .008) ** 2)]);
  }
  const base = mesh.getMaterial().getBaseColorTexture();
  assert.deepEqual(base.getSize(), [2048,2048]);
  const pixels = await sharp(base.getImage()).removeAlpha().raw().toBuffer();
  // Map the upper and lower lips to their shared edge in the face UV island.
  const original = Buffer.from(pixels);
  const contour = [[1482,72,73],[1494,73,79],[1504,74,84],[1516,75,89],
    [1527,76,90],[1538,79,88],[1544,78,86],[1550,77,79]];
  for (let u = 1483; u <= 1550; u++) {
    const i = contour.findIndex(([x]) => x >= u);
    const [x,a,b] = contour[i-1], [end,c,d] = contour[i];
    const t = (u-x)/(end-x);
    const top = a+(c-a)*t, bottom = b+(d-b)*t;
    const mid = (top+bottom)/2;
    for (let v = Math.floor(top-5); v <= bottom+6; v++) {
      const delta = v-mid;
      const offset = (2048*v+u)*3;
      const sample = delta < 0 ? top-2+delta*.65 : bottom+2+delta*.65;
      const blend = Math.min(1,(v-top+5)/4,(bottom+6-v)/5,(u-1482)/8);
      const crease = Math.exp(-delta*delta/1.9);
      for(let k=0;k<3;k++){
        const lip = original[(2048*Math.round(sample)+u)*3+k];
        const color = lip*(1-crease)+[108,40,32][k]*crease;
        pixels[offset+k] = Math.round(original[offset+k]*(1-blend)+color*blend);
      }
    }
  }
  // Warm the chestnut strands toward strawberry. Fade out at the brighter
  // skin tones and exclude the red lip, neutral fabric and blue clothing.
  const ramp = value => Math.max(0, Math.min(1, value));
  for (let i = 0; i < pixels.length; i += 3) {
    const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
    const weight = ramp((r-g-10)/18) * ramp((g-b-9)/14) * ramp((215-r)/40);
    pixels[i] = Math.round(r * (1 + 0.16 * weight));
    pixels[i+1] = Math.round(g * (1 + 0.045 * weight));
    pixels[i+2] = Math.round(b + 12 * weight);
  }
  base.setImage(await sharp(pixels,{raw:{width:2048,height:2048,channels:3}}).png().toBuffer());
  await io.write(path,doc);
}
finishLisa(process.argv[2]);

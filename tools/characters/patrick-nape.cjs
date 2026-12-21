// Bake the neckline onto Patrick's adopted rig before texture compression.
// Run with the same sharp and glTF Transform install as the optimizer.
const { NodeIO } = require("@gltf-transform/core");
const sharp = require("sharp");
const assert = require("node:assert/strict");
const clamp = t => Math.max(0, Math.min(1, t));

async function bake(source, destination) {
  const io = new NodeIO();
  const doc = await io.read(source);
  const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const base = mesh.getMaterial().getBaseColorTexture();
  const { data, info } = await sharp(base.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pos = mesh.getAttribute("POSITION");
  const uv = mesh.getAttribute("TEXCOORD_0");
  const indices = mesh.getIndices().getArray();
  assert.equal(pos.getCount(), 20733, "Expected the adopted Patrick rig");

  // The neck crosses several UV islands. Evaluate the taper in bind space
  // and extend across a pixel of UV padding so filtering hides the seams.
  const coverage = new Float32Array(width * height);
  function vertex(i) {
    const [u, v] = uv.getElement(i, []);
    return [u * width, v * height, ...pos.getElement(i, [])];
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertex(indices[i]);
    if (a[3] < 1.10 || a[3] > 1.24 || a[4] > 0) continue;
    const b = vertex(indices[i + 1]), c = vertex(indices[i + 2]);
    const dx = b[0]-a[0], dy = b[1]-a[1], ex = c[0]-a[0], ey = c[1]-a[1];
    const det = dx*ey - dy*ex;
    if (Math.abs(det) < 1e-6) continue;
    const bounds = (k, size) => [
      Math.max(0, Math.floor(Math.min(a[k],b[k],c[k]))-1),
      Math.min(size, Math.ceil(Math.max(a[k],b[k],c[k]))+1)
    ];
    const [left,right] = bounds(0,width), [top,bottom] = bounds(1,height);
    for (let row=top; row<bottom; row++) for (let col=left; col<right; col++) {
      const du = col+0.5-a[0], dv = row+0.5-a[1];
      const u = (du*ey-dv*ex)/det, v = (dv*dx-du*dy)/det;
      if (Math.min(u,v,1-u-v) < -0.08) continue;
      const interp = k => a[k]+u*(b[k]-a[k])+v*(c[k]-a[k]);
      const x = Math.abs(interp(2)), y = interp(3), z = interp(4);
      if (x > 0.060 || y < 1.15 || z > -0.014 || z < -0.077) continue;
      const index = row*width+col;
      if (data[3*index+2] > data[3*index]) continue; // Protect the blue collar.
      const t = clamp((1.208 + 4*x*x - y)/0.012);
      const side = clamp((0.060-x)/0.006);
      const blend = t*t*(3-2*t)*side*clamp((1.219-y)/0.009 + (0.046-x)/0.008);
      coverage[index] = Math.max(coverage[index], blend);
    }
  }
  // Bleed into dark atlas gutters at the cut between the head and neck.
  const original = coverage.slice();
  for (let i=width+1; i<coverage.length-width-1; i++) {
    if (original[i] || data[3*i] < data[3*i+2]) continue;
    for (const d of [-width, width, -1, 1, width+1, width-1, 1-width, -width-1])
      coverage[i] = Math.max(coverage[i], original[i+d]);
  }
  for (let i=0; i<coverage.length; i++) {
    if (!coverage[i]) continue;
    const k = 3*i;
    const shade = coverage[i];
    const skin = [230,167,136];
    for (let channel=0; channel<3; channel++)
      data[k+channel] = Math.round(data[k+channel]*(1-shade)+skin[channel]*shade);
  }
  base.setImage(await sharp(data,{raw:info}).png().toBuffer()).setMimeType("image/png");
  // Smooth the baked hair ridge where the neck is now exposed.
  const normal = mesh.getMaterial().getNormalTexture();
  const pixels = await sharp(normal.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(pixels.info.width, width);
  assert.equal(pixels.info.height, height);
  for (let i=0; i<coverage.length; i++) {
    const amount = coverage[i];
    if (!amount) continue;
    for (let channel=0; channel<3; channel++) {
      const k = 3*i+channel;
      pixels.data[k] = Math.round(pixels.data[k]*(1-amount)+(channel===2 ? 255 : 128)*amount);
    }
  }
  normal.setImage(await sharp(pixels.data,{raw:pixels.info}).png().toBuffer());
  await io.write(destination,doc);
}
bake(...process.argv.slice(2));

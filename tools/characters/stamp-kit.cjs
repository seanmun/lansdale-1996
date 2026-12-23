const { NodeIO } = require("@gltf-transform/core"),
  sharp = require("sharp");
module.exports = async function stamp(file, svg, background) {
  const io = new NodeIO(),
    doc = await io.read(file),
    p = doc.getRoot().listMeshes()[0].listPrimitives()[0],
    tex = p.getMaterial().getBaseColorTexture(),
    pixels = await sharp(tex.getImage()).removeAlpha().raw().toBuffer(),
    idx = p.getIndices().getArray();
  // Stamp the kit in body space because the atlas splits the letters across many UV islands.
  // Both views are 1000 pixels/metre. The hood and diagonal side panels stay untouched.
  const ink = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  const mapped = new Uint8Array(2048 * 2048);

  for (let i = 0; i < idx.length; i += 3) {
    const ids = idx.slice(i, i + 3),
      a = Array.from(ids, (j) => p.getAttribute("POSITION").getElement(j, [])),
      b = Array.from(ids, (j) =>
        p
          .getAttribute("TEXCOORD_0")
          .getElement(j, [])
          .map((v) => v * 2048),
      );
    if (!a.some(([x, y]) => Math.abs(x) < 0.19 && y > 0.63 && y < 1.3))
      continue;
    const [[x0, y0], [x1, y1], [x2, y2]] = b,
      det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (!det) continue;
    for (
      let v = Math.floor(Math.min(y0, y1, y2));
      v < Math.max(y0, y1, y2);
      v++
    )
      for (
        let u = Math.floor(Math.min(x0, x1, x2));
        u < Math.max(x0, x1, x2);
        u++
      ) {
        const l =
            ((y1 - y2) * (u + 0.5 - x2) + (x2 - x1) * (v + 0.5 - y2)) / det,
          m = ((y2 - y0) * (u + 0.5 - x2) + (x0 - x2) * (v + 0.5 - y2)) / det,
          n = 1 - l - m;
        if (Math.min(l, m, n) < 0) continue;
        mapped[v * 2048 + u] = 1;
        const [x, y, z] = [0, 1, 2].map(
          (k) => l * a[0][k] + m * a[1][k] + n * a[2][k],
        );
        if (Math.abs(x) > 0.18 || Math.abs(z) < 0.06 || y < 0.65 || y > 1.25)
          continue;
        const X = Math.floor((z > 0 ? 200 : 600) + 1000 * x * Math.sign(z)),
          Y = Math.floor((1.25 - y) * 1000),
          j = 3 * (v * 2048 + u);
        const cloth = background(X,Y,z<0);
        if (!cloth) continue;
        const k = 4 * (Y * 800 + X),
          opacity = ink[k + 3] / 255;
        const shade = 0.94 + 0.06 * Math.cos(x * 42) + 0.03 * Math.cos(y * 90);
        for (let c = 0; c < 3; c++)
          pixels[j + c] = Math.min(
            255,
            Math.round(
              shade * ((1 - opacity) * cloth[c] + opacity * ink[k + c]),
            ),
          );
        mapped[v * 2048 + u] = 2;
      }
  }
  // Pad the edges of stamped UV islands for mipmaps.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 2049; i < mapped.length - 2049; i++)
      if (mapped[i] === pass + 2) {
        for (const j of [i - 1, i + 1, i - 2048, i + 2048])
          if (!mapped[j]) {
            pixels.copy(pixels, 3 * j, 3 * i, 3 * i + 3);
            mapped[j] = pass + 3;
          }
      }
  }
  tex
    .setImage(
      await sharp(pixels, { raw: { width: 2048, height: 2048, channels: 3 } })
        .png()
        .toBuffer(),
    )
    .setMimeType("image/png");
  await io.write(file, doc);
};

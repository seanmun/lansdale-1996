const { NodeIO } = require("@gltf-transform/core"),
  sharp = require("sharp");
async function run() {
  const io = new NodeIO(),
    doc = await io.read(process.argv[2]),
    p = doc.getRoot().listMeshes()[0].listPrimitives()[0],
    tex = p.getMaterial().getBaseColorTexture(),
    pixels = await sharp(tex.getImage()).removeAlpha().raw().toBuffer(),
    idx = p.getIndices().getArray();
  // Stamp the kit in body space because the atlas splits the letters across many UV islands.
  // Both views are 1000 pixels/metre. The hood and diagonal side panels stay untouched.
  const digits =
    "M4 32Q5 0 36 0Q68 0 68 30Q68 48 54 56Q71 63 70 86Q70 120 35 120Q0 120 0 84H23Q24 100 35 100Q47 100 47 84Q47 66 26 67V47Q45 47 45 30Q45 20 35 20Q25 20 24 32Z M86 22L109 2H129V118H105V34L86 48Z";
  const print = (
    fill,
    x,
    y,
  ) => `<g transform="translate(${x} ${y})" fill="${fill}">
  <text x="197" y="177" text-anchor="middle" font-family="Arial" font-weight="bold" font-style="italic" font-size="68">Indiana</text>
  <path transform="translate(191 197) skewX(-6) scale(.91 .94)" d="${digits}"/>
  <path transform="translate(518 167) skewX(-5) scale(1.25 1.27)" d="${digits}"/>
</g>`;
  const letters = Array.from("MILLER", (c, i) => {
    const a = i - 2.5;
    return `<text transform="translate(${600 + 32 * a} ${134 + 3 * a * a}) rotate(${a * 9})">${c}</text>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
  ${print("#fff7e8", 4, 6)}${print("#ffb600", 0, 0)}
  <g text-anchor="middle" font-size="42" font-family="Georgia" font-weight="bold" stroke="#fff" stroke-width="3" fill="#ffb600">${letters}</g>
  <g text-anchor="middle" font-size="42" font-family="Georgia" font-weight="bold" fill="#ffb600">${letters}</g>
</svg>`;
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
        const rear = z < 0;
        const label = rear
          ? Y >= 85 && Y < 169 && X >= 491 && X <= 714
          : Y >= 107 && Y < 194 && X >= 72 && X < 321;
        const number = rear
          ? Y >= 164 && Y < 338 && X >= 482 && X <= 705
          : Y >= 194 && Y < 324 && X >= 176 && X < 311;
        if (!label && !number) continue;
        const k = 4 * (Y * 800 + X),
          opacity = ink[k + 3] / 255;
        const shade = 0.94 + 0.06 * Math.cos(x * 42) + 0.03 * Math.cos(y * 90);
        for (let c = 0; c < 3; c++)
          pixels[j + c] = Math.min(
            255,
            Math.round(
              shade * ((1 - opacity) * [17, 25, 46][c] + opacity * ink[k + c]),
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
  await io.write(process.argv[2], doc);
}
run();

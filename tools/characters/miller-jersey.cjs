const stamp = require("./stamp-kit.cjs");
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
stamp(process.argv[2], svg, (X,Y,rear) => {
  const label = rear
    ? Y >= 85 && Y < 169 && X >= 491 && X <= 714
    : Y >= 107 && Y < 194 && X >= 72 && X < 321;
  const number = rear
    ? Y >= 164 && Y < 338 && X >= 482 && X <= 705
    : Y >= 194 && Y < 324 && X >= 176 && X < 311;
  return label || number ? [17,25,46] : null;
});

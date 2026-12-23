const stamp = require("./stamp-kit.cjs");
const nd = `<path fill-rule="evenodd" d="M32 19H75L92 35V72L75 89H32V76H39V32H32Z M54 32V76H69L77 68V40L69 32Z"/>
<path d="M0 0H24L54 68V13H48V0H75V13H69V108H53L21 39V95H27V108H0V95H6V13H0Z"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
<g text-anchor="middle" font-family="Arial" font-weight="bold">
  <g fill="#005336" transform="translate(200 0) scale(.51 1)">
    <text y="175" font-size="70">CELTICS</text>
    <text y="320" font-size="166" stroke="#005336" stroke-width="7">33</text>
  </g>
  <g fill="#efbb28">
    <text transform="translate(600 128) scale(.71 1)" font-size="43">NOTRE DAME</text>
    <g transform="translate(541 156) scale(1.27)">${nd}</g>
    <g transform="translate(311 106) scale(.64)">${nd}</g>
  </g>
</g></svg>`;
stamp(process.argv[2],svg,(x,y,rear)=>{
  if (rear) {
    if (x>=499 && x<=700 && y>=73 && y<=305) return [22,32,58];
    if (x>=702 && x<=730 && y>=140 && y<175) return [22,32,58];
  } else {
    if (x>=121 && x<=278 && y>=98 && y<=339) return [235,230,230];
    if (x>=305 && x<=374 && y>=99 && y<=175) return [17,27,53];
  }
});

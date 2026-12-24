import * as THREE from "three";

// Existing map palette for masonry, including the Fairview row.
const masonry = new Set(["#6f4034", "#77564a", "#93573f", "#7b3f33", "#8a4a3a"]);
export function isBrick(color: string) {
  return masonry.has(color.toLowerCase());
}

// Both tiles cover 1.92 metres, with eight bricks or twelve siding boards across a tile.
const TILE = 1.92;

export function wallGeometry(width: number, height: number, depth: number) {
  const g = new THREE.BoxGeometry(width, height, depth);
  const { uv, normal } = g.attributes;
  for (let i = 0; i < uv!.count; i++) {
    const span = normal!.getX(i) ? depth : width;
    const rise = normal!.getY(i) ? depth : height;
    uv!.setXY(i, uv!.getX(i) * span / TILE, uv!.getY(i) * rise / TILE);
  }
  return g;
}

/** Shared, mipmapped surface detail. Vertex colours retain each home's paint colour. */
export function wallMaterial(brick: boolean, random: () => number) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 384;
  const ctx = tile.getContext("2d")!;
  if (brick) {
    ctx.fillStyle = "#ffeedd";
    ctx.fillRect(0, 0, 384, 384);
    for (let row = 0; row < 24; row++) {
      // Wrap the same half brick onto the opposite edge of a running bond.
      for (let col = 0; col < 8; col++) {
        const start = col * 48 - (row % 2) * 24;
        const shade = 161 + Math.floor(random() * 57);
        const warmth = Math.floor(random() * 20);
        const y = row * 16 + 0.8 + random() * 0.55;
        const width = 45.4 + random() * 1.2;
        for (const x of start < 0 ? [start, start + 384] : [start]) {
          ctx.fillStyle = "rgba(61,39,26,.48)";
          ctx.fillRect(x + 0.5, y - 0.75, width + 1, 14.8);
          ctx.fillStyle = `rgb(${shade},${shade - warmth - 5},${shade - warmth - 13})`;
          ctx.fillRect(x + 1, y, width, 14);
          ctx.fillStyle = "rgba(255,234,203,.26)";
          ctx.fillRect(x + 1, y, width, 1.15);
          ctx.fillStyle = "rgba(56,28,19,.36)";
          ctx.fillRect(x + 1, y + 12.8, width, 1.4);
        }
      }
    }
  } else {
    for (let y = 0; y < 384; y += 32) {
      const paint = ctx.createLinearGradient(0, y, 0, y + 32);
      paint.addColorStop(0, "#6f7378");
      paint.addColorStop(0.08, "#a9b0b6");
      paint.addColorStop(0.22, "#e4e6e8");
      paint.addColorStop(0.92, "#fafafa");
      paint.addColorStop(0.96, "#ffffff");
      paint.addColorStop(1, "#c4c8cc");
      ctx.fillStyle = paint;
      ctx.fillRect(0, y, 384, 32);
      for (let n = 0; n < 54; n++) {
        const x = random()*384, v = y+random()*31, length = 9+random()*87;
        ctx.fillStyle = "rgba(77,63,56,.065)";
        ctx.fillRect(x,v,length,0.85);
        if (x+length>384) ctx.fillRect(x-384,v,length,0.85);
      }
    }
  }
  // Bake pits and broad stains once. Mipmaps filter the grain at a distance.
  const pixels = ctx.getImageData(0,0,384,384);
  for (let y=0; y<384; y++) for (let x=0; x<384; x++) {
    const phase = Math.PI*2/384;
    const stain = Math.sin((x+2*y)*phase)*Math.cos(3*x*phase);
    const variation = (random()-0.5)*(brick ? 33 : 8) + stain*(brick ? 7 : 3);
    const offset = 4*(y*384+x);
    for (let c=offset; c<offset+3; c++) pixels.data[c] = pixels.data[c]!+variation;
  }
  ctx.putImageData(pixels,0,0);
  const map = new THREE.CanvasTexture(tile);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map });
  // Compensate for the darker brick faces while leaving the mortar lighter.
  if (brick) material.color.setRGB(1.85, 2.1, 2.25);
  return material;
}

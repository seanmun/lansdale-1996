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
    ctx.fillStyle = "#ffefe2";
    ctx.fillRect(0, 0, 384, 384);
    for (let row = 0; row < 24; row++) {
      for (let x = (row % 2) * -24; x < 384; x += 48) {
        const shade = 166 + Math.floor(random() * 48);
        ctx.fillStyle = `rgb(${shade},${shade - 14},${shade - 21})`;
        ctx.fillRect(x + 1, row * 16 + 1, 46, 14);
        ctx.fillStyle = "rgba(60,28,16,.24)";
        ctx.fillRect(x + 1, row * 16 + 14, 46, 1);
      }
    }
  } else {
    for (let y = 0; y < 384; y += 32) {
      const paint = ctx.createLinearGradient(0, y, 0, y + 32);
      paint.addColorStop(0, "#929699");
      paint.addColorStop(0.12, "#e4e6e8");
      paint.addColorStop(0.92, "#ffffff");
      paint.addColorStop(1, "#d1d1d1");
      ctx.fillStyle = paint;
      ctx.fillRect(0, y, 384, 32);
    }
  }
  const map = new THREE.CanvasTexture(tile);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map });
  // Compensate for the darker brick faces while leaving the mortar lighter.
  if (brick) material.color.setRGB(1.85, 2.1, 2.25);
  return material;
}

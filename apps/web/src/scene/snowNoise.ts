export const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function hash(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0..1, the same at a given spot on every visit. `wrap` makes it repeat. */
export function noise(x: number, z: number, wrap = 0): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const at = (i: number, j: number) => (wrap ? hash(((i % wrap) + wrap) % wrap, ((j % wrap) + wrap) % wrap) : hash(i, j));
  const a = at(ix, iz) + (at(ix + 1, iz) - at(ix, iz)) * fx;
  const b = at(ix, iz + 1) + (at(ix + 1, iz + 1) - at(ix, iz + 1)) * fx;
  return a + (b - a) * fz;
}

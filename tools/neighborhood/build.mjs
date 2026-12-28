// Builds the Lansdale neighbourhood world from open map data.
//
//   node tools/neighborhood/build.mjs
//
// Reads   tools/neighborhood/data/streets.json    (OpenStreetMap)
//         tools/neighborhood/data/buildings.json  (Overture Maps)
//         tools/neighborhood/edits.json           (hand corrections toward 1996)
// Writes  packages/world/src/lansdaleGenerated.ts
//         docs/neighborhood-map.svg               (numbered map for review)
//
// The game only collides with axis-aligned boxes, so the town grid is turned to
// line up with the game axes: Broad St runs along Z and the numbered streets
// along X. -Z is "up Broad" (compass bearing 37 degrees), +X is toward Lansdale Ave.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const read = (p) => JSON.parse(readFileSync(join(here, p), "utf8"));
const streets = read("data/streets.json");
const buildingData = read("data/buildings.json");
const edits = read("edits.json");
const addressData = read("data/addresses.json");
// Ground added after the first import (west to Cannon Ave, north to 8th St), from fetch-extension.mjs.
// It is kept apart so that the first import, and every building number that came from it, stays as it was.
const streetsExt = read("data/streets-ext.json");
buildingData.buildings.push(...read("data/buildings-ext.json").buildings.map((b) => ({ ...b, ext: true })));
addressData.addresses.push(...read("data/addresses-ext.json").addresses);

// ---------------------------------------------------------------- projection
const LAT0 = 40.2415; // Broad and Main
const LON0 = -75.2837;
const BEARING = 37; // compass bearing of N Broad St, which becomes -Z
const B = (BEARING * Math.PI) / 180;

function toGrid(lat, lon) {
  const e = (lon - LON0) * 111320 * Math.cos((LAT0 * Math.PI) / 180);
  const n = (lat - LAT0) * 110950;
  return { x: -n * Math.sin(B) + e * Math.cos(B), z: -(n * Math.cos(B) + e * Math.sin(B)) };
}

// The numbered streets are about a degree off square to Broad. A slight shear
// makes both families of street axis-aligned; the distortion is around 2%.
function fitSlope(name) {
  const pts = streets.ways.filter((w) => w.name === name).flatMap((w) => w.pts.map(([la, lo]) => toGrid(la, lo)));
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const mz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  let a = 0;
  let b = 0;
  for (const p of pts) {
    a += (p.x - mx) * (p.z - mz);
    b += (p.x - mx) ** 2;
  }
  return a / b;
}
const SHEAR = -(fitSlope("East 4th Street") + fitSlope("East 3rd Street") + fitSlope("East 7th Street")) / 3;

// Everything below is worked out in the "town frame" (Broad St along Z). Its
// origin is a building on Broad between 3rd and 4th; that is arbitrary, but
// building numbers depend on it, so it must not move.
const BANK_GRID = { x: 22.3, z: -210 }; // picks the origin building
let OFF = { x: 0, z: 0 };
const pre = (lat, lon) => {
  const g = toGrid(lat, lon);
  return { x: g.x, z: g.z + SHEAR * g.x };
};
const toGame = (lat, lon) => {
  const p = pre(lat, lon);
  return { x: p.x + OFF.x, z: p.z + OFF.z };
};
{
  let best = null;
  for (const b of buildingData.buildings) {
    const pts = b.ring.map(([la, lo]) => pre(la, lo));
    const bb = bbox(pts);
    const cx = (bb.minX + bb.maxX) / 2;
    const cz = (bb.minZ + bb.maxZ) / 2;
    const d = Math.hypot(cx - BANK_GRID.x, cz - (BANK_GRID.z + SHEAR * BANK_GRID.x));
    if (!best || d < best.d) best = { d, bb, cx };
  }
  OFF = { x: 23 - best.cx, z: 0.5 - best.bb.maxZ };
}

/** Footprints here were left out of the first numbering; they are numbered last so no number moves. */
const OLD_ZONE = { minX: 5.6, maxX: 41, minZ: -12.5, maxZ: 21 };

// The bank stood on the corner of N Broad St and E 5th St: the long building
// on the north-east corner, side-on to Broad, with its lot behind it.
const BANK_AT = { x: 18.1, z: -234.6 }; // town frame, used only to pick the footprint
const bankBB = buildingData.buildings
  .map((b) => bbox(b.ring.map(([la, lo]) => toGame(la, lo))))
  .sort((p, q) => Math.hypot((p.minX + p.maxX) / 2 - BANK_AT.x, (p.minZ + p.maxZ) / 2 - BANK_AT.z) - Math.hypot((q.minX + q.maxX) / 2 - BANK_AT.x, (q.minZ + q.maxZ) / 2 - BANK_AT.z))[0];

// The game frame is the town frame turned a quarter turn and shifted so that
// the hand-built bank (long axis along X from 7.5 to 38.5, lot-side wall at
// z = 0.5) lands on that footprint: +X runs up Broad St, +Z toward Lansdale Ave.
const TURN = { x: 23 + (bankBB.minZ + bankBB.maxZ) / 2, z: 0.5 - bankBB.maxX };
const turnPoint = (p) => ({ x: -p.z + TURN.x, z: p.x + TURN.z });
const turnRect = (r) => ({ minX: -r.maxZ + TURN.x, maxX: -r.minZ + TURN.x, minZ: r.minX + TURN.z, maxZ: r.maxX + TURN.z });
const TURN_DIR = { n: "e", s: "w", e: "s", w: "n" };
const turnVariant = (v) => v.replace(/-(n|s|e|w)$/, (_, d) => `-${TURN_DIR[d]}`);

// Hand-placed ground and props from edits.json, in map coordinates.
const asRect = ([minX, maxX, minZ, maxZ]) => ({ minX, maxX, minZ, maxZ });
const CLEAR = (edits.clear ?? []).map((c) => asRect(c.rect));
const extraPaved = (edits.paved ?? []).map((p) => ({ ...asRect(p.rect), color: p.color }));
const extraProps = (edits.props ?? []).map((p) => ({ ...p, rect: asRect(p.footprint) }));

// The bank, its lot and the walk between them are hand-built; nothing generated goes here.
// (Game-frame x 5.6..41, z -12.5..23, expressed in the town frame.)
const BANK_ZONE = { minX: -12.5 - TURN.z, maxX: 23 - TURN.z, minZ: TURN.x - 41, maxZ: TURN.x - 5.6 };

// -------------------------------------------------------------------- helpers
function bbox(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ };
}
const overlap = (a, b, pad = 0) => a.minX < b.maxX + pad && a.maxX > b.minX - pad && a.minZ < b.maxZ + pad && a.maxZ > b.minZ - pad;
const inside = (r, x, z, pad = 0) => x > r.minX - pad && x < r.maxX + pad && z > r.minZ - pad && z < r.maxZ + pad;
const r1 = (v) => Math.round(v * 10) / 10;
function rng(seed) {
  let h = 2166136261 ^ seed;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const shortName = (n) =>
  n
    .replace(/^North /, "N ").replace(/^South /, "S ").replace(/^East /, "E ").replace(/^West /, "W ")
    .replace(/ Street$/, " St").replace(/ Avenue$/, " Ave").replace(/ Drive$/, " Dr").replace(/ Road$/, " Rd")
    .replace(/\b(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth)\b/, (w) => ({ First: "1st", Second: "2nd", Third: "3rd", Fourth: "4th", Fifth: "5th", Sixth: "6th", Seventh: "7th", Eighth: "8th", Ninth: "9th" })[w])
    .replace(/ Court$/, " Ct").replace(/ Alley$/, " Aly").replace(/ Boulevard$/, " Blvd").replace(/ Lane$/, " Ln");

// --------------------------------------------------------------------- bounds
// The neighbourhood: Broad, Main, Lansdale Ave and 7th, plus the far side of each.
function streetExtent(name) {
  return bbox(streets.ways.filter((w) => w.name === name).flatMap((w) => w.pts.map(([la, lo]) => toGame(la, lo))));
}
const broad = streetExtent("North Broad Street");
const main = streetExtent("East Main Street");
const seventh = streetExtent("East 7th Street");
// Lansdale Ave carries on well past the neighbourhood, so take where most of it runs.
const lansdaleAveX = (() => {
  const xs = streets.ways
    .filter((w) => w.name === "Lansdale Avenue")
    .flatMap((w) => w.pts.map(([la, lo]) => toGame(la, lo)))
    .filter((p) => p.z > seventh.minZ && p.z < main.maxZ)
    .map((p) => p.x)
    .sort((p, q) => p - q);
  return xs[Math.floor(xs.length * 0.9)];
})();
const MARGIN = 42;
/** The first import: Broad, Main, Lansdale Ave and 7th. Buildings inside it keep their first numbers. */
const FIRST = {
  minX: Math.floor((broad.minX + broad.maxX) / 2 - MARGIN),
  maxX: Math.ceil(lansdaleAveX + MARGIN + 6),
  minZ: Math.floor(seventh.minZ - MARGIN),
  maxZ: Math.ceil(Math.max(main.maxZ, 0) + MARGIN),
};
// Since then the town has grown west to Cannon Ave and north to 8th St, again with the far side of each.
const firstWays = streets.ways.length;
streets.ways.push(...streetsExt.ways);
streets.areas.push(...streetsExt.areas);
const WEST_MARGIN = 75; // half the block between Cannon and Mitchell, for the lots on Cannon's far side
const cannonPts = streets.ways.filter((w) => w.name === "North Cannon Avenue").flatMap((w) => w.pts.map(([la, lo]) => toGame(la, lo))).filter((p) => p.z > FIRST.minZ && p.z < FIRST.maxZ);
const cannonX = cannonPts.reduce((s, p) => s + p.x, 0) / cannonPts.length;
const eighthZ = Math.min(...streets.ways.filter((w) => w.name === "West 8th Street").flatMap((w) => w.pts.map(([la, lo]) => toGame(la, lo))).filter((p) => p.x > cannonX - 10).map((p) => p.z));
const bounds = { ...FIRST, minX: Math.floor(cannonX - WEST_MARGIN), minZ: Math.floor(eighthZ - MARGIN) };
const inFirst = (bb) => !(bb.minX < FIRST.minX + 1 || bb.maxX > FIRST.maxX - 1 || bb.minZ < FIRST.minZ + 1 || bb.maxZ > FIRST.maxZ - 1);
const clip = (r) => ({
  ...r,
  minX: Math.max(r.minX, bounds.minX),
  maxX: Math.min(r.maxX, bounds.maxX),
  minZ: Math.max(r.minZ, bounds.minZ),
  maxZ: Math.min(r.maxZ, bounds.maxZ),
});
const valid = (r) => r.maxX - r.minX > 0.3 && r.maxZ - r.minZ > 0.3;

// ---------------------------------------------------------------------- roads
const ROAD_HALF = { primary: 3.75, secondary: 3.75, tertiary: 3.25, residential: 3.25, unclassified: 3.25 };
const ALLEY_HALF = 1.7;
const roads = []; // { ...rect, name, axis, hw }
const alleys = [];

/** Turn a polyline into axis-aligned rectangles: long runs where it follows an axis, small squares where it does not. */
function wayRects(pts, hw) {
  const out = [];
  let run = null;
  const flush = () => {
    if (!run) return;
    const p = run.perp / run.len;
    out.push(
      run.axis === "x"
        ? { minX: run.a0 - hw, maxX: run.a1 + hw, minZ: p - hw, maxZ: p + hw, axis: "x" }
        : { minX: p - hw, maxX: p + hw, minZ: run.a0 - hw, maxZ: run.a1 + hw, axis: "z" },
    );
    run = null;
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const ang = Math.atan2(Math.abs(dz), Math.abs(dx));
    const axis = ang < 0.2 ? "x" : ang > Math.PI / 2 - 0.2 ? "z" : null;
    if (!axis) {
      flush();
      const steps = Math.max(1, Math.ceil(len / (hw * 1.1)));
      for (let s = 0; s <= steps; s++) {
        const x = p.x + (dx * s) / steps;
        const z = p.z + (dz * s) / steps;
        out.push({ minX: x - hw, maxX: x + hw, minZ: z - hw, maxZ: z + hw, axis: null });
      }
      continue;
    }
    const perp = axis === "x" ? (p.z + q.z) / 2 : (p.x + q.x) / 2;
    const a = axis === "x" ? [p.x, q.x] : [p.z, q.z];
    if (run && run.axis === axis && Math.abs(perp - run.perp / run.len) < 1.1) {
      run.a0 = Math.min(run.a0, ...a);
      run.a1 = Math.max(run.a1, ...a);
      run.perp += perp * len;
      run.len += len;
    } else {
      flush();
      run = { axis, a0: Math.min(...a), a1: Math.max(...a), perp: perp * len, len };
    }
  }
  flush();
  return out;
}

const wayLength = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.z - pts[i].z), 0);
// Streets laid out since 1996, by name.
const removedStreets = new Set(edits.removeStreets ?? []);
// The streets as the first import had them. Lamps and street trees were dealt out along these, in this
// order, so they are kept to deal the same ones again now that the streets run on past the old edges.
const firstRoads = [];
for (const w of streets.ways.slice(0, firstWays)) {
  if ((w.name && removedStreets.has(shortName(w.name))) || !ROAD_HALF[w.highway]) continue;
  const hw = ROAD_HALF[w.highway];
  for (const r of wayRects(w.pts.map(([la, lo]) => toGame(la, lo)), hw)) {
    const c = { ...r, minX: Math.max(r.minX, FIRST.minX), maxX: Math.min(r.maxX, FIRST.maxX), minZ: Math.max(r.minZ, FIRST.minZ), maxZ: Math.min(r.maxZ, FIRST.maxZ) };
    if (valid(c)) firstRoads.push({ ...c, name: w.name ? shortName(w.name) : undefined, hw });
  }
}
for (const w of streets.ways) {
  if (w.name && removedStreets.has(shortName(w.name))) continue;
  const pts = w.pts.map(([la, lo]) => toGame(la, lo));
  if (ROAD_HALF[w.highway]) {
    const hw = ROAD_HALF[w.highway];
    for (const r of wayRects(pts, hw)) {
      const c = clip(r);
      if (valid(c)) roads.push({ ...c, name: w.name ? shortName(w.name) : undefined, hw });
    }
  } else if (w.highway === "service" && (w.service === "alley" || w.name || (!w.service && wayLength(pts) > 60))) {
    for (const r of wayRects(pts, ALLEY_HALF)) {
      const c = clip(r);
      if (valid(c) && !overlap(c, BANK_ZONE) && !CLEAR.some((k) => overlap(c, k))) alleys.push({ ...c, name: w.name ? shortName(w.name) : undefined });
    }
  }
}

// Join pieces of the same street that line up end to end, so a street is a few long rectangles.
function mergeRuns(list) {
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (!a.axis || a.axis !== b.axis || a.name !== b.name || a.hw !== b.hw) continue;
        const sameLine = a.axis === "x" ? Math.abs(a.minZ - b.minZ) < 0.6 : Math.abs(a.minX - b.minX) < 0.6;
        const touch = a.axis === "x" ? a.minX <= b.maxX + 0.5 && b.minX <= a.maxX + 0.5 : a.minZ <= b.maxZ + 0.5 && b.minZ <= a.maxZ + 0.5;
        if (!sameLine || !touch) continue;
        list[i] = { ...a, minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minZ: Math.min(a.minZ, b.minZ), maxZ: Math.max(a.maxZ, b.maxZ) };
        if (a.axis === "x") Object.assign(list[i], { minZ: a.minZ, maxZ: a.maxZ });
        else Object.assign(list[i], { minX: a.minX, maxX: a.maxX });
        list.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
}
mergeRuns(roads);
mergeRuns(firstRoads);
// Streets keep the place in the list that the first import gave them (parked cars are dealt out by it); new ones follow.
{
  const same = (o, r) => o.axis === r.axis && o.name === r.name && (o.axis ? Math.abs((o.axis === "x" ? o.minZ - r.minZ : o.minX - r.minX)) < 0.6 && overlap(o, r) : Math.abs(o.minX - r.minX) + Math.abs(o.minZ - r.minZ) < 0.2);
  const taken = new Set();
  const place = roads.map((r) => {
    const i = firstRoads.findIndex((o, k) => !taken.has(k) && same(o, r));
    if (i >= 0) taken.add(i);
    return i >= 0 ? i : Infinity;
  });
  const rest = roads.filter((_, i) => place[i] === Infinity);
  const kept = firstRoads.map((_, k) => roads[place.indexOf(k)] ?? rest.shift()); // a street that is gone gives its place to a new one
  roads.splice(0, roads.length, ...kept, ...rest);
  console.error(`first-import streets kept in place: ${taken.size} of ${firstRoads.length}`);
}

// ------------------------------------------------------------------ sidewalks
const SIDEWALK = 2;
/** Remove the parts of a strip that other rectangles cover, cutting along its long axis. */
function cutStrip(strip, axis, cutters) {
  let spans = axis === "x" ? [[strip.minX, strip.maxX]] : [[strip.minZ, strip.maxZ]];
  for (const c of cutters) {
    if (!overlap(strip, c)) continue;
    const [c0, c1] = axis === "x" ? [c.minX, c.maxX] : [c.minZ, c.maxZ];
    spans = spans.flatMap(([a, b]) => {
      if (c1 <= a || c0 >= b) return [[a, b]];
      const out = [];
      if (c0 > a) out.push([a, c0]);
      if (c1 < b) out.push([c1, b]);
      return out;
    });
  }
  return spans
    .filter(([a, b]) => b - a > 0.5)
    .map(([a, b]) => (axis === "x" ? { ...strip, minX: a, maxX: b } : { ...strip, minZ: a, maxZ: b }));
}
const sidewalks = [];
const cutters = [...roads, ...alleys];
for (const r of roads) {
  if (!r.axis) continue;
  for (const side of [-1, 1]) {
    const strip =
      r.axis === "x"
        ? { minX: r.minX, maxX: r.maxX, minZ: side < 0 ? r.minZ - SIDEWALK : r.maxZ, maxZ: side < 0 ? r.minZ : r.maxZ + SIDEWALK }
        : { minZ: r.minZ, maxZ: r.maxZ, minX: side < 0 ? r.minX - SIDEWALK : r.maxX, maxX: side < 0 ? r.minX : r.maxX + SIDEWALK };
    for (const s of cutStrip(clip(strip), r.axis, cutters)) if (valid(s)) sidewalks.push(s);
  }
}

// ------------------------------------------------------------------ buildings
function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}
function pointInPoly(pts, x, z) {
  let inPoly = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inPoly = !inPoly;
  }
  return inPoly;
}
/** Cover an L- or U-shaped footprint with a few rectangles (largest first). */
function decompose(pts, bb) {
  const CELL = 1;
  const nx = Math.ceil((bb.maxX - bb.minX) / CELL);
  const nz = Math.ceil((bb.maxZ - bb.minZ) / CELL);
  const grid = [];
  let filled = 0;
  for (let j = 0; j < nz; j++) {
    const row = [];
    for (let i = 0; i < nx; i++) {
      const v = pointInPoly(pts, bb.minX + (i + 0.5) * CELL, bb.minZ + (j + 0.5) * CELL);
      row.push(v);
      if (v) filled++;
    }
    grid.push(row);
  }
  const out = [];
  let covered = 0;
  while (out.length < 5 && covered < filled * 0.93) {
    // Largest rectangle of filled cells, by the row-histogram method.
    const heights = new Array(nx).fill(0);
    let best = null;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) heights[i] = grid[j][i] ? heights[i] + 1 : 0;
      const stack = [];
      for (let i = 0; i <= nx; i++) {
        const h = i < nx ? heights[i] : 0;
        let start = i;
        while (stack.length && stack[stack.length - 1][1] >= h) {
          const [s, sh] = stack.pop();
          const a = sh * (i - s);
          if (!best || a > best.a) best = { a, i0: s, i1: i, j0: j - sh + 1, j1: j + 1 };
          start = s;
        }
        stack.push([start, h]);
      }
    }
    if (!best || best.a < 6) break;
    for (let j = best.j0; j < best.j1; j++) for (let i = best.i0; i < best.i1; i++) grid[j][i] = false;
    covered += best.a;
    out.push({ minX: bb.minX + best.i0 * CELL, maxX: bb.minX + best.i1 * CELL, minZ: bb.minZ + best.j0 * CELL, maxZ: bb.minZ + best.j1 * CELL });
  }
  return out;
}

const SIDING = ["#e8e4d8", "#d8d3c4", "#cfd6d9", "#b9a48c", "#a9825a", "#c9c2a0", "#9aa894", "#b7b0bf", "#d9c7a3", "#8f9aa6", "#c2a58f", "#e3dcc9"];
const BRICK = ["#7b3f33", "#8a4a3a", "#6f4034", "#93573f", "#77564a"];
const BLOCK = ["#8d8a9c", "#9a968c", "#7f8588", "#a39a8a"];

const footprints = [];
for (const b of buildingData.buildings) {
  const pts = b.ring.map(([la, lo]) => toGame(la, lo));
  const bb = bbox(pts);
  if (bb.minX < bounds.minX + 1 || bb.maxX > bounds.maxX - 1 || bb.minZ < bounds.minZ + 1 || bb.maxZ > bounds.maxZ - 1) continue;
  const a = area(pts);
  if (a < 7) continue;
  footprints.push({ pts, bb, a, h: b.h, added: b.ext || !inFirst(bb) ? 1 : 0, late: overlap(bb, OLD_ZONE), skip: overlap(bb, BANK_ZONE) || CLEAR.some((k) => overlap(bb, k)), cx: (bb.minX + bb.maxX) / 2, cz: (bb.minZ + bb.maxZ) / 2 });
}
// Numbered in reading order of 100 m rows, so neighbours have nearby numbers and the numbers stay put.
// Buildings on the added ground are numbered after all of the first import, for the same reason.
footprints.sort((p, q) => p.added - q.added || p.late - q.late || Math.floor(p.cz / 100) - Math.floor(q.cz / 100) || p.cx - q.cx || p.cz - q.cz);

function frontOf(rect) {
  const cx = (rect.minX + rect.maxX) / 2;
  const cz = (rect.minZ + rect.maxZ) / 2;
  let best = null;
  for (const r of roads) {
    const dx = Math.max(r.minX - cx, 0, cx - r.maxX);
    const dz = Math.max(r.minZ - cz, 0, cz - r.maxZ);
    const d = Math.hypot(dx, dz);
    if (best && d >= best.d) continue;
    const dir = Math.abs(dx) > Math.abs(dz) ? (cx < r.minX ? "e" : "w") : cz < r.minZ ? "s" : "n";
    best = { d, dir };
  }
  return best ? best.dir : "s";
}

// Real street addresses (National Address Database). Each point goes to the
// footprint it falls in, or failing that the nearest one within a few meters.
const gapTo = (bb, p) => Math.hypot(Math.max(bb.minX - p.x, 0, p.x - bb.maxX), Math.max(bb.minZ - p.z, 0, p.z - bb.maxZ));
for (const [number, street, lat, lon] of addressData.addresses) {
  const p = toGame(lat, lon);
  let best = null;
  for (const f of footprints) {
    if (f.a < 48) continue; // not sheds and garages
    const d = pointInPoly(f.pts, p.x, p.z) ? 0 : gapTo(f.bb, p) + 0.5;
    if (d < 9 && (!best || d < best.d)) best = { d, f };
  }
  if (best) (best.f.addresses ??= []).push({ number, street: shortName(street), d: best.d });
}

const buildings = []; // { id, n, kind, rect, h, color, variant }
const pending = [];
const removed = new Set(edits.remove ?? []);
footprints.forEach((f, index) => {
  const n = index + 1;
  const id = `b${String(n).padStart(4, "0")}`;
  if (removed.has(id) || f.skip) return;
  const set = (edits.set ?? {})[id] ?? {};
  const rnd = rng(n * 7919);
  const bbArea = (f.bb.maxX - f.bb.minX) * (f.bb.maxZ - f.bb.minZ);
  let rects;
  if (f.a / bbArea >= 0.78) {
    // A plain rectangle, possibly a few degrees off the grid: keep its area and proportions.
    const k = Math.sqrt(f.a / bbArea);
    const hx = ((f.bb.maxX - f.bb.minX) / 2) * k;
    const hz = ((f.bb.maxZ - f.bb.minZ) / 2) * k;
    rects = [{ minX: f.cx - hx, maxX: f.cx + hx, minZ: f.cz - hz, maxZ: f.cz + hz }];
  } else {
    rects = decompose(f.pts, f.bb);
    if (!rects.length) return;
  }
  // Keep buildings off the street.
  rects = rects
    .map((r) => {
      const out = { ...r };
      for (const road of roads) {
        if (!overlap(out, road)) continue;
        const pushes = [
          ["maxX", road.minX, out.maxX - road.minX],
          ["minX", road.maxX, road.maxX - out.minX],
          ["maxZ", road.minZ, out.maxZ - road.minZ],
          ["minZ", road.maxZ, road.maxZ - out.minZ],
        ].sort((p, q) => p[2] - q[2]);
        out[pushes[0][0]] = pushes[0][1];
      }
      return out;
    })
    .filter((r) => r.maxX - r.minX > 1.5 && r.maxZ - r.minZ > 1.5);
  if (!rects.length) return;

  const small = f.a < 48;
  let h = f.h > 0 ? f.h : 6;
  h = small ? Math.min(h, 3) : Math.min(Math.max(h, 4.2), 16);
  const kind = set.kind ?? (!small && (f.a > 300 || h > 10.5) ? "building" : "house");
  pending.push({ f, n, id, set, rects, small, h, kind, pick: Math.floor(rnd() * 100) });
});

// Row homes and twins: houses that share a wall, or one outline holding several house numbers.
// They are brick, one shade for the whole run.
const isHome = (p) => !p.small && p.kind === "house";
const sharesWall = (a, b) => {
  const x = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const z = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  return (x > -0.35 && z > 2.5) || (z > -0.35 && x > 2.5);
};
const run = pending.map((_, i) => i);
const runOf = (i) => (run[i] === i ? i : (run[i] = runOf(run[i])));
const attached = new Set();
pending.forEach((p, i) => {
  if (!isHome(p)) return;
  if (new Set((p.f.addresses ?? []).map((a) => a.number)).size > 1) attached.add(i);
  for (let j = i + 1; j < pending.length; j++) {
    const q = pending[j];
    if (!isHome(q) || !p.rects.some((a) => q.rects.some((b) => sharesWall(a, b)))) continue;
    attached.add(i).add(j);
    run[runOf(j)] = runOf(i);
  }
});

// Homes in each run: an outline with several house numbers counts once for each.
const homesIn = new Map();
for (const i of attached) {
  const numbers = new Set((pending[i].f.addresses ?? []).map((a) => a.number)).size;
  homesIn.set(runOf(i), (homesIn.get(runOf(i)) ?? 0) + Math.max(1, numbers));
}
let twins = 0;
let brickTwins = 0;

pending.forEach((entry, index) => {
  const { f, n, id, set, rects, small, kind, pick } = entry;
  let h = entry.h;
  const row = attached.has(index);
  const lead = pending[runOf(index)].pick;
  // Half the twins are brick; the other half are sided, each side in its own colour.
  const twin = row && homesIn.get(runOf(index)) === 2;
  const brick = row && (!twin || lead >= 50);
  // Attached homes stand on a bank with the porch a few steps up, so they need two full storeys above it.
  if ((row || set.raised) && !small) h = Math.max(h, 7.8);
  if (twin) twins++;
  if (twin && brick) brickTwins++;
  const palette = small ? BLOCK : kind === "building" || brick ? BRICK : SIDING;
  const color = set.color ?? palette[(brick ? lead : pick) % palette.length];
  const front = set.front ?? frontOf(rects[0]);
  // A building with several addresses (flats, a shop row) shows the lowest number.
  const own = (f.addresses ?? []).sort((p, q) => p.d - q.d || parseInt(p.number) - parseInt(q.number));
  const first = own.filter((a) => a.street === own[0].street).sort((p, q) => parseInt(p.number) - parseInt(q.number))[0];
  const address = set.address ?? (first ? `${first.number} ${first.street}` : "");
  rects.forEach((rect, i) => {
    buildings.push({
      id: i === 0 ? id : `${id}.${i + 1}`,
      n,
      kind,
      rect,
      h: set.height ?? h,
      color,
      variant: i > 0 ? (row && !twin ? "wing-flat" : "wing") : small ? `garage-${front}` : `front-${front}`,
      label: i === 0 ? set.label : undefined,
      address: i === 0 ? address : "",
      row,
      twin,
      raised: row || set.raised === true,
      run: runOf(index),
      street: first ? first.street : "",
      porch: i === 0 && !small && kind === "house" && set.porch !== false ? front : null,
    });
  });
});
for (const [i, a] of (edits.add ?? []).entries()) {
  const [minX, maxX, minZ, maxZ] = a.footprint;
  // A house with a "front" gets a porch on that side, like a generated one.
  const house = a.kind === "house" && a.front;
  buildings.push({ id: a.id ?? `x${i + 1}`, n: 0, kind: a.kind ?? "building", rect: { minX, maxX, minZ, maxZ }, h: a.height ?? 6, color: a.color ?? BRICK[0], variant: a.variant ?? `front-${a.front ?? "s"}`, label: a.label, address: a.address ?? "", porch: house && a.porch !== false ? a.front : null });
}

// -------------------------------------------------------------------- porches
// Every house gets a front porch across its street side, as deep as the yard allows.
// Row homes and twins stand on a banked front yard, with the porch up a flight of stairs.
const PORCH_DEPTH = 2.2;
const PORCH_MIN = 1.2;
const YARD_REACH = 7;
const TREAD = 0.35;
/** The lawn climbs a meter from the sidewalk in four rises; each of the three ledges on the way is this wide. */
const YARD_TOP = 1;
const BANK_MIN = 0.35;
const BANK_MAX = 0.8;
/** Lawn kept level between the top of the bank and the porch stairs. */
const YARD_FLAT = 0.25;
/** Room a raised porch needs in front of it: two treads, a little lawn and the bank. */
const YARD_MIN = TREAD * 2 + YARD_FLAT + BANK_MIN * 3;
/** The strip in front of a wall, from `from` to `to` meters out. */
const strip = (r, dir, from, to, inset = 0) =>
  dir === "s"
    ? { minX: r.minX + inset, maxX: r.maxX - inset, minZ: r.maxZ + from, maxZ: r.maxZ + to }
    : dir === "n"
      ? { minX: r.minX + inset, maxX: r.maxX - inset, minZ: r.minZ - to, maxZ: r.minZ - from }
      : dir === "e"
        ? { minX: r.maxX + from, maxX: r.maxX + to, minZ: r.minZ + inset, maxZ: r.maxZ - inset }
        : { minX: r.minX - to, maxX: r.minX - from, minZ: r.minZ + inset, maxZ: r.maxZ - inset };
const ahead = (r, dir, o) => (dir === "s" ? o.minZ - r.maxZ : dir === "n" ? r.minZ - o.maxZ : dir === "e" ? o.minX - r.maxX : r.minX - o.maxX);
const inBounds = (r) => r.minX > bounds.minX + 1 && r.maxX < bounds.maxX - 1 && r.minZ > bounds.minZ + 1 && r.maxZ < bounds.maxZ - 1;
const porches = [];
const terrain = []; // { id, rect, height, variant }: banked yards and porch stairs
/** The porch that fits against one wall, or null when something stands too close to it. */
function porchAt(wall, dir, raised) {
  const want = raised ? YARD_REACH : PORCH_DEPTH;
  // Narrower than the house, so a neighbour's wall that overlaps by a hand's width is not in the way.
  const probe = strip(wall, dir, 0, want + 0.4, 0.5);
  if (probe.maxX - probe.minX < 1 || probe.maxZ - probe.minZ < 1) return null;
  let room = want;
  const limit = (o, gap) => {
    if (overlap(probe, o)) room = Math.min(room, ahead(wall, dir, o) - gap);
  };
  for (const o of buildings) if (o.rect !== wall) limit(o.rect, 0.3);
  // A neighbour's porch on the same building line runs on into this one; any other porch is in the way.
  for (const o of porches) if (o.dir !== dir || ahead(wall, dir, o.rect) > 0.6) limit(o.rect, 0.1);
  for (const o of extraProps) limit(o.rect, 0.3);
  for (const o of [...roads, ...sidewalks, ...alleys, ...extraPaved, BANK_ZONE]) limit(o, 0.1);
  room = Math.floor(room * 10) / 10;
  const depth = raised ? Math.min(PORCH_DEPTH, Math.floor((room - YARD_MIN) * 10) / 10) : room;
  if (depth < PORCH_MIN) return null;
  const rect = strip(wall, dir, 0, depth);
  if (!inBounds(rect) || (raised && !inBounds(strip(wall, dir, 0, room)))) return null;
  return { rect, yard: raised ? room : 0 };
}
const OPPOSITE = { n: "s", s: "n", e: "w", w: "e" };
for (const b of buildings) {
  if (!b.porch) continue;
  const front = b.porch;
  const wings = buildings.filter((o) => o.n === b.n && o !== b).map((o) => o.rect);
  // The street side first; then a wing that stands in front of it; then the other sides,
  // for a house whose nearest street turns out to be behind it.
  const walls = [[b.rect, front], ...wings.map((w) => [w, front]), ...[OPPOSITE[front], ..."nsew".split("").filter((d) => d !== front && d !== OPPOSITE[front])].map((d) => [b.rect, d])];
  // An attached home with too little yard for the bank and stairs keeps its porch on the ground.
  const tries = b.raised ? [...walls.map((w) => [...w, true]), ...walls.map((w) => [...w, false])] : walls.map((w) => [...w, false]);
  for (const [wall, dir, raised] of tries) {
    const fit = porchAt(wall, dir, raised);
    if (!fit) continue;
    porches.push({ id: `${b.id}-porch`, rect: fit.rect, dir, address: b.address, raised });
    b.variant = `${b.row && !b.twin ? "row" : "porched"}${raised ? "up" : ""}-${dir}`;
    if (raised) {
      const depth = dir === "n" || dir === "s" ? fit.rect.maxZ - fit.rect.minZ : fit.rect.maxX - fit.rect.minX;
      // The bank: as gentle as the yard allows, up to the level lawn the house stands on.
      const ledge = Math.min(BANK_MAX, Math.floor(((fit.yard - depth - TREAD * 2 - YARD_FLAT) / 3) * 100) / 100);
      const flat = fit.yard - ledge * 3;
      const across = dir === "n" || dir === "s" ? ["minX", "maxX"] : ["minZ", "maxZ"];
      const mid = (wall[across[0]] + wall[across[1]]) / 2;
      const half = Math.min(0.7, (wall[across[1]] - wall[across[0]]) / 2);
      const path = (r) => ({ ...r, [across[0]]: mid - half, [across[1]]: mid + half });
      terrain.push({ id: `${b.id}-yard`, rect: strip(wall, dir, 0, flat), height: YARD_TOP, variant: "yard" });
      [0.75, 0.5, 0.25].forEach((height, i) => {
        const r = strip(wall, dir, flat + ledge * i, flat + ledge * (i + 1));
        terrain.push({ id: `${b.id}-bank${i + 1}`, rect: r, height, variant: "yard" });
        // Concrete steps cut into the bank, in line with the door.
        terrain.push({ id: `${b.id}-step${i + 1}`, rect: path(r), height, variant: "stair" });
      });
      // A walk across the lawn, then two treads up to the deck.
      if (flat - depth - TREAD * 2 > 0.05) terrain.push({ id: `${b.id}-walk`, rect: path(strip(wall, dir, depth + TREAD * 2, flat)), height: YARD_TOP, variant: "stair" });
      [YARD_TOP + 0.5, YARD_TOP + 0.25].forEach((height, i) => {
        terrain.push({ id: `${b.id}-stair${i + 1}`, rect: path(strip(wall, dir, depth + TREAD * i, depth + TREAD * (i + 1))), height, variant: "stair" });
      });
    }
    break;
  }
}

// --------------------------------------------------------------- lamps, trees
const blocked = (x, z, pad) =>
  inside(BANK_ZONE, x, z, pad) ||
  extraPaved.some((r) => inside(r, x, z, pad)) ||
  extraProps.some((p) => inside(p.rect, x, z, pad + 0.3)) ||
  (edits.spotlights ?? []).some((s) => Math.hypot(s.at[0] - x, s.at[1] - z) < pad + 1) ||
  roads.some((r) => inside(r, x, z, pad)) ||
  alleys.some((r) => inside(r, x, z, pad)) ||
  buildings.some((b) => inside(b.rect, x, z, pad + 0.4)) ||
  porches.some((p) => inside(p.rect, x, z, pad + 0.4)) ||
  terrain.some((t) => t.variant === "stair" && inside(t.rect, x, z, pad + 0.4)) ||
  !inside(bounds, x, z, -1.5);

const lamps = [];
const trees = [];
// The street trees of the first import, exactly as it dealt them (town frame). Other things are picked by a
// tree's place in the list, so these keep theirs: one that something now stands on stays in the list with no height.
const firstTrees = read("data/first-street-trees.json").trees;
for (const [x, z, h] of firstTrees) trees.push({ x, z, h: 0, was: h });
// First every stretch of street from the first import, seeded as it was then; after those, the stretches added since.
const stretches = [];
const span = (r) => (r.axis === "x" ? [r.minX, r.maxX] : [r.minZ, r.maxZ]);
const lineOf = (r) => (r.axis === "x" ? (r.minZ + r.maxZ) / 2 : (r.minX + r.maxX) / 2);
firstRoads.forEach((r, ri) => {
  if (r.axis) stretches.push({ r, ri, from: span(r)[0], to: span(r)[1] });
});
roads.forEach((r, i) => {
  if (!r.axis) return;
  let open = [span(r)];
  for (const o of firstRoads) {
    if (o.axis !== r.axis || Math.abs(lineOf(o) - lineOf(r)) > 2) continue;
    const [a, b] = span(o);
    open = open.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > 1)));
  }
  open.forEach(([from, to], k) => stretches.push({ r, ri: 4000 + i * 4 + k, from, to }));
});
for (const t of trees) if (!blocked(t.x, t.z, 1) && !sidewalks.some((w) => inside(w, t.x, t.z, 0.5))) t.h = t.was;
const addedStreetTrees = []; // planted last of all, so that no other tree's place in the list moves
stretches.forEach(({ r, ri, from, to }) => {
  const rnd = rng(ri * 104729 + 17);
  const mid = r.axis === "x" ? (r.minZ + r.maxZ) / 2 : (r.minX + r.maxX) / 2;
  const at = (along, off) => (r.axis === "x" ? { x: along, z: mid + off } : { x: mid + off, z: along });
  let side = ri % 2 ? 1 : -1;
  for (let d = from + 14; d < to - 8; d += 46) {
    const p = at(d, side * (r.hw + 0.65));
    if (!blocked(p.x, p.z, 0.3) && !lamps.some((l) => Math.hypot(l.x - p.x, l.z - p.z) < 16)) {
      // The arm reaches back over the road.
      const variant = r.axis === "x" ? (side > 0 ? "lamp-n" : "lamp-s") : side > 0 ? "lamp-w" : "lamp-e";
      lamps.push({ x: r1(p.x), z: r1(p.z), variant });
    }
    side = -side;
  }
  if (ri < 4000) return;
  for (const s of [-1, 1]) {
    for (let d = from + 6 + rnd() * 8; d < to - 6; d += 13 + rnd() * 9) {
      if (rnd() < 0.42) continue;
      const p = at(d, s * (r.hw + SIDEWALK + 1.3 + rnd() * 2.6));
      if (blocked(p.x, p.z, 1) || sidewalks.some((w) => inside(w, p.x, p.z, 0.5))) continue;
      addedStreetTrees.push({ x: r1(p.x), z: r1(p.z), h: r1(3.4 + rnd() * 2) });
    }
  }
});

// ------------------------------------------------------------------ backyards
// Streets listed under "backyards" in edits.json get a fenced lawn behind each home, from the back
// wall to the alley. Fences, trees and the odd shed are dealt out at random, the same way every build.
const YARD_DEPTH = 22;
const FENCE_THICK = 0.12;
const FENCES = [
  { height: 1, color: "#8f969e", variant: "chainlink" }, // low enough to hop
  { height: 1.5, color: "#7a5c40", variant: "" },
  { height: 1.5, color: "#8d8474", variant: "" },
];
const SHED_COLORS = ["#7d3b32", "#6f7a68", "#9a8468", "#5d6b7a"];
const yardProps = []; // fences and sheds, in the same shape as extraProps
const backyards = []; // { id, rect, dir }: for the map
{
  const streetsWithYards = new Set(edits.backyards ?? []);
  const runs = new Set(buildings.filter((b) => b.street && streetsWithYards.has(b.street)).map((b) => (b.row ? `r${b.run}` : b.id)));
  const lots = [];
  for (const b of buildings) {
    if (!b.porch || !runs.has(b.row ? `r${b.run}` : b.id)) continue;
    const back = OPPOSITE[b.porch];
    const alongX = back === "n" || back === "s"; // the lot's width runs along X
    const [lo, hi] = alongX ? ["minX", "maxX"] : ["minZ", "maxZ"];
    // The whole outline, wings and all, but only as wide as the home itself.
    const body = { ...bbox(buildings.filter((o) => o.n === b.n).flatMap((o) => [{ x: o.rect.minX, z: o.rect.minZ }, { x: o.rect.maxX, z: o.rect.maxZ }])), [lo]: b.rect[lo], [hi]: b.rect[hi] };
    const probe = strip(body, back, 0.2, YARD_DEPTH, 0.4);
    let room = YARD_DEPTH;
    const limit = (o, gap) => {
      if (overlap(probe, o)) room = Math.min(room, ahead(body, back, o) - gap);
    };
    for (const o of buildings) if (o.n !== b.n) limit(o.rect, 0.6);
    for (const o of porches) limit(o.rect, 0.6);
    for (const o of extraProps) limit(o.rect, 0.4);
    for (const o of [...roads, ...sidewalks, ...alleys, ...extraPaved, BANK_ZONE]) limit(o, 0.4);
    room = Math.floor(room * 10) / 10;
    if (room < 4 || !inBounds(strip(body, back, 0, room))) continue;
    lots.push({ b, back, alongX, lo, hi, body, room, from: body[lo], to: body[hi], rnd: rng(b.n * 15485863 + 5) });
  }
  // Along the row, so that each lot knows its neighbour.
  lots.sort((p, q) => p.back.localeCompare(q.back) || p.from - q.from);
  const fence = (id, rect, style) => yardProps.push({ id, kind: "fence", rect, height: style.height, color: style.color, variant: style.variant });
  /** A fence line `depthFrom`..`depthTo` out from the back wall, at one place across the lot. */
  const sideLine = (lot, at, depth) => {
    const r = strip(lot.body, lot.back, 0, depth);
    return { ...r, [lot.lo]: at - FENCE_THICK / 2, [lot.hi]: at + FENCE_THICK / 2 };
  };
  const backLine = (lot, from, to) => {
    const r = strip(lot.body, lot.back, lot.room - FENCE_THICK, lot.room);
    return { ...r, [lot.lo]: from, [lot.hi]: to };
  };
  // Three or four sheds, spread along the street.
  const roomy = lots.filter((l) => l.room >= 9 && l.to - l.from >= 4);
  const shedRnd = rng(424243);
  const shedCount = Math.min(roomy.length, 3 + Math.floor(shedRnd() * 2));
  const shedLots = new Set();
  for (let i = 0; i < shedCount; i++) {
    const span = roomy.length / shedCount;
    shedLots.add(roomy[Math.min(roomy.length - 1, Math.floor((i + 0.15 + shedRnd() * 0.7) * span))]);
  }
  lots.forEach((lot, i) => {
    const { b, rnd, room } = lot;
    lot.style = FENCES[Math.floor(rnd() * FENCES.length)];
    backyards.push({ id: `${b.id}-lawn`, rect: strip({ ...lot.body }, lot.back, 0, room) });
    const prev = lots[i - 1];
    const joined = prev && prev.back === lot.back && Math.abs(prev.to - lot.from) < 1;
    // The line shared with the neighbour before this one, or the open end of the row.
    if (rnd() < 0.7) {
      if (joined) fence(`${b.id}-fence-side`, sideLine(lot, (prev.to + lot.from) / 2, Math.min(prev.room, room)), rnd() < 0.5 ? prev.style : lot.style);
      else fence(`${b.id}-fence-side`, sideLine(lot, lot.from, room), lot.style);
    }
    const next = lots[i + 1];
    if (!(next && next.back === lot.back && Math.abs(next.from - lot.to) < 1) && rnd() < 0.7) fence(`${b.id}-fence-end`, sideLine(lot, lot.to, room), lot.style);

    // A shed in a back corner, its door toward the house.
    const width = lot.to - lot.from;
    const shedSide = rnd() < 0.5 ? 0 : 1; // which end of the lot's width
    let shed = null;
    if (shedLots.has(lot)) {
      const across = Math.min(2.6, width - 1.6);
      const r = strip(lot.body, lot.back, room - 0.7 - 2.1, room - 0.7);
      shed = { ...r, [lot.lo]: shedSide ? lot.to - 0.6 - across : lot.from + 0.6, [lot.hi]: shedSide ? lot.to - 0.6 : lot.from + 0.6 + across };
      yardProps.push({ id: `${b.id}-shed`, kind: "prop", rect: shed, height: 2.1, color: SHED_COLORS[Math.floor(rnd() * SHED_COLORS.length)], variant: turnVariant(`shed-${OPPOSITE[lot.back]}`) });
    }
    // The back fence, with a gate left open onto the alley, away from the shed.
    if (rnd() < 0.6) {
      const gate = 1.2;
      const span = width - gate - 0.6;
      const t = shed ? (shedSide ? 0.1 : 0.9) : rnd();
      const g = lot.from + 0.3 + span * t;
      if (g - lot.from > 0.4) fence(`${b.id}-fence-back1`, backLine(lot, lot.from, g), lot.style);
      if (lot.to - (g + gate) > 0.4) fence(`${b.id}-fence-back2`, backLine(lot, g + gate, lot.to), lot.style);
    }
    // A tree in about half the yards, clear of the house, the fences and the shed.
    if (rnd() < 0.55) {
      for (let k = 0; k < 6; k++) {
        const out = 3 + rnd() * Math.max(0.5, room - 4.5);
        const at = lot.from + 1.1 + rnd() * Math.max(0.2, width - 2.2);
        const r = strip(lot.body, lot.back, out, out);
        const p = lot.alongX ? { x: at, z: r.minZ } : { x: r.minX, z: at };
        if (blocked(p.x, p.z, 0.6) || (shed && inside(shed, p.x, p.z, 1)) || trees.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3)) continue;
        trees.push({ x: r1(p.x), z: r1(p.z), h: r1(3 + rnd() * 2.2) });
        break;
      }
    }
  });
}
const allProps = [...extraProps, ...yardProps];
// Hand-planted trees from edits.json.
for (const t of edits.trees ?? []) trees.push({ x: t.at[0], z: t.at[1], h: t.height ?? 5 });
// Woods: a rectangle filled with trees, taller than the street trees, about one in four an evergreen.
// They keep clear of streets, sidewalks and the yard round any house that stands among them.
for (const [wi, w] of (edits.woods ?? []).entries()) {
  const r = asRect(w.rect);
  const step = w.spacing ?? 6.5;
  const yard = w.yard ?? 5;
  const rnd = rng(wi * 15485863 + 911);
  for (let x = r.minX + step / 2; x < r.maxX; x += step) {
    for (let z = r.minZ + step / 2; z < r.maxZ; z += step) {
      const p = { x: r1(x + (rnd() - 0.5) * step * 0.8), z: r1(z + (rnd() - 0.5) * step * 0.8) };
      const pine = rnd() < 0.25;
      const h = r1(pine ? 5 + rnd() * 2.5 : 5.5 + rnd() * 3.5);
      if (blocked(p.x, p.z, 1.2) || sidewalks.some((s) => inside(s, p.x, p.z, 1))) continue;
      if (buildings.some((b) => inside(b.rect, p.x, p.z, yard)) || porches.some((q) => inside(q.rect, p.x, p.z, yard))) continue;
      if (trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 3)) continue;
      trees.push({ x: p.x, z: p.z, h, kind: pine ? "pine" : undefined });
    }
  }
}

// ------------------------------------------------------------------ car route
// Round the bank's block, keeping right: up Broad, along 6th, down Chestnut, back along 5th.
function line(name, axis, near) {
  const c = roads
    .filter((r) => r.name === name && r.axis === axis)
    .sort((a, b) => Math.hypot(near.x - (a.minX + a.maxX) / 2, near.z - (a.minZ + a.maxZ) / 2) - Math.hypot(near.x - (b.minX + b.maxX) / 2, near.z - (b.minZ + b.maxZ) / 2))[0];
  if (!c) throw new Error(`no road ${name}`);
  return axis === "x" ? (c.minZ + c.maxZ) / 2 : (c.minX + c.maxX) / 2;
}
const LANE = 1.6;
const xBroad = line("N Broad St", "z", { x: 0, z: 0 }) + LANE;
const z3rd = line("E 5th St", "x", { x: 100, z: -210 }) - LANE;
const z4th = line("E 6th St", "x", { x: 100, z: -373 }) + LANE;
const xChestnut = line("N Chestnut St", "z", { x: 200, z: -290 }) - LANE;
const CH = 3.2;
const carRoute = [
  { x: xBroad, z: z3rd - CH }, { x: xBroad, z: z4th + CH },
  { x: xBroad + CH, z: z4th }, { x: xChestnut - CH, z: z4th },
  { x: xChestnut, z: z4th + CH }, { x: xChestnut, z: z3rd - CH },
  { x: xChestnut - CH, z: z3rd }, { x: xBroad + CH, z: z3rd },
].map((p) => ({ x: r1(p.x), z: r1(p.z) }));

// ----------------------------------------------------------------- plow route
// One long closed tour of the street grid, keeping right, that the snow plows share.
// Streets that only lead off the map are left out, so a plow never has to turn round at the edge.
const TRAFFIC_ROUTES = 2;
const plowRoute = (() => {
  const nodes = []; // { x, z }
  const nodeAt = (x, z) => {
    let i = nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < 2.5);
    if (i < 0) i = nodes.push({ x, z }) - 1;
    return i;
  };
  const lines = roads
    .filter((r) => r.axis)
    .map((r) => {
      const hw = Math.min(r.maxX - r.minX, r.maxZ - r.minZ) / 2;
      return r.axis === "x"
        ? { axis: "x", perp: (r.minZ + r.maxZ) / 2, a0: r.minX + hw, a1: r.maxX - hw, on: [] }
        : { axis: "z", perp: (r.minX + r.maxX) / 2, a0: r.minZ + hw, a1: r.maxZ - hw, on: [] };
    })
    .filter((l) => l.a1 - l.a0 > 4);
  const point = (l, a) => (l.axis === "x" ? [a, l.perp] : [l.perp, a]);
  for (const [i, a] of lines.entries()) {
    for (const b of lines.slice(i + 1)) {
      if (a.axis !== b.axis) {
        const [h, v] = a.axis === "x" ? [a, b] : [b, a];
        if (v.perp < h.a0 - 4.5 || v.perp > h.a1 + 4.5 || h.perp < v.a0 - 4.5 || h.perp > v.a1 + 4.5) continue;
        const n = nodeAt(v.perp, h.perp);
        h.on.push({ n, at: v.perp });
        v.on.push({ n, at: h.perp });
      } else if (Math.abs(a.perp - b.perp) < 2 && a.a0 < b.a1 + 8 && b.a0 < a.a1 + 8) {
        // The same street carrying on under another name.
        const at = (Math.max(a.a0, b.a0) + Math.min(a.a1, b.a1)) / 2;
        const n = nodeAt(...point(a, at));
        a.on.push({ n, at });
        b.on.push({ n, at });
      }
    }
  }
  const edges = new Map(); // "u,v" -> [u, v]
  for (const l of lines) {
    // The ends of the street count as well, unless a crossing is right there.
    for (const end of [l.a0, l.a1]) if (!l.on.some((o) => Math.abs(o.at - end) < 12)) l.on.push({ n: nodeAt(...point(l, end)), at: end });
    l.on.sort((p, q) => p.at - q.at);
    for (let i = 0; i + 1 < l.on.length; i++) {
      const [u, v] = [l.on[i].n, l.on[i + 1].n];
      if (u !== v) edges.set(`${Math.min(u, v)},${Math.max(u, v)}`, [u, v]);
    }
  }
  // Drop dead ends at the edge of the map, and whatever that leaves dangling there.
  const nearEdge = (n) => !inside(bounds, n.x, n.z, -30);
  for (let changed = true; changed; ) {
    changed = false;
    const degree = new Map();
    for (const [u, v] of edges.values()) for (const n of [u, v]) degree.set(n, (degree.get(n) ?? 0) + 1);
    for (const [key, [u, v]] of edges) {
      if ((degree.get(u) === 1 && nearEdge(nodes[u])) || (degree.get(v) === 1 && nearEdge(nodes[v]))) {
        edges.delete(key);
        changed = true;
      }
    }
  }
  // Keep the part of town joined to Broad St by the bank.
  const out = new Map();
  for (const [u, v] of edges.values()) {
    out.set(u, [...(out.get(u) ?? []), v]);
    out.set(v, [...(out.get(v) ?? []), u]);
  }
  const home = { x: (BANK_ZONE.minX + BANK_ZONE.maxX) / 2, z: (BANK_ZONE.minZ + BANK_ZONE.maxZ) / 2 };
  // Not the corner the car sets out from: the first plow starts where the tour does.
  const start = [...out.keys()].filter((p) => Math.hypot(nodes[p].x - carRoute[0].x, nodes[p].z - carRoute[0].z) > 60).sort((p, q) => Math.hypot(nodes[p].x - home.x, nodes[p].z - home.z) - Math.hypot(nodes[q].x - home.x, nodes[q].z - home.z))[0];
  const reach = new Set([start]);
  for (const queue = [start]; queue.length; ) for (const v of out.get(queue.pop())) if (!reach.has(v)) reach.add(v) && queue.push(v);
  const arcs = [...edges.values()].filter(([u]) => reach.has(u)).length * 2;

  // Every lane exactly once (an Euler circuit over both directions of every street), tried from many
  // seeds; the one with the fewest turn-rounds in the middle of a street wins.
  const circuit = (seed) => {
    const rnd = rng(seed);
    const free = new Map([...reach].map((u) => [u, [...out.get(u)]]));
    const take = (at, prev) => {
      const ways = free.get(at);
      if (!ways.length) return -1;
      const ahead = ways.filter((v) => v !== prev);
      const pick = ahead.length ? ahead : ways;
      const next = pick[Math.floor(rnd() * pick.length)];
      ways.splice(ways.indexOf(next), 1);
      return next;
    };
    const loop = (from, prev) => {
      const legs = [];
      for (let at = from, next; (next = take(at, prev)) >= 0; prev = at, at = next) legs.push([at, next]);
      return legs;
    };
    let tour = loop(start, -1);
    // Splice in a loop wherever a crossing still has an undriven lane.
    for (let i = 0; i < tour.length; i++) {
      const [u, v] = tour[i];
      while (free.get(v).length) tour.splice(i + 1, 0, ...loop(v, u));
    }
    const dead = (n) => out.get(n).length === 1;
    const turns = tour.filter(([u, v], i) => tour[(i + 1) % tour.length][1] === u && !dead(v)).length;
    return { tour, turns };
  };
  let best = null;
  const others = [];
  for (let seed = 1; seed <= 400 && (!best || best.turns > 0); seed++) {
    const c = circuit(seed * 1996);
    if (!best || c.turns < best.turns) {
      if (best) others.push(best);
      best = c;
    } else others.push(c);
  }
  const LANE_OUT = 1.6;
  const CUT = 3.4;
  const points = (tour) => {
    const pts = [];
    tour.forEach(([u, v], i) => {
      const [a, b] = [nodes[u], nodes[v]];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const [dx, dz] = [(b.x - a.x) / len, (b.z - a.z) / len];
      const c = Math.min(CUT, len * 0.4);
      const lane = (t) => ({ x: a.x + dx * t - dz * LANE_OUT, z: a.z + dz * t + dx * LANE_OUT });
      const [pu] = tour[(i + tour.length - 1) % tour.length];
      const [, nv] = tour[(i + 1) % tour.length];
      const straight = (p, q, r) => Math.abs((q.x - p.x) * (r.z - q.z) - (q.z - p.z) * (r.x - q.x)) < 0.5 && (q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z) > 0;
      // Straight through a crossing needs no points of its own.
      if (!straight(nodes[pu], a, b)) pts.push(lane(c));
      if (!straight(a, b, nodes[nv])) pts.push(lane(len - c));
    });
    return pts;
  };
  const { tour } = best;
  const pts = points(tour);
  // Other traffic drives the same lanes in a different order, so it turns off where a plow goes
  // straight on instead of following it all day: the next-best circuits.
  const traffic = others.sort((p, q) => p.turns - q.turns).slice(0, TRAFFIC_ROUTES).map((c) => ({ pts: points(c.tour), turns: c.turns }));
  return { pts, traffic, nodes: reach.size, lanes: arcs, legs: tour.length, turnRounds: best.turns, meters: Math.round(pts.reduce((sum, p, i) => sum + Math.hypot(p.x - pts[(i + 1) % pts.length].x, p.z - pts[(i + 1) % pts.length].z), 0)) };
})();

// --------------------------------------------------------------------- output
// Everything is turned into the game frame on the way out.
const rr = (r) => {
  const t = turnRect(r);
  return [r1(t.minX), r1(t.maxX), r1(t.minZ), r1(t.maxZ)];
};
for (const p of addedStreetTrees) if (!trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 5)) trees.push(p);
// Railway tracks: centre lines cut into short straight pieces, for the renderer only. Nothing collides with them.
const rails = [];
for (const w of streets.ways) {
  if (w.railway !== "rail" && w.railway !== "disused") continue;
  const pts = w.pts.map(([la, lo]) => toGame(la, lo));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 30));
    for (let k = 0; k < n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
      const q = { x: a.x + ((b.x - a.x) * (k + 1)) / n, z: a.z + ((b.z - a.z) * (k + 1)) / n };
      if (inside(bounds, p.x, p.z, -1) && inside(bounds, q.x, q.z, -1)) rails.push([p, q]);
    }
  }
}
const pp = (p) => {
  const t = turnPoint(p);
  return { x: r1(t.x), z: r1(t.z) };
};
const out = {
  bounds: (([minX, maxX, minZ, maxZ]) => ({ minX: Math.floor(minX), maxX: Math.ceil(maxX), minZ: Math.floor(minZ), maxZ: Math.ceil(maxZ) }))(rr(bounds)),
  // -Z in the game frame points across Broad St, a quarter turn left of "up Broad".
  gridBearing: (BEARING + 270) % 360,
  roads: roads.map((r) => [...rr(r), r.name ?? ""]),
  alleys: alleys.map((r) => [...rr(r), r.name ?? ""]),
  sidewalks: sidewalks.map(rr),
  buildings: buildings.map((b) => [b.id, b.kind, ...rr(b.rect), r1(b.h), b.color, turnVariant(b.variant), b.label ?? "", b.address ?? ""]),
  porches: porches.map((p) => [p.id, ...rr(p.rect), turnVariant(`porch-${p.raised ? "hi-" : ""}${p.dir}`), p.address ?? ""]),
  // Centimeters again: a stair tread is a third of a meter.
  terrain: terrain.map((t) => {
    const q = turnRect(t.rect);
    return [t.id, ...[q.minX, q.maxX, q.minZ, q.maxZ].map((v) => Math.round(v * 100) / 100), t.height, t.variant];
  }),
  lamps: lamps.map((l) => [pp(l).x, pp(l).z, turnVariant(l.variant)]),
  trees: trees.map((t) => (t.kind ? [pp(t).x, pp(t).z, t.h, t.kind] : [pp(t).x, pp(t).z, t.h])),
  paved: extraPaved.map((p) => [...rr(p), p.color]),
  rails: rails.map(([a, b]) => [pp(a), pp(b)]).map(([a, b]) => [a.x, a.z, b.x, b.z]),
  lines: (edits.lines ?? []).map(([x1, z1, x2, z2]) => [pp({ x: x1, z: z1 }), pp({ x: x2, z: z2 })]).map(([a, b]) => [a.x, a.z, b.x, b.z]),
  // Props keep centimeters: a fence is only a hand's width thick.
  props: allProps.map((p) => {
    const t = turnRect(p.rect);
    return [p.id, p.kind ?? "prop", ...[t.minX, t.maxX, t.minZ, t.maxZ].map((v) => Math.round(v * 100) / 100), p.base ?? 0, p.height, p.color ?? "#888888", p.variant ?? ""];
  }),
  spotlights: (edits.spotlights ?? []).map((s) => {
    const at = turnPoint({ x: s.at[0], z: s.at[1] });
    const aim = turnPoint({ x: s.aim[0], z: s.aim[1] });
    return [s.id, ...[at.x, at.z, aim.x, aim.z].map((v) => Math.round(v * 100) / 100), s.height ?? 8];
  }),
  carRoute: carRoute.map(pp),
  plowRoute: plowRoute.pts.map(pp),
  trafficRoutes: plowRoute.traffic.map((r) => r.pts.map(pp)),
};
const ts = `// GENERATED by tools/neighborhood/build.mjs. Do not edit by hand: change
// tools/neighborhood/edits.json and run the script again.
//
// Streets: (c) OpenStreetMap contributors, ODbL 1.0.
// Buildings: Overture Maps Foundation (Esri Community Maps CC BY 4.0, Microsoft ML Buildings and OpenStreetMap ODbL 1.0, USGS Lidar).

type R = [minX: number, maxX: number, minZ: number, maxZ: number];
export interface GeneratedTown {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  gridBearing: number;
  roads: [...R, name: string][];
  alleys: [...R, name: string][];
  sidewalks: R[];
  buildings: [id: string, kind: string, ...R, height: number, color: string, variant: string, label: string, address: string][];
  porches: [id: string, ...R, variant: string, address: string][];
  terrain: [id: string, ...R, height: number, variant: string][];
  lamps: [x: number, z: number, variant: string][];
  trees: [x: number, z: number, height: number, kind?: string][];
  paved: [...R, color: string][];
  rails: [x1: number, z1: number, x2: number, z2: number][];
  lines: [x1: number, z1: number, x2: number, z2: number][];
  props: [id: string, kind: string, ...R, base: number, height: number, color: string, variant: string][];
  spotlights: [id: string, x: number, z: number, aimX: number, aimZ: number, height: number][];
  carRoute: { x: number; z: number }[];
  plowRoute: { x: number; z: number }[];
  trafficRoutes: { x: number; z: number }[][];
}

export const lansdaleGenerated = JSON.parse(${JSON.stringify(JSON.stringify(out))}) as GeneratedTown;
`;
writeFileSync(join(root, "packages/world/src/lansdaleGenerated.ts"), ts);

// ------------------------------------------------------------------------ map
{
  const pad = 10;
  const w = bounds.maxX - bounds.minX + pad * 2;
  const h = bounds.maxZ - bounds.minZ + pad * 2;
  const X = (x) => r1(x - bounds.minX + pad);
  const Z = (z) => r1(z - bounds.minZ + pad);
  const R = (r, fill, extra = "") => `<rect x="${X(r.minX)}" y="${Z(r.minZ)}" width="${r1(r.maxX - r.minX)}" height="${r1(r.maxZ - r.minZ)}" fill="${fill}"${extra}/>`;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="system-ui,sans-serif">`, `<rect width="${w}" height="${h}" fill="#f3f6f9"/>`];
  for (const s of sidewalks) parts.push(R(s, "#c9ced4"));
  for (const a of alleys) parts.push(R(a, "#a39d94"));
  for (const r of roads) parts.push(R(r, "#6b7078"));
  for (const p of extraPaved) parts.push(R(p, p.color));
  for (const y of backyards) parts.push(R(y.rect, "#dfe9df"));
  for (const p of yardProps) if (p.kind !== "fence") parts.push(R(p.rect, p.color, ' stroke="#333" stroke-width="0.15"'));
  for (const p of allProps) if (p.kind === "fence") parts.push(R({ minX: p.rect.minX - 0.2, maxX: p.rect.maxX + 0.2, minZ: p.rect.minZ - 0.2, maxZ: p.rect.maxZ + 0.2 }, "#444"));
  for (const [a, b] of rails) parts.push(`<line x1="${X(a.x)}" y1="${Z(a.z)}" x2="${X(b.x)}" y2="${Z(b.z)}" stroke="#4a4d52" stroke-width="1.4"/>`);
  for (const t of trees) if (t.h) parts.push(`<circle cx="${X(t.x)}" cy="${Z(t.z)}" r="1.2" fill="#8aa08a"/>`);
  for (const t of terrain) parts.push(R(t.rect, t.variant === "stair" ? "#bdb8ae" : "#e6ebf0"));
  for (const p of porches) parts.push(R(p.rect, "#ddd8cc", ' stroke="#777" stroke-width="0.15"'));
  for (const b of buildings) parts.push(R(b.rect, b.color, ' stroke="#333" stroke-width="0.25"'));
  parts.push(R({ ...bankBB, minX: bankBB.maxX - 11.5 }, "#7b3f33", ' stroke="#d22" stroke-width="0.8"'));
  parts.push(R({ ...bankBB, minX: bankBB.maxX + 2, maxX: bankBB.maxX + 20 }, "#4b4f55"));
  parts.push(`<text x="${X(bankBB.maxX - 5.7)}" y="${Z((bankBB.minZ + bankBB.maxZ) / 2)}" font-size="4" text-anchor="middle" fill="#fff" font-weight="700" transform="rotate(-90 ${X(bankBB.maxX - 5.7)} ${Z((bankBB.minZ + bankBB.maxZ) / 2)})">BANK</text>`);
  for (const b of buildings) {
    if (!b.n || b.id.includes(".")) continue;
    const cx = (b.rect.minX + b.rect.maxX) / 2;
    const cz = (b.rect.minZ + b.rect.maxZ) / 2;
    const size = Math.max(1.6, Math.min(3.2, (b.rect.maxX - b.rect.minX) / 3.2));
    // The house number where there is one; otherwise the map's own number, in grey with a #.
    const house = b.address ? b.address.split(" ")[0] : "";
    parts.push(`<text x="${X(cx)}" y="${Z(cz) + size * 0.35}" font-size="${r1(house ? size : size * 0.8)}" text-anchor="middle" fill="${house ? "#111" : "#777"}">${house || "#" + b.n}</text>`);
  }
  const named = new Map();
  for (const r of roads) {
    if (!r.name || !r.axis) continue;
    const len = Math.max(r.maxX - r.minX, r.maxZ - r.minZ);
    if (len < 60) continue;
    for (let d = 45; d < len; d += 170) {
      const x = r.axis === "x" ? r.minX + d : (r.minX + r.maxX) / 2;
      const z = r.axis === "x" ? (r.minZ + r.maxZ) / 2 : r.minZ + d;
      const key = `${r.name}:${Math.round(x / 120)}:${Math.round(z / 120)}`;
      if (named.has(key)) continue;
      named.set(key, 1);
      const rot = r.axis === "z" ? ` transform="rotate(-90 ${X(x)} ${Z(z)})"` : "";
      parts.push(`<text x="${X(x)}" y="${Z(z) + 1.4}" font-size="4" text-anchor="middle" fill="#fff" font-weight="600"${rot}>${r.name}</text>`);
    }
  }
  parts.push(`<polygon points="${plowRoute.pts.map((p) => `${X(p.x)},${Z(p.z)}`).join(" ")}" fill="none" stroke="#e08a1e" stroke-width="0.5" opacity="0.8"/>`);
  parts.push("</svg>");
  writeFileSync(join(root, "docs/neighborhood-map.svg"), parts.join("\n"));
}

console.log(
  JSON.stringify({ shear: +SHEAR.toFixed(4), turn: { x: r1(TURN.x), z: r1(TURN.z) }, offset: { x: r1(OFF.x), z: r1(OFF.z) }, bounds, roads: roads.length, alleys: alleys.length, sidewalks: sidewalks.length, footprints: footprints.length, boxes: buildings.length, homes: buildings.filter((b) => b.porch).length, rowHomes: buildings.filter((b) => b.porch && b.row).length, twins, brickTwins, porches: porches.length, raised: porches.filter((p) => p.raised).length, lamps: lamps.length, trees: trees.length, backyards: backyards.length, yardFences: yardProps.filter((p) => p.kind === "fence").length, sheds: yardProps.filter((p) => p.kind !== "fence").length, carRoute, plowRoute: { ...plowRoute, pts: plowRoute.pts.length, traffic: plowRoute.traffic.map((r) => ({ pts: r.pts.length, turnRounds: r.turns })) }, bytes: ts.length }),
);
if (process.argv[2] === "--near") {
  // node build.mjs --near minX maxX minZ maxZ  (map coordinates): what is generated there.
  const [minX, maxX, minZ, maxZ] = process.argv.slice(3).map(Number);
  const q = { minX, maxX, minZ, maxZ };
  for (const b of buildings) if (overlap(b.rect, q)) console.log(b.id, b.kind, rrMap(b.rect).join(" "), b.address ?? "");
  for (const r of roads) if (overlap(r, q)) console.log("road", r.name ?? "", rrMap(r).join(" "));
  for (const r of alleys) if (overlap(r, q)) console.log("alley", rrMap(r).join(" "));
}
function rrMap(r) {
  return [r.minX, r.maxX, r.minZ, r.maxZ].map((v) => Math.round(v));
}

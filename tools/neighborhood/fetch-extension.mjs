// Downloads the map data for ground added to the neighbourhood after the first
// import: west of Broad St to Cannon Ave, and north of 7th St to 8th St.
//
//   pip install overturemaps
//   overturemaps download --bbox=-75.2940,40.2340,-75.2650,40.2545 -f geojson --type=building -o /tmp/buildings.geojson
//   overturemaps download --bbox=-75.2940,40.2340,-75.2650,40.2545 -f geojson --type=address  -o /tmp/addresses.geojson
//   node tools/neighborhood/fetch-extension.mjs /tmp/buildings.geojson /tmp/addresses.geojson
//
// Writes data/streets-ext.json, data/buildings-ext.json and data/addresses-ext.json.
// The first import (data/streets.json, buildings.json, addresses.json) is never
// touched: building numbers depend on it. Anything those files already hold is
// left out of the -ext files, so the two sets can simply be added together.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const data = (name) => join(here, "data", name);
const [buildingsFile, addressesFile] = process.argv.slice(2);
if (!buildingsFile || !addressesFile) {
  console.error("usage: node fetch-extension.mjs buildings.geojson addresses.geojson");
  process.exit(1);
}
const BBOX = { south: 40.234, west: -75.294, north: 40.2545, east: -75.265 };
const today = new Date().toISOString().slice(0, 10);
const r7 = (v) => Math.round(v * 1e7) / 1e7;

// ------------------------------------------------------------------ buildings
const oldBuildings = read(data("buildings.json")).buildings.map((b) => {
  const la = b.ring.map((p) => p[0]);
  const lo = b.ring.map((p) => p[1]);
  return [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
});
const buildings = [];
for (const f of read(buildingsFile).features) {
  const g = f.geometry;
  const outer = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" ? g.coordinates[0][0] : null;
  if (!outer) continue;
  const ring = outer.map(([lo, la]) => [r7(la), r7(lo)]);
  const cla = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const clo = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (oldBuildings.some(([a, b, c, d]) => cla >= a && cla <= b && clo >= c && clo <= d)) continue;
  const src = [...new Set((f.properties.sources ?? []).map((s) => s.dataset))].sort().join("+");
  buildings.push({ h: Math.round((f.properties.height ?? 5) * 10) / 10, src, ring });
}
writeFileSync(
  data("buildings-ext.json"),
  JSON.stringify({ source: `Overture Maps Foundation buildings theme (Esri Community Maps CC BY 4.0; Microsoft ML Buildings and OpenStreetMap ODbL 1.0; USGS Lidar), downloaded ${today}`, buildings }),
);

// ------------------------------------------------------------------ addresses
const oldAddresses = new Set(read(data("addresses.json")).addresses.map(([n, s]) => `${n}|${s}`));
const addresses = [];
for (const f of read(addressesFile).features) {
  const { number, street } = f.properties;
  if (!number || !street || oldAddresses.has(`${number}|${street}`)) continue;
  const [lo, la] = f.geometry.coordinates;
  addresses.push([number, street, r7(la), r7(lo)]);
}
writeFileSync(
  data("addresses-ext.json"),
  JSON.stringify({ source: `Overture Maps Foundation addresses theme, from the US DOT National Address Database (public domain), downloaded ${today}`, addresses }),
);

// -------------------------------------------------------------------- streets
const box = `(${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east})`;
const query = `[out:json][timeout:90];(way["highway"]${box};way["railway"]${box};way["leisure"~"^(pitch|park|playground|swimming_pool|garden|bleachers)$"]${box};way["amenity"~"^(school|place_of_worship)$"]${box};);out tags geom;`;
const res = await fetch("https://overpass-api.de/api/interpreter", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "map-data-client/1.0" },
  body: "data=" + encodeURIComponent(query),
});
if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
const old = read(data("streets.json"));
const oldWays = new Set(old.ways.map((w) => w.id));
const areaKey = (a) => `${a.kind}|${a.pts[0][0].toFixed(5)}|${a.pts[0][1].toFixed(5)}`;
const oldAreas = new Set(old.areas.map(areaKey));
const ways = [];
const areas = [];
for (const e of (await res.json()).elements) {
  const t = e.tags ?? {};
  const pts = e.geometry.map((p) => [p.lat, p.lon]);
  if (t.highway || t.railway) {
    if (oldWays.has(e.id)) continue;
    const w = { id: e.id, pts };
    for (const k of ["highway", "railway", "name", "service", "oneway", "footway"]) if (t[k]) w[k] = t[k];
    ways.push(w);
  } else {
    const a = { kind: t.leisure ?? t.amenity, name: t.name ?? "", pts };
    if (!oldAreas.has(areaKey(a))) areas.push(a);
  }
}
writeFileSync(data("streets-ext.json"), JSON.stringify({ source: `OpenStreetMap contributors, ODbL 1.0, via Overpass API, ${today}`, ways, areas }));
console.log({ buildings: buildings.length, addresses: addresses.length, ways: ways.length, areas: areas.length });

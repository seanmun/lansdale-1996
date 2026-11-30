# Neighbourhood importer

Builds the `lansdale` world (Broad St, Main St, Lansdale Ave, 7th St) from open map data.

```
node tools/neighborhood/build.mjs
```

| File | What it is |
|---|---|
| `data/streets.json` | Streets from OpenStreetMap (Overpass API), fetched 2026-11-29 |
| `data/buildings.json` | Building outlines and heights from Overture Maps, fetched 2026-11-29 |
| `data/addresses.json` | Street addresses from the National Address Database (public domain) via Overture Maps, fetched 2026-11-29 |
| `edits.json` | Hand corrections toward 1996, applied on every build |
| `build.mjs` | Turns the above into `packages/world/src/lansdaleGenerated.ts` and `docs/neighborhood-map.svg` |

The data shows the town as it is today. Everything that should differ in 1996 goes in `edits.json`, never in the generated file.

## edits.json

The map and the game show each building's real house number where the address data has one (847 of 1,027 buildings). The rest, mostly garages and sheds, show the importer's own number in grey with a `#`. Edits use the importer's id (`#412` is `b0412`); to find the id for an address, search `lansdaleGenerated.ts` for it, e.g. `27 Fairview Ave`. `set` also accepts `"address"`.

```json
{
  "remove": ["b0412"],
  "set": { "b0007": { "color": "#7b3f33", "height": 9, "kind": "building", "label": "WOOLWORTH" } },
  "add": [{ "id": "gas-station", "footprint": [120, 140, 30, 42], "height": 4, "kind": "building", "color": "#d9d9d4", "label": "SUNOCO" }]
}
```

`footprint` is `[minX, maxX, minZ, maxZ]` in game meters. `kind` is `house` (pitched roof) or `building` (flat roof). Numbers do not change when a building is removed.

## How the town is fitted to the game

The game collides with axis-aligned boxes, so the town's grid is turned to match the game's axes. The numbered streets are about a degree off square to Broad, so a slight shear (under 2%) straightens them.

The bank stood on the corner of N Broad St and E 5th St. The hand-built bank keeps its own coordinates, and the town is turned and shifted so the long building on the north-east corner of that crossing lies under it: +X runs up Broad St (compass bearing 37 degrees), +Z runs toward Lansdale Ave, Broad St passes just north of the bank and E 5th St passes its west end. The map and the in-game minimap are drawn with Broad St running up the left side.

Streets that follow the grid become long rectangles; the few that do not become a staircase of small squares. An L-shaped building becomes up to five boxes.

## Licences

Streets: (c) OpenStreetMap contributors, ODbL 1.0. Buildings: Overture Maps Foundation, combining Esri Community Maps (CC BY 4.0), Microsoft ML Buildings and OpenStreetMap (ODbL 1.0) and USGS Lidar.

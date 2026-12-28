# Neighbourhood importer

Builds the `lansdale` world (Cannon Ave, Main St, Lansdale Ave, 8th St) from open map data.

```
node tools/neighborhood/build.mjs
```

| File | What it is |
|---|---|
| `data/streets.json` | Streets from OpenStreetMap (Overpass API), fetched 2026-11-29 |
| `data/buildings.json` | Building outlines and heights from Overture Maps, fetched 2026-11-29 |
| `data/addresses.json` | Street addresses from the National Address Database (public domain) via Overture Maps, fetched 2026-11-29 |
| `data/*-ext.json` | The same three kinds of data for the ground added later: west of Broad St to Cannon Ave and north of 7th St to 8th St, fetched 2026-12-27 with `fetch-extension.mjs` |
| `data/first-street-trees.json` | The street trees of the first import, frozen so that no tree's number moves |
| `edits.json` | Hand corrections toward 1996, applied on every build |
| `build.mjs` | Turns the above into `packages/world/src/lansdaleGenerated.ts` and `docs/neighborhood-map.svg` |

The first import covered Broad St to Lansdale Ave and Main St to 7th St. Its three data files are never re-downloaded: building numbers, street order, lamps and street trees all follow from them, and hand-built houses refer to those numbers. Ground added since is numbered after it (`b1029` onward), so nothing in the first import moves. Railway tracks are drawn from the street data (`rails` in the generated file) but nothing collides with them, so they can be walked across anywhere.

The data shows the town as it is today. Everything that should differ in 1996 goes in `edits.json`, never in the generated file.

## edits.json

The map and the game show each building's real house number where the address data has one (most houses). The rest, mostly garages and sheds, show the importer's own number in grey with a `#`. Edits use the importer's id (`#412` is `b0412`); to find the id for an address, search `lansdaleGenerated.ts` for it, e.g. `27 Fairview Ave`. `set` also accepts `"address"`.

```json
{
  "remove": ["b0412"],
  "set": { "b0007": { "color": "#7b3f33", "height": 9, "kind": "building", "label": "WOOLWORTH" } },
  "add": [{ "id": "gas-station", "footprint": [120, 140, 30, 42], "height": 4, "kind": "building", "color": "#d9d9d4", "label": "SUNOCO" }]
}
```

`footprint` and every other position in this file is `[minX, maxX, minZ, maxZ]` in **map coordinates**: meters, x to the right and z downward as on `docs/neighborhood-map.svg`. `node tools/neighborhood/build.mjs --near minX maxX minZ maxZ` lists the buildings, streets and alleys in a rectangle with their map coordinates. `kind` is `house` (pitched roof) or `building` (flat roof). Numbers do not change when a building is removed. An added `house` with `"front"` (`n`, `s`, `e` or `w`) gets a porch on that side; `"address"` names it.

Row homes (three or more houses sharing walls) are brick, one shade per run. Half the twins are brick too; the other half, like detached houses, get siding. `"color"` in `set` overrides either.

Every house gets a front porch on its street side, up to 2.2 m deep and cut short where the sidewalk or a neighbour is closer. If the street side has no room, the porch goes on a wing in front or on another side, and the front door moves with it. `"porch": false` in `set` leaves a house without one. `"front": "n"`, `"s"`, `"e"` or `"w"` (map directions) in `set` says which side is the street side when the importer picks the wrong street, as it can on a corner.

Row homes and twins stand on a small hill: the front lawn climbs a meter from the sidewalk to the house, with concrete steps cut into the bank, a walk across the lawn, and the porch up two more treads at 1.75 m. Every rise is a quarter meter, low enough to walk up without jumping. An attached home with under about 3.2 m of front yard keeps its porch on the ground. `"raised": true` in `set` gives a detached house the same hill and raised porch. Rows of three or more also get a flat parapet roof and a bay window upstairs.

`"backyards": ["Fairview Ave"]` lists streets whose homes get a backyard: lawn from the back wall to the alley (or whatever stands closer), with fences, trees and three or four sheds dealt out at random, the same on every build. Wood fences are 1.5 m; chain link is 1 m, low enough to jump. A back fence always has a gate gap onto the alley.

The build also lays out the snow plows' route: one closed tour that drives every lane of the street grid once, keeping right (about 44 km). Streets that only lead off the map are left out. It is drawn in orange on the map, and the three plows start a third of the way round from each other.

Other keys, used for the pool and park at E 4th St and Edgewood Ave:

| Key | What it does |
|---|---|
| `clear` | Rectangles in which generated buildings and alleys are dropped |
| `paved` | Flat coloured ground with no snow: lots, courts, a pool. Later entries lie on top of earlier ones |
| `lines` | Painted ground lines, `[x1, z1, x2, z2]` |
| `spotlights` | A floodlight on a pole: `at` is the pole, `aim` the spot on the ground it lights |
| `props` | Solid boxes: `kind` is `fence` or `prop`, `base` lifts one off the ground (a backboard), `"variant": "chainlink"` makes a fence see-through, `"variant": "bush"` draws a snow-capped bush |
| `trees` | Hand-planted trees: `at` is `[x, z]`, `height` in metres |
| `removeStreets` | Street names (short form, e.g. `Williamson Ct`) left out altogether: laid out since 1996 |
| `woods` | Rectangles filled with trees, about one in four an evergreen. `spacing` is metres between trees (6.5), `yard` the clearing kept round any house inside (5) |

## How the town is fitted to the game

The game collides with axis-aligned boxes, so the town's grid is turned to match the game's axes. The numbered streets are about a degree off square to Broad, so a slight shear (under 2%) straightens them.

The bank stood on the corner of N Broad St and E 5th St. The hand-built bank keeps its own coordinates, and the town is turned and shifted so the long building on the north-east corner of that crossing lies under it: +X runs up Broad St (compass bearing 37 degrees), +Z runs toward Lansdale Ave, Broad St passes just north of the bank and E 5th St passes its west end. The map and the in-game minimap are drawn with Broad St running up the left side.

Streets that follow the grid become long rectangles; the few that do not become a staircase of small squares. An L-shaped building becomes up to five boxes.

## Licences

Streets: (c) OpenStreetMap contributors, ODbL 1.0. Buildings: Overture Maps Foundation, combining Esri Community Maps (CC BY 4.0), Microsoft ML Buildings and OpenStreetMap (ODbL 1.0) and USGS Lidar.

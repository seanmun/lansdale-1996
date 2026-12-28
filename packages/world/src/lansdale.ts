import { fairviewField, pileHeight } from "@lansdale/shared";
import { backyards } from "./backyards";
import { frontWalks } from "./frontWalks";
import { fourthWalk } from "./fourthWinter";
import { campus } from "./stStans";
import { parkedCars, parkingLanes } from "./parking";
import { poolLotBanks, poolRink, poolRinkBoxes } from "./poolRink";
import type { HuntGround, PavedRect, Rect, RoadRect, WorldBox, WorldManifest } from "@lansdale/shared";
import { lansdaleGenerated as town } from "./lansdaleGenerated";
import { pncBlock } from "./pncBlock";
import { fairviewRow } from "./fairview";
import { poolPig } from "./pool";
import { homes } from "./homes";
import { JASON_ENTRY, secretGarden } from "./fourth";
import { hideouts } from "./hideouts";
import { TOM_HOUSE, tomsHouse } from "./tomsHouse";
import { DELI, deli } from "./deli";
import { SONS, sonsOfItaly } from "./sonsOfItaly";
import { TWIN, twin } from "./twin";
import { POOL_HOUSE, poolHouse } from "./poolHouse";
import { POOL_GARAGE, SNACK_STAND, poolGarage, snackStand } from "./poolGrounds";
import { lawnFigures } from "./christmas";

/**
 * The neighbourhood: Broad St, Main St, Lansdale Ave and 7th St, with the bank
 * at the origin.
 *
 * Streets and building outlines are generated from open map data as it is
 * today (see tools/neighborhood); corrections toward 1996 go in
 * tools/neighborhood/edits.json. The bank, its parking lot and what stands in
 * the lot are the hand-built pieces from the `pnc-block` world, in the same
 * coordinates.
 *
 * The bank is on the corner of N Broad St and E 5th St, side-on to Broad. In
 * the game's axes that puts Broad St along X just north of the bank (where the
 * sketch wrote "W 3rd St") and E 5th St along Z at its west end (where the
 * sketch wrote "S Broad St"). +X runs up Broad (compass bearing 37 degrees)
 * and +Z runs out toward Lansdale Ave.
 */

const rect = ([minX, maxX, minZ, maxZ]: readonly [number, number, number, number]): Rect => ({ minX, maxX, minZ, maxZ });

function box(id: string, kind: WorldBox["kind"], r: Rect, height: number, extra: Partial<WorldBox> = {}): WorldBox {
  return {
    id,
    kind,
    x: (r.minX + r.maxX) / 2,
    y: height / 2,
    z: (r.minZ + r.maxZ) / 2,
    hx: (r.maxX - r.minX) / 2,
    hy: height / 2,
    hz: (r.maxZ - r.minZ) / 2,
    ...extra,
  };
}

// Hand-built: the bank, the lot's snow heaps, hockey nets, hedge and lamps.
const HAND_BUILT = /^(bank|lot-|hockey-net|lamp-lot)/;
const bankBoxes = pncBlock.boxes.filter((b) => HAND_BUILT.test(b.id));

// The two halves share a party wall and a central flight of stairs.
function fourthStreet(id: string, minX: number, maxX: number, minZ: number, maxZ: number) {
  if (id === "b0418") return { minX: -113.8, maxX, minZ, maxZ: 50 };
  if (id === "b0419") return { minX, maxX, minZ: 50, maxZ };
  if (id === "b0418-porch") return { minX: -116, maxX: -113.8, minZ, maxZ: 50 };
  if (id === "b0419-porch") return { minX, maxX, minZ: 50, maxZ };
  return { minX, maxX, minZ, maxZ };
}
const buildings = town.buildings.map(([id, kind, minX, maxX, minZ, maxZ, height, color, variant, label, address]) =>
  // The smaller brick building seen from 27 Fairview in 1996. Keep its street face fixed.
  id === "b0268" ? box(id, "house", {minX:36.7,maxX:44.7,minZ:43.85,maxZ:54.25},5.65,
    {color:"#6f4034",variant:"stoop-e",address:"268 Fairview Ave"}) :
  box(id, kind as WorldBox["kind"], fourthStreet(id, minX, maxX, minZ, maxZ), height, { color, variant, ...(label ? { label } : {}), ...(address ? { address } : {}) }),
);
// Front porches: the box is the deck. The renderer adds posts, rails and a roof. A detached
// house has a low deck to step onto; a row home's ("porch-hi") is up the stairs from its banked yard.
const PORCH_DECK = 0.3;
const PORCH_DECK_RAISED = 1.75;
const porches = town.porches.map(([id, minX, maxX, minZ, maxZ, variant, address]) =>
  id === "b0268-porch" ? box(id,"prop",{minX:44.7,maxX:45.65,minZ:47.4,maxZ:50.7},0.32,
    {variant:"porch-e",color:"#95897c",address:"268 Fairview Ave"}) :
  box(id, "prop", fourthStreet(id, minX, maxX, minZ, maxZ), variant.startsWith("porch-hi") ? PORCH_DECK_RAISED : PORCH_DECK, { variant, ...(address ? { address } : {}) }),
);
porches.push(box("b0268-tread","prop",{minX:45.65,maxX:46,minZ:47.4,maxZ:50.7},0.16,{color:"#ada292"}));
// Banked front yards ("yard": drawn as part of the snow) and the stairs from the lawn to the porch.
// Each rise is low enough to walk up.
const terrain = town.terrain.filter(([id]) => !/^b041[89]-(step|walk|stair)/.test(id)).map(([id, minX, maxX, minZ, maxZ, height, variant]) =>
  box(id, "prop", { minX, maxX, minZ, maxZ }, height, { variant, color: variant === "stair" ? "#d8d4ca" : "#f7fafd" }),
);
function samPart(id: string, minX: number, maxX: number, minZ: number, maxZ: number, height: number, variant = "sam-part") {
  terrain.push(box("sam-" + id, "prop", { minX, maxX, minZ, maxZ }, height, { variant, color: "#c7bfb2" }));
}
samPart("enclosure", -116, -113.8, 44.7, 50, 4.64);
samPart("neighbor", -116, -113.8, 51.9, 55.2, 4.64);
for (let i = 0; i < 5; i++) {
  const x = -116 - i * 0.3;
  samPart("stair" + i, x - 0.3, x, 48.25, 51.75, 1.75 - i * 0.15, "stair");
}
samPart("path", -118.38, -117.5, 48.45, 51.55, 1.01, "stair");
for (let i = 0; i < 3; i++) {
  const x = -118.38 - i * 0.8;
  samPart("step" + i, x - 0.8, x, 48.45, 51.55, 0.75 - i * 0.25, "stair");
}
const lamps = town.lamps.map(([x, z, variant], i) =>
  box(`lamp-${i + 1}`, "prop", { minX: x - 0.11, maxX: x + 0.11, minZ: z - 0.11, maxZ: z + 0.11 }, 6.5, { variant }),
);
const trees = town.trees.map(([x, z, height, kind], i) =>
  box(`tree-${i + 1}`, "tree", { minX: x - 0.3, maxX: x + 0.3, minZ: z - 0.3, maxZ: z + 0.3 }, height, { variant: kind ?? "bare" }),
// A tree with no height is one the map has since built over; it only holds its number.
).filter((_, i) => town.trees[i]![2] > 0);

// Hand-placed props (fences, hoops) from tools/neighborhood/edits.json.
const props = town.props.map(([id, kind, minX, maxX, minZ, maxZ, base, height, color, variant]) => ({
  ...box(id, kind as WorldBox["kind"], { minX, maxX, minZ, maxZ }, height, { color, ...(variant ? { variant } : {}) }),
  y: base + height / 2,
}));

// Floodlights on poles. The variant carries the point on the ground each one is aimed at.
const spotlights = town.spotlights.map(([id, x, z, aimX, aimZ, height]) =>
  box(id, "prop", { minX: x - 0.11, maxX: x + 0.11, minZ: z - 0.11, maxZ: z + 0.11 }, height, { variant: `lamp-spot:${aimX},${aimZ}` }),
);

// Tom's house is built by hand in place of its generated outline and porch.
const tomOutline = buildings.find((b) => b.address === TOM_HOUSE.address);
const tom = tomOutline ? tomsHouse(tomOutline) : null;
const notTom = (b: WorldBox) => !tom || b.address !== TOM_HOUSE.address;

// So is Giuliano's Deli. The map data faced it the wrong way, so the yard and steps made for it go too.
const deliOutline = buildings.find((b) => b.address === DELI.outline);
const giulianos = deliOutline ? deli(deliOutline) : null;
const notDeli = (b: WorldBox) => !giulianos || !(b.id === deliOutline!.id || b.id.startsWith(`${deliOutline!.id}-`));
// And the Sons of Italy hall on W 5th St at Kenilworth Ave, whose outline comes in three pieces.
const sonsOutline = buildings.find((b) => b.address === SONS.outline);
const sons = sonsOutline ? sonsOfItaly(sonsOutline) : null;
const notSons = (b: WorldBox) => !sons || !(b.id === sonsOutline!.id || b.id.startsWith(`${sonsOutline!.id}-`) || b.id.startsWith(`${sonsOutline!.id}.`));

// And 122 and 124 E 4th St, the brick twin with the porch all the way round. Its lawn is level, so
// the banked yards, steps and porches made for the two halves go too.
const twinHalves = TWIN.addresses.map((a) => buildings.find((b) => b.address === a));
const twins = twinHalves[0] && twinHalves[1] ? twin(twinHalves[0], twinHalves[1]) : null;
const TWIN_MADE = /-(yard|bank\d|step\d|walk|stair\d|porch)$/;
const notTwin = (b: WorldBox) => !twins || !twinHalves.some((h) => b.id === h!.id || (b.id.startsWith(`${h!.id}-`) && TWIN_MADE.test(b.id)));

// And the pool house at 560 E 4th St, with the way to the pool through the middle of it.
const poolOutline = buildings.find((b) => b.id === POOL_HOUSE.outline);
const pool560 = poolOutline ? poolHouse(poolOutline) : null;
// The snack stand and the equipment garage went with the pool. The map data drew both as houses,
// so the porches and yards made for them go too.
const snackOutline = buildings.find((b) => b.id === SNACK_STAND.outline);
const garageOutline = buildings.find((b) => b.id === POOL_GARAGE.outline);
const grounds = [...(snackOutline ? [snackStand(snackOutline)] : []), ...(garageOutline ? [poolGarage(garageOutline)] : [])];
const groundIds: string[] = [...(snackOutline ? [SNACK_STAND.outline] : []), ...(garageOutline ? [POOL_GARAGE.outline] : [])];
const notPool = (b: WorldBox) => !(pool560 && b.id === POOL_HOUSE.outline) && !groundIds.some((id) => b.id === id || b.id.startsWith(`${id}-`));

// The Fairview Ave row, dressed from photographs.
const fairview = fairviewRow(buildings, porches);
const garden = secretGarden(porches);

const roads: RoadRect[] = town.roads.map(([minX, maxX, minZ, maxZ, name]) => ({ minX, maxX, minZ, maxZ, ...(name ? { name } : {}) }));
const lots = [...campus.paved, ...town.paved.map(([minX, maxX, minZ, maxZ, color]) => ({ minX, maxX, minZ, maxZ, color })), ...(pncBlock.paved ?? []).slice(0, 2)];

// The map extends alley centerlines into intersections and across some lots.
// Stop the raised snow at the cleared approaches, including the schoolyard.
const clearedSurfaces = [...roads,...lots];
const alleys: PavedRect[] = town.alleys.flatMap(([minX,maxX,minZ,maxZ]) => {
  const horizontal = maxX-minX > maxZ-minZ;
  const mid = horizontal ? (minZ+maxZ)/2 : (minX+maxX)/2;
  let spans: [number,number][] = [horizontal ? [minX,maxX] : [minZ,maxZ]];
  for (const r of clearedSurfaces) {
    if (horizontal ? mid < r.minZ || mid > r.maxZ : mid < r.minX || mid > r.maxX) continue;
    const lo = horizontal ? r.minX : r.minZ, hi = horizontal ? r.maxX : r.maxZ;
    spans = spans.flatMap(([a,b]): [number,number][] => {
      if (hi<=a || lo>=b) return [[a,b]];
      const rest: [number,number][] = [];
      if (lo>a) rest.push([a,lo]);
      if (hi<b) rest.push([hi,b]);
      return rest;
    });
  }
  return spans.map(([a,b]) => horizontal
    ? {minX:a,maxX:b,minZ,maxZ,alley:true}
    : {minX,maxX,minZ:a,maxZ:b,alley:true});
});

// Man hunt starts in the back yard of 27 Fairview Ave, where it always did. The yard runs from the
// back wall, between two board fences, to the gate on the alley. Once the hunt is on,
// the same yard is the jail.
const hunt: HuntGround = {
  home: "27 Fairview Ave",
  yard: rect([76.9, 95.7, 54.8, 59.4]),
  starts: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ x: 83 + (i % 5) * 1.7, z: i < 5 ? 56.2 : 58, yaw: -Math.PI / 2 })),
  // Out to the far kerb of each street around it.
  area: rect([-5.1, 165.2, -33.2, 450.7]),
  areaName: "E 5th, N Broad, E 6th and N Line",
};

const town1996: WorldManifest = {
  id: "lansdale",
  name: "Lansdale",
  version: 1,
  bounds: town.bounds,
  gridBearing: town.gridBearing,
  // Maps are drawn with Broad St running up the left side, like docs/neighborhood-map.svg.
  mapUpX: true,
  roads,
  sidewalks: [
    ...town.sidewalks.map(rect),
    rect([7.5, 38.5, 0.5, 2.5]), // walk along the bank's lot-side wall
  ],
  // Alleys first, so the lot is drawn over the sidewalk it opens onto.
  paved: [...alleys, ...lots, ...(pool560 ? [pool560.walk] : []),
    ...terrain.flatMap(b => {
      const walk = fourthWalk(b);
      return walk ? [{...walk,color:"#a8afb5"}] : [];
    })],
  lines: [...(pncBlock.lines ?? []), ...town.lines, ...campus.lines],
  rails: town.rails,
  boxes: [...bankBoxes, ...campus.boxes, ...poolLotBanks, ...poolRinkBoxes, ...buildings.filter(b=>b.id!=="b0987").filter(notTom).filter(notDeli).filter(notSons).filter(notTwin).filter(notPool).map(fairview.dress), ...(tom?.boxes ?? []), ...(pool560?.boxes ?? []), ...grounds.flatMap((g) => g.boxes), ...(giulianos?.boxes ?? []), ...(sons?.boxes ?? []), ...(twins?.boxes ?? []), ...terrain.filter(notDeli).filter(notSons).filter(notTwin).filter(notPool).map(fairview.dress), ...porches.filter(notTom).filter(notDeli).filter(notSons).filter(notTwin).filter(notPool).map(fairview.dress), ...props, ...fairview.boxes, ...garden.boxes, ...spotlights, ...lamps, ...trees],
  decor: [...(pncBlock.decor ?? []), ...(tom ? [tom.look] : []), ...(giulianos ? [giulianos.look] : []), ...(sons ? [sons.look] : []), ...(twins ? [twins.look] : []), ...(pool560 ? [pool560.look] : []), ...grounds.map((g) => g.look), ...fairview.decor, ...garden.decor],
  spawns: pncBlock.spawns,
  hunt,
  hockey: [...(pncBlock.hockey ?? []), poolRink],
  pig: poolPig,
  carRoute: town.carRoute,
  plowRoute: parkingLanes(town.plowRoute),
  trafficRoutes: town.trafficRoutes.map(parkingLanes),
};

/** The town, with somewhere to hide in its back yards. The yard man hunt starts in is left open. */
const hidden: WorldManifest = { ...town1996, boxes: [...town1996.boxes, ...hideouts(town1996, [hunt.yard])] };

/** And dressed for Christmas: light-up reindeer and plastic Santas on some of the front lawns. */
const dressed: WorldManifest = { ...hidden, boxes: [...hidden.boxes, ...lawnFigures(hidden, [hunt.yard])] };

/** And everyone starts outside their own house. */
const occupied = { ...dressed, homes: homes(dressed) };
const parked: WorldManifest = { ...occupied, paved: [...(occupied.paved ?? []), ...frontWalks(occupied)], boxes: [...occupied.boxes, ...parkedCars(occupied)] };

// Preserve the row's existing raised steps and banks. Other buildings
// and their porches share one foundation height, including at the edges.
const blockHeight=fairviewField.hy*2;
function onBlock(b:WorldBox,i:number):WorldBox {
  // Clear the Fairview garage footprint and keep the bush inside the yard.
  if(b.id==="tree-253") b={...b,z:81.6};
  if(b.id==="b0278-hidebush") b={...b,x:33,z:75.2};
  if(b.kind==="fence" && !b.variant && i%4!==0) b={...b,variant:"chainlink"};
  if(Math.abs(b.x-fairviewField.x)>fairviewField.hx || Math.abs(b.z-fairviewField.z)>fairviewField.hz) return b;
  if(b.id==="b0268" || b.id.startsWith("b0268-")) return b;
  if(b.variant==="stair" || b.variant==="yard" && !b.id.includes("-yard-") ||
    b.variant?.startsWith("porchedup") || b.variant?.startsWith("porch-hi")) return b;
  const rise=b.kind==="house" || b.variant?.startsWith("porch-") ? blockHeight : pileHeight(fairviewField,b.x,b.z);
  return {...b,y:b.y+rise};
}

// Rear lots along the raised field. Leave a pedestrian opening in the back run.
function fifthFence(id:string,x1:number,z1:number,x2:number,z2:number):WorldBox {
  return {id:"fifth-"+id,kind:"fence",variant:"chainlink",x:(x1+x2)/2,z:(z1+z2)/2,
    y:0.61,hy:0.61,hx:(x2-x1)/2 || 0.055,hz:(z2-z1)/2 || 0.055};
}
const fifthYards:WorldBox[]=[
  // #29 shares its southern boundary with #31.
  fifthFence("29-north",28.7,73.8,36.25,73.8),
  fifthFence("29-rear-n",36.25,73.8,36.25,75.95),
  fifthFence("29-rear-s",36.25,77.25,36.25,79.4),
  fifthFence("35-north",28.4,94.7,36.25,94.7),
  fifthFence("35-south",28.4,100.3,36.25,100.3),
  fifthFence("35-rear-n",36.25,94.7,36.25,97.85),
  fifthFence("35-rear-s",36.25,99.15,36.25,100.3),
  fifthFence("37-north",28.5,104.8,36.25,104.8),
  fifthFence("37-south",28.5,110.1,36.25,110.1),
  fifthFence("37-rear-n",36.25,104.8,36.25,106.1),
  fifthFence("37-rear-s",36.25,107.4,36.25,110.1),
  fifthFence("31-north",28.6,79.4,36.25,79.4),
  fifthFence("31-south",28.6,84.64,36.25,84.64),
  fifthFence("31-rear-n",36.25,79.4,36.25,81.3),
  fifthFence("31-rear-s",36.25,82.6,36.25,84.64)
];

// The survey combines the two brick garages into b0287 and gives it a porch.
// Replace that outline after dressing so the surrounding lots keep their seeds.
const fairviewGarages:WorldBox[]=[
  box("fifth-29-garage","house",{minX:41.4,maxX:46.9,minZ:74,maxZ:79.2},2.55,
    {variant:"garage-e",color:"#e8e4d8"}),
  box("fifth-35-garage","house",{minX:40.9,maxX:46.8,minZ:95.5,maxZ:101.55},2.55,
    {variant:"garage-e",color:"#7b3f33"}),
  box("fifth-37-garage","house",{minX:41.15,maxX:47.1,minZ:102.45,maxZ:108.5},2.55,
    {variant:"garage-e",color:"#7b3f33"})
];
function alignFourthWalk(b:WorldBox) {
  return b.id.startsWith("b0604-") && b.variant==="stair" ? {...b,z:86.85+JASON_ENTRY} : b;
}
const blockBoxes=[...parked.boxes,...backyards(parked,hunt.yard),...fifthYards].map(onBlock).map(alignFourthWalk);

// Local forward points out from the porch toward Sixth and Chestnut.
export function cornerPoint(out:number, across=0) {
  return {x:149.4+(out+across)*Math.SQRT1_2,z:186.6+(across-out)*Math.SQRT1_2};
}
export const cornerSteps = Array.from({length:8},(_,i)=>({
  out:i===0?0:0.85+(i-0.5)*0.38, depth:i===0?1.7:0.38, top:1.75-i*1.75/8
}));
// Subdivide each rotated tread into short boxes for axis-aligned collision.
const cornerCollision:WorldBox[] = cornerSteps.flatMap(({out,depth,top},i)=>
  Array.from({length:i===0?45:9},(_,j)=>{
    const rows=i===0?5:1;
    const half=(depth/rows+1.7/9)*Math.SQRT1_2/2;
    return {id:`sixth-step-${i}-${j}`,kind:"prop" as const,variant:"stair",
      ...cornerPoint(out+((Math.floor(j/9)+0.5)/rows-0.5)*depth,(j%9-4)*1.7/9),hx:half,hz:half,y:top/2,hy:top/2};
  })
);

function sixthCorner(b:WorldBox):WorldBox {
  switch(b.id) {
    case "b0179": return {...b,color:"#6f4034"};
    case "b0179-porch": return {...b,x:144.5,hx:4.9};
    case "tree-492": return {...b,x:151.8,z:188};
    case "b0178": return {...b,address:"Chestnut Daycare",variant:"front-n",color:"#697686",y:1.52,hy:1.52};
    default: return b;
  }
}
const chestnutLot = [
  // The hoop faces out toward Chestnut (-Z), beside utility pole lamp-204.
  {id:"chestnut-hoop",kind:"prop" as const,variant:"backyard-hoop-s",color:"#151515",
    x:131.1,z:178.7,y:1.93,hx:0.065,hz:0.065,hy:1.93},
  {...box("sixth-hedge","prop",{minX:133.2,maxX:139.3,minZ:185.9,maxZ:187.1},1.55,{variant:"hedge"}),y:1.775},
  box("sixth-side-hedge","prop",{minX:149.45,maxX:150.5,minZ:189,maxZ:195.2},1.45,{variant:"hedge"}),
  box("sixth-bay","house",{minX:133,maxX:139.6,minZ:187.2,maxZ:188.8},7.8,{variant:"wing-flat",color:"#6f4034"}),
  box("sixth-return","prop",{minX:147.2,maxX:149.4,minZ:188.8,maxZ:195.3},1.75,{variant:"porch-hi-e"}),
  box("chestnut-privacy","fence",{minX:113.7,maxX:131.7,minZ:184.52,maxZ:184.68},2.05,{color:"#766152"}),
  box("chestnut-return","fence",{minX:131.62,maxX:131.78,minZ:184.68,maxZ:188.8},2.05,{color:"#766152"}),
  box("daycare-gate","fence",{minX:113.64,maxX:113.76,minZ:183.35,maxZ:184.52},1.16,{variant:"chainlink"})
];
export const lansdale: WorldManifest = {
  ...parked,
  boxes:[...blockBoxes.filter(b=>b.id!=="b0287" && b.id!=="b0287-porch" && b.id!=="b0178-porch" &&
    !(b.id.startsWith("b0179-") && b.variant==="stair")).map(sixthCorner),...cornerCollision,...chestnutLot,...fairviewGarages,fairviewField]
};

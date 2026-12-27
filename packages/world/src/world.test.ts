import { describe, expect, it } from "vitest";
import { pileHeight, canPackAt, stepPlayer, DT, CAR, CHARACTERS, GameSim, PLOW, TRAFFIC_FLEET, VEHICLES, inRect, toCarLocal, validateManifest } from "@lansdale/shared";
import { stStans, HOME_OF, POOL, POOL_GARAGE, POOL_HOUSE, SNACK_STAND, TOM_HOUSE, TWIN, christmasTrim, lansdale, worlds } from "./index";

describe.each(Object.values(worlds))("world $id", (world) => {
  it("passes manifest validation", () => {
    expect(validateManifest(world)).toEqual([]);
  });

  it("keeps the car route on the road", () => {
    for (const w of world.carRoute) {
      expect(world.roads.some((r) => inRect(r, w.x, w.z))).toBe(true);
    }
  });

  it("keeps the plows and the traffic on the streets, moving and apart", () => {
    // Streets that run a little off the grid put the lane up to a hand's width past the kerb.
    const onStreet = (x: number, z: number) => world.roads.some((r) => x > r.minX - 1 && x < r.maxX + 1 && z > r.minZ - 1 && z < r.maxZ + 1);
    for (const w of [...(world.plowRoute ?? []), ...(world.trafficRoutes ?? []).flat()]) expect(onStreet(w.x, w.z)).toBe(true);
    const sim = new GameSim(world);
    expect(sim.plows.length).toBe(world.plowRoute ? PLOW.count : 0);
    expect(sim.vehicles.length).toBe(world.trafficRoutes?.length ? TRAFFIC_FLEET.length : 0);
    const all = [...sim.plows.map((state) => ({ state, spec: PLOW })), { state: sim.car, spec: CAR }, ...sim.vehicles.map((v) => ({ state: v.state, spec: VEHICLES[v.kind] }))];
    const before = sim.vehicles.map((v) => v.state.odo);
    const parked = world.boxes.filter(b => b.variant?.startsWith("parked-"));
    const clipped = new Set<string>();
    let brushes = 0;
    // Half an hour: long enough for the faster traffic to catch a plow, follow it and turn off.
    for (let i = 0; i < 30 * 60 * 30; i++) {
      // Nobody may be stuck: everyone covers ground in every five minutes.
      if (i > 0 && i % (30 * 60 * 5) === 0) {
        for (const [n, v] of sim.vehicles.entries()) {
          expect(v.state.odo - before[n]!).toBeGreaterThan(600);
          before[n] = v.state.odo;
        }
      }
      sim.step();
      if (i % 10) continue;
      for (const p of sim.plows) expect(onStreet(p.x, p.z)).toBe(true);
      for (const a of all) {
        const {x,z,yaw} = a.state;
        const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
        const {halfWidth:w,halfLength:l} = a.spec;
        for (const b of parked) {
          if (Math.abs(x-b.x) >= b.hx+c*w+s*l || Math.abs(z-b.z) >= b.hz+s*w+c*l) continue;
          const {lx,lz} = toCarLocal(a.state,b.x,b.z);
          if (Math.abs(lx)<w+c*b.hx+s*b.hz && Math.abs(lz)<l+s*b.hx+c*b.hz) clipped.add(b.id);
        }
        for (const b of all) {
          if (a === b) continue;
          const { lx, lz } = toCarLocal(a.state, b.state.x, b.state.z);
          if (Math.abs(lx) < a.spec.halfWidth && Math.abs(lz) < a.spec.halfLength) brushes++;
        }
      }
    }
    // Two that meet nose to tail on a corner can brush past each other; it must stay rare.
    expect(brushes).toBeLessThanOrEqual(2);
    expect([...clipped]).toEqual([]);
    // Half an hour at about 5.5 m/s, less a little waiting at crossings.
    for (const p of sim.plows) expect(p.odo).toBeGreaterThan(7500);
    if (sim.plows.length) expect(sim.car.odo).toBeGreaterThan(7500);
  });

  it("keeps every box inside the bounds", () => {
    for (const b of world.boxes) {
      expect(inRect(world.bounds, b.x - b.hx, b.z - b.hz)).toBe(true);
      expect(inRect(world.bounds, b.x + b.hx, b.z + b.hz)).toBe(true);
    }
  });
});

describe("122 and 124 E 4th St", () => {
  const ids = ["b0634", "b0635"];
  const parts = lansdale.boxes.filter((b) => ids.some((id) => b.id === id || b.id.startsWith(`${id}-`)));

  it("stands as one twin in place of the two generated outlines, their banked yards and their porches", () => {
    expect(parts.filter((b) => b.kind === "house").map((b) => b.address ?? b.id).sort()).toEqual(["122 E 4th St", "124 E 4th St", "b0634-rear"]);
    expect(parts.some((b) => b.variant === "yard" || b.variant?.startsWith("porch-"))).toBe(false);
    expect(lansdale.decor?.filter((b) => b.variant === "twin-e").length).toBe(1);
    // The trash can out the back is still there to hide in.
    expect(parts.some((b) => b.variant === "trashcan")).toBe(true);
  });

  it("has steps up to the porch that a kid can walk, and nothing of it in the yard next door", () => {
    const floors = parts.filter((b) => b.variant === "stair").map((b) => b.hy * 2).sort((a, b) => a - b);
    expect(floors[0]).toBeCloseTo(TWIN.deck / 3);
    expect(floors.at(-1)).toBeCloseTo(TWIN.deck);
    const next = lansdale.boxes.filter((b) => b.id.startsWith("b0637-"));
    for (const p of parts) {
      for (const o of next) expect(Math.abs(p.x - o.x) < p.hx + o.hx - 1e-6 && Math.abs(p.z - o.z) < p.hz + o.hz - 1e-6).toBe(false);
    }
  });
});

describe("Tom's house", () => {
  const parts = lansdale.boxes.filter((b) => b.address === TOM_HOUSE.address);

  it("stands at 301 E 6th St in place of the generated outline", () => {
    expect(parts.map((b) => b.id).sort()).toEqual([...["front","back","side","return"].map(id=>"b0219-guard-"+id), "b0219-landing", ...Array.from({length:TOM_HOUSE.stairCount},(_,i)=>"b0219-stair"+i), "b0219", "b0219-bay", "b0219-fence1", "b0219-fence2", "b0219-fence3", "b0219-garage", "b0219-patio", "b0219-porch", "b0219-rear", "b0219-wing"].sort());
    expect(lansdale.decor?.filter((b) => b.variant?.startsWith("tom-")).length).toBe(1);
  });

  it("walks up the outside stairs and onto the garage balcony",()=>{
    const garage=parts.find(b=>b.id==="b0219-garage")!;
    const player={x:garage.x-garage.hx-0.8,z:garage.z+garage.hz+0.55,y:0,vy:0,grounded:true};
    const walk=(yaw:number)=>stepPlayer(player,{mx:0,mz:1,yaw,jump:false,sprint:false,seq:0},lansdale,DT);
    for(let i=0;i<75 && player.x<garage.x-garage.hx+4.85;i++) walk(-Math.PI/2);
    expect(player.y).toBeCloseTo(TOM_HOUSE.garageTop);
    for(let i=0;i<15;i++) walk(0);
    expect(player.z).toBeLessThan(garage.z+garage.hz);
    for(let i=0;i<60;i++) walk(Math.PI/2);
    expect(player.x).toBeGreaterThan(garage.x-garage.hx);
    expect(player.x).toBeLessThan(garage.x-garage.hx+0.6);
    expect(player.y).toBeCloseTo(TOM_HOUSE.garageTop);
  });

  it("has a porch and a patio low enough to step onto, clear of the walls", () => {
    const solid = parts.filter((b) => b.kind === "house");
    for (const id of ["b0219-porch", "b0219-patio"]) {
      const floor = parts.find((b) => b.id === id)!;
      expect(floor.hy * 2).toBeLessThanOrEqual(0.32);
      for (const w of solid) {
        const apart = Math.abs(floor.x - w.x) >= floor.hx + w.hx - 1e-6 || Math.abs(floor.z - w.z) >= floor.hz + w.hz - 1e-6;
        expect(apart).toBe(true);
      }
    }
  });
});

describe("traffic", () => {
  it("is three pickups, three Jeeps and three snowmobiles, and a snowball stops the one it hits", () => {
    const sim = new GameSim(lansdale);
    const count = (kind: string) => sim.vehicles.filter((v) => v.kind === kind).length;
    expect([count("pickup"), count("jeep"), count("snowmobile")]).toEqual([3, 3, 3]);
    for (let i = 0; i < 90; i++) sim.step();
    const jeep = sim.vehicles.findIndex((v) => v.kind === "jeep");
    const { state } = sim.vehicles[jeep]!;
    expect(state.speed).toBeGreaterThan(3);
    // Dropped straight onto its roof.
    sim.snowballs.set(999, { id: 999, owner: "nobody", ox: state.x, oy: 3, oz: state.z, vx: 0, vy: -6, vz: 0, spawnTick: sim.tick });
    let hit = "";
    for (let i = 0; i < 30 && !hit; i++) {
      sim.step();
      hit = sim.events.find((e) => e.kind === "car")?.target ?? "";
    }
    expect(hit).toBe(`traffic-${jeep + 1}`);
    for (let i = 0; i < 30; i++) sim.step();
    expect(state.speed).toBe(0);
  });
});

describe("Christmas in Lansdale", () => {
  const homes = lansdale.boxes.filter((b) => b.kind === "house" && /^(porched|porchedup|rowup|front)-/.test(b.variant ?? ""));
  const figures = lansdale.boxes.filter((b) => b.variant?.startsWith("xmas-"));

  it("lights about half the homes, mostly in white, the same every time", () => {
    const trims = homes.map((h) => christmasTrim(h.id));
    const lit = trims.filter((t) => t !== null);
    expect(lit.length / homes.length).toBeGreaterThan(0.4);
    expect(lit.length / homes.length).toBeLessThan(0.56);
    expect(lit.filter((t) => t.strand === "white").length).toBeGreaterThan(lit.length / 2);
    expect(homes.map((h) => christmasTrim(h.id))).toEqual(trims);
  });

  it("stands reindeer and Santas on front lawns, clear of everything else", () => {
    expect(figures.some((f) => f.variant!.startsWith("xmas-deer"))).toBe(true);
    expect(figures.some((f) => f.variant!.startsWith("xmas-santa"))).toBe(true);
    for (const f of figures) {
      const base = f.y - f.hy;
      for (const o of lansdale.boxes) {
        if (o === f || Math.abs(o.x - f.x) >= o.hx + f.hx + 0.25 || Math.abs(o.z - f.z) >= o.hz + f.hz + 0.25) continue;
        // The only thing near it is the banked yard it stands on.
        expect(o.variant).toBe("yard");
        expect(o.y + o.hy).toBeLessThanOrEqual(base + 0.001);
      }
      for (const r of [...lansdale.roads, ...lansdale.sidewalks, ...(lansdale.paved ?? [])]) expect(inRect(r, f.x, f.z)).toBe(false);
    }
  });
});

describe("the pool on E 4th St", () => {
  it("is an L of ice: the 3 ft end by the entrance, the 5 ft end beyond, and the diving well on the left", () => {
    // Each part is a rectangle of bare ice laid out in the neighbourhood edits.
    for (const part of Object.values(POOL)) expect(lansdale.paved!.some((p) => p.minX === part.minX && p.maxX === part.maxX && p.minZ === part.minZ && p.maxZ === part.maxZ)).toBe(true);
    const entrance = lansdale.boxes.find((b) => b.id === "b0560")!;
    // +X is away from E 4th St; the entrance looks that way, so left is -Z.
    expect(POOL.shallow.minX).toBeGreaterThan(entrance.x);
    expect(POOL.middle.minX).toBe(POOL.shallow.maxX);
    expect(POOL.deep.maxZ).toBe(POOL.middle.minZ);
    expect(POOL.deep.maxX).toBe(POOL.middle.maxX);
    expect((POOL.deep.maxX - POOL.deep.minX) * (POOL.deep.maxZ - POOL.deep.minZ)).toBeLessThan((POOL.middle.maxX - POOL.middle.minX) * (POOL.middle.maxZ - POOL.middle.minZ));
  });

  it("has two diving boards out over the well", () => {
    const boards = lansdale.boxes.filter((b) => b.id.startsWith("dive-board"));
    expect(boards).toHaveLength(2);
    for (const b of boards) {
      expect(inRect(POOL.deep, b.x, b.z + b.hz - 0.5)).toBe(true);
      expect(b.y - b.hy).toBeCloseTo(1);
    }
  });
});

describe("the pool house at 560 E 4th St", () => {
  const parts = lansdale.boxes.filter((b) => b.variant === "poolhouse-part");
  const house = lansdale.boxes.find((b) => b.id === POOL_HOUSE.outline)!;

  it("stands in place of the outline, under its own name", () => {
    expect(lansdale.boxes.filter((b) => b.id === POOL_HOUSE.outline)).toHaveLength(1);
    expect(house.address).toBe(POOL_HOUSE.name);
    expect(lansdale.decor!.some((b) => b.variant === "poolhouse-w")).toBe(true);
  });

  it("lets you walk from the sidewalk straight through to the pool deck", () => {
    const right = parts.find((b) => b.id.endsWith("-right"))!;
    const from = house.z + house.hz;
    const to = right.z - right.hz;
    expect(to - from).toBeCloseTo(POOL_HOUSE.hall);
    // Down the middle of each pair of doors, nothing stands lower than a kid's head.
    for (const z of [from + 1, to - 1]) {
      for (let x = -121; x < POOL.shallow.minX; x += 0.25) {
        const hit = lansdale.boxes.find((b) => b.y - b.hy < 1.8 && b.y + b.hy > 0.2 && Math.abs(x - b.x) < b.hx + 0.35 && Math.abs(z - b.z) < b.hz + 0.35);
        expect(hit?.id).toBeUndefined();
      }
    }
  });

  it("has the pool fence meet its corners, so the building is the only way in from 4th St", () => {
    const fences = lansdale.boxes.filter((b) => b.id.startsWith("pool-fence-s"));
    expect(fences).toHaveLength(2);
    const front = house.x - house.hx;
    for (const f of fences) expect(Math.abs(f.x - front)).toBeLessThan(0.2);
    const zs = fences.map((f) => [f.z - f.hz, f.z + f.hz]).sort((a, b) => a[0]! - b[0]!);
    expect(zs[0]![1]!).toBeGreaterThan(house.z - house.hz - 0.1);
    const right = parts.find((b) => b.id.endsWith("-right"))!;
    expect(zs[1]![0]!).toBeLessThan(right.z + right.hz + 0.1);
  });
});

describe("the pool grounds", () => {
  const fences = lansdale.boxes.filter((b) => b.id.startsWith("pool-fence"));
  const inside = { minX: Math.min(...fences.map((f) => f.x - f.hx)), maxX: Math.max(...fences.map((f) => f.x + f.hx)), minZ: Math.min(...fences.map((f) => f.z - f.hz)), maxZ: Math.max(...fences.map((f) => f.z + f.hz)) };

  it("has the snack stand inside the fence, facing the water", () => {
    const stand = lansdale.boxes.find((b) => b.id === SNACK_STAND.outline)!;
    expect(stand.address).toBe(SNACK_STAND.name);
    expect(stand.kind).toBe("building");
    expect(inRect(inside, stand.x, stand.z)).toBe(true);
    expect(lansdale.boxes.some((b) => b.id.startsWith(`${SNACK_STAND.outline}-`) && /porch|yard|step/.test(b.id))).toBe(false);
  });

  it("has a kiddie pool of shallow ice where a house was drawn, and the pig will not go through it", () => {
    expect(lansdale.boxes.some((b) => b.id === "b0558" || b.id.startsWith("b0558-"))).toBe(false);
    expect(inRect(inside, POOL.kiddie.minX, POOL.kiddie.minZ) && inRect(inside, POOL.kiddie.maxX, POOL.kiddie.maxZ)).toBe(true);
    expect(lansdale.pig!.frozen).toContain(POOL.kiddie);
    expect(lansdale.pig!.ice).not.toContain(POOL.kiddie);
    // Nothing stands in it.
    expect(lansdale.boxes.some((b) => Math.abs(b.x - (POOL.kiddie.minX + POOL.kiddie.maxX) / 2) < b.hx + 5 && Math.abs(b.z - (POOL.kiddie.minZ + POOL.kiddie.maxZ) / 2) < b.hz + 4)).toBe(false);
  });

  it("turns past the garage so it stays outside the L-shaped pool fence", () => {
    const garage = lansdale.boxes.find((b) => b.id === POOL_GARAGE.outline)!;
    const fence = (part: string) => fences.find((b) => b.id === `pool-fence-${part}`)!;
    const run = [fence("w-1"), fence("turn"), fence("behind-garage"), fence("n")] as const;
    const [side, turn, back, end] = run;
    expect(side.z).toBeGreaterThan(garage.z + garage.hz);
    expect(turn.x - turn.hx).toBeGreaterThan(garage.x + garage.hx);
    expect(back.z).toBeLessThan(garage.z - garage.hz);
    expect(end.x).toBeGreaterThan(garage.x + garage.hx);
    for (const [i, segment] of run.slice(1).entries()) {
      const prev = run[i]!;
      expect(Math.abs(segment.x - prev.x)).toBeLessThan(segment.hx + prev.hx);
      expect(Math.abs(segment.z - prev.z)).toBeLessThan(segment.hz + prev.hz);
    }
    expect(side.x - side.hx).toBeLessThan(garage.x - garage.hx);
    expect(side.x + side.hx).toBeGreaterThan(garage.x + garage.hx);
  });

  it("has the equipment garage in place of the house behind the diving well", () => {
    const garage = lansdale.boxes.find((b) => b.id === POOL_GARAGE.outline)!;
    expect(garage.address).toBe(POOL_GARAGE.name);
    expect(garage.y + garage.hy).toBeLessThan(5);
    expect(lansdale.boxes.some((b) => b.id.startsWith(`${POOL_GARAGE.outline}-`))).toBe(false);
  });
});

describe("where everyone starts", () => {
  it("is on the sidewalk outside their own house, facing the street, with room for the whole household", () => {
    for (const { id } of CHARACTERS) {
      const spots = lansdale.homes![id]!;
      const house = lansdale.boxes.find((b) => b.address === HOME_OF[id]!.address)!;
      expect(spots.length).toBeGreaterThanOrEqual(4);
      for (const s of spots) {
        expect(lansdale.sidewalks.some((r) => inRect(r, s.x, s.z))).toBe(true);
        expect(Math.hypot(s.x - house.x, s.z - house.z)).toBeLessThan(30);
        // Nothing to be stuck in.
        expect(lansdale.boxes.some((b) => b.y - b.hy < 1.7 && Math.abs(b.x - s.x) < b.hx + 0.4 && Math.abs(b.z - s.z) < b.hz + 0.4)).toBe(false);
      }
      // Looking away from the house.
      const first = spots[0]!;
      const ahead = { x: first.x - Math.sin(first.yaw) * 3, z: first.z - Math.cos(first.yaw) * 3 };
      expect(Math.hypot(ahead.x - house.x, ahead.z - house.z)).toBeGreaterThan(Math.hypot(first.x - house.x, first.z - house.z));
    }
  });

  it("puts housemates side by side, and a world without the houses starts everyone where it always did", () => {
    const sim = new GameSim(lansdale);
    const [a, k, t] = [sim.addPlayer("a", "Anthony", "anthony"), sim.addPlayer("k", "Kevin", "kevin"), sim.addPlayer("t", "Tommy", "tommy")];
    const twin = lansdale.boxes.find((b) => b.address === "124 E 4th St")!;
    for (const p of [a, k, t]) expect(Math.hypot(p.state.x - twin.x, p.state.z - twin.z)).toBeLessThan(30);
    expect(Math.hypot(a.state.x - k.state.x, a.state.z - k.state.z)).toBeGreaterThan(1);
    expect(Math.hypot(a.state.x - t.state.x, a.state.z - t.state.z)).toBeGreaterThan(1);
    expect(Math.hypot(k.state.x - t.state.x, k.state.z - t.state.z)).toBeGreaterThan(1);
    const street = new GameSim(worlds["test-street"]!);
    const s = street.addPlayer("s", "Sean", "sean");
    expect(s.state).toMatchObject({ x: worlds["test-street"]!.spawns[0]!.x, z: worlds["test-street"]!.spawns[0]!.z });
  });
});

describe("St. Stan’s", () => {
  it("leaves a path from Main to the school and a clear approach to the hoop", () => {
    const p = {x:-407,y:0,z:905,grounded:true,vy:0};
    const go = (yaw:number,ticks:number) => {
      for(let seq=0;seq<ticks;seq++)
        stepPlayer(p,{seq,mx:0,mz:1,yaw,jump:false,sprint:false},lansdale,DT);
    };
    go(-Math.PI/2,250);
    expect(p.x).toBeCloseTo(-374.3,0);
    Object.assign(p,stStans.start);
    go(0,60);
    expect(p.z).toBeLessThan(stStans.hoop.z);
    expect(p.z).toBeGreaterThan(stStans.hoop.z-0.85);
    expect(stStans.hoop.height).toBeCloseTo(3.3528,4);
    expect(stStans.hoop.tilt).toBeGreaterThan(0);
  });

  it("banks snow along all four edges but leaves the approaches clear", () => {
    const banks = lansdale.boxes.filter(b => b.id.startsWith("stans-lot-"));
    const height = (x:number,z:number) => Math.max(...banks.map(b => pileHeight(b,x,z)));
    for (const [x,z] of [[-346,903.2],[-349,932],[-316,928],[-339,965]] as const) {
      expect(height(x,z)).toBeGreaterThan(0.25);
      expect(canPackAt(lansdale,[],x,z,height(x,z))).toBe(true);
    }
    for (const [x,z] of [[-318.8,935],[-316,948.6],[-350,941],[-337,904],[-340,913]] as const) {
      expect(height(x,z)).toBe(0);
      expect(canPackAt(lansdale,[],x,z)).toBe(false);
    }
  });

  it("has a cleared lot and a climbable, packable mound at the back", () => {
    const p = {x:-332,y:0,z:936,grounded:true,vy:0};
    expect(canPackAt(lansdale,[],p.x,p.z)).toBe(false);
    for(let seq=0;seq<130 && p.y<3;seq++)
      stepPlayer(p,{seq,mx:0,mz:1,yaw:Math.PI,jump:false,sprint:false},lansdale,DT);
    expect(p.y).toBeGreaterThanOrEqual(3);
    expect(canPackAt(lansdale,[],p.x,p.z,p.y)).toBe(true);
  });
});

it("keeps the four cleared approaches on East Fourth bare and the adjacent lawn packable", () => {
  for (const z of [41.8, 50, 58.15, 63.65]) {
    expect(canPackAt(lansdale, [], -122, z)).toBe(false);
  }
  expect(canPackAt(lansdale, [], -122, 47)).toBe(true);
});

it("connects front walks to sidewalks without cutting across roads", () => {
  const walks = lansdale.paved!.filter(r => r.frontWalk);
  expect(new Set(walks.map(r => r.frontWalk))).toEqual(new Set(["x","z"]));
  for (const w of walks) {
    const x = (w.minX+w.maxX)/2, z = (w.minZ+w.maxZ)/2;
    expect(canPackAt(lansdale, [], x, z)).toBe(false);
    expect(lansdale.sidewalks.some(r => w.frontWalk==="x"
      ? z>=r.minZ && z<=r.maxZ && (Math.abs(w.maxX-r.minX)<1e-6 || Math.abs(w.minX-r.maxX)<1e-6)
      : x>=r.minX && x<=r.maxX && (Math.abs(w.maxZ-r.minZ)<1e-6 || Math.abs(w.minZ-r.maxZ)<1e-6))).toBe(true);
    expect(lansdale.roads.some(r => r.minX<w.maxX && r.maxX>w.minX && r.minZ<w.maxZ && r.maxZ>w.minZ)).toBe(false);
  }
});

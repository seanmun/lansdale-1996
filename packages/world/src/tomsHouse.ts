import type { Rect, WorldBox } from "@lansdale/shared";

/**
 * Tom's house, 301 E 6th St on the corner of Line St, built by hand from a photo: a stone ground
 * floor under white siding, a front gable with a stone bay window, a porch under the long roof on
 * the Line St side, a covered patio on the other, and a white garage beyond it.
 *
 * Measurements are in metres in the house's own frame: `u` runs along the front from the left as
 * seen from the street, `v` runs back from the front wall. The pieces here are what the players
 * bump into; apps/web/src/scene/TomsHouse.ts draws the house from the same numbers.
 */
export const TOM_HOUSE = {
  address: "301 E 6th St",
  /** The porch under the long roof: its depth, and the height of its deck. */
  porchDeep: 2.2,
  deck: 0.3,
  /** Where the low wing ends and the front gable begins, and where the gable ends. */
  wingEnd: 5.2,
  gableEnd: 10.8,
  /** The second gable stands this far back, over the covered patio, and ends at the garage. */
  rearFront: 2.6,
  rearEnd: 13.7,
  patio: 0.15,
  /** The garage: how far back its door is, and how far short of the back wall it stops. */
  garageFront: 3.4,
  garageBack: 0.5,
  garageTop: 3,
  garageWidth: 6.1,
  stairCount: 15,
  tread: 0.29,
  stairWidth: 1.1,
  /** The stone bay window on the front gable: half its width, how far it stands out, and its height. */
  bayHalf: 1.7,
  bayOut: 0.75,
  bayTop: 2.8,
  /** Heights: where stone gives way to siding, the eaves, and the wing's wall. */
  stone: 2.9,
  eave: 5.5,
  wingTop: 3.3,
  /** The iron fence round the front patio: how far out it stands, and where its gate opening ends. */
  fenceOut: 2.6,
  gate: 12,
  fenceTop: 0.9,
} as const;

export type Facing = "n" | "s" | "e" | "w";

export interface HouseFrame {
  /** Length of the front wall, and the depth behind it. */
  wide: number;
  deep: number;
  /** Turn about Y that points a shape's +X into the house and its +Z along the front. */
  turn: number;
  at(u: number, v: number): [x: number, z: number];
  /** World size of something `du` along the front and `dv` deep. */
  size(du: number, dv: number): [sx: number, sz: number];
}

/** The house's own frame, from its outline and the side its front door is on. */
export function houseFrame(r: Rect, face: Facing): HouseFrame {
  // Into the house, and to the right as seen from the street.
  const [vx, vz] = face === "w" ? [1, 0] : face === "e" ? [-1, 0] : face === "s" ? [0, -1] : [0, 1];
  const [ux, uz] = [-vz, vx];
  const hx = (r.maxX - r.minX) / 2;
  const hz = (r.maxZ - r.minZ) / 2;
  const wide = 2 * (Math.abs(ux) * hx + Math.abs(uz) * hz);
  const deep = 2 * (Math.abs(vx) * hx + Math.abs(vz) * hz);
  const ox = (r.minX + r.maxX) / 2 - (ux * wide) / 2 - (vx * deep) / 2;
  const oz = (r.minZ + r.maxZ) / 2 - (uz * wide) / 2 - (vz * deep) / 2;
  return {
    wide,
    deep,
    turn: Math.atan2(-vz, vx),
    at: (u, v) => [ox + ux * u + vx * v, oz + uz * u + vz * v],
    size: (du, dv) => [Math.abs(ux) * du + Math.abs(vx) * dv, Math.abs(uz) * du + Math.abs(vz) * dv],
  };
}

/**
 * Replaces the generated outline with the real house. `boxes` are solid; `look` is the one piece
 * the renderer draws the whole house from, and nothing collides with it.
 */
export function tomsHouse(base: WorldBox): { boxes: WorldBox[]; look: WorldBox } {
  const face = (/-(n|s|e|w)$/.exec(base.variant ?? "")?.[1] ?? "s") as Facing;
  const f = houseFrame({ minX: base.x - base.hx, maxX: base.x + base.hx, minZ: base.z - base.hz, maxZ: base.z + base.hz }, face);
  const T = TOM_HOUSE;
  const part = (suffix: string, kind: WorldBox["kind"], u0: number, u1: number, v0: number, v1: number, height: number, extra: Partial<WorldBox> = {}): WorldBox => {
    const [x, z] = f.at((u0 + u1) / 2, (v0 + v1) / 2);
    const [sx, sz] = f.size(u1 - u0, v1 - v0);
    // Drawn as part of the whole house, not box by box. Every piece answers to the house's address.
    return { id: `${base.id}${suffix}`, kind, x, y: height / 2, z, hx: sx / 2, hy: height / 2, hz: sz / 2, variant: "tom-part", address: T.address, color: "#9b8468", ...extra };
  };
  const rail = 0.06;
  const end = T.rearEnd + T.garageWidth;
  const landing = T.garageFront + T.stairCount*T.tread;
  const boxes = [
    // The front gable keeps the outline's id and address: the map and the HUD name the house by it.
    part("", "house", T.wingEnd, T.gableEnd, 0, f.deep, T.eave),
    part("-bay", "house", (T.wingEnd + T.gableEnd) / 2 - T.bayHalf, (T.wingEnd + T.gableEnd) / 2 + T.bayHalf, -T.bayOut, 0, T.bayTop),
    part("-rear", "house", T.gableEnd, T.rearEnd, T.rearFront, f.deep, T.eave),
    part("-wing", "house", 0, T.wingEnd, T.porchDeep, f.deep, T.wingTop),
    part("-garage", "house", T.rearEnd, end, T.garageFront, f.deep - T.garageBack, T.garageTop, { color: "#eceae4" }),
    // Swept floors to stand on, drawn as plain slabs.
    part("-porch", "prop", 0, T.wingEnd, 0, T.porchDeep, T.deck, { variant: "stair", color: "#8f8a82" }),
    part("-patio", "prop", T.gableEnd, T.rearEnd, 0, T.rearFront, T.patio, { variant: "stair", color: "#a8a399" }),
    // The iron fence: low enough to hop, with an opening by the front gable.
    part("-fence1", "fence", T.gate, T.rearEnd, -T.fenceOut - rail, -T.fenceOut + rail, T.fenceTop),
    part("-fence2", "fence", T.rearEnd - rail, T.rearEnd + rail, -T.fenceOut, T.garageFront, T.fenceTop),
    part("-fence3", "fence", T.gableEnd - 0.1 - rail, T.gableEnd - 0.1 + rail, -T.fenceOut, 0, T.fenceTop),
  ];
  for(let i=0;i<T.stairCount;i++){
    const v=T.garageFront+i*T.tread;
    boxes.push(part("-stair"+i,"prop",end,end+T.stairWidth,v,v+T.tread,T.garageTop*(i+1)/T.stairCount));
  }
  boxes.push(part("-landing","prop",end,end+T.stairWidth,landing,landing+T.stairWidth,T.garageTop));
  // Keep the landing open between the two runs on the stair side.
  const guard=(id:string,u0:number,u1:number,v0:number,v1:number)=>{
    boxes.push(part("-guard-"+id,"prop",u0,u1,v0,v1,1.02,{y:T.garageTop+0.51}));
  };
  const back=f.deep-T.garageBack;
  guard("front",T.rearEnd,end,T.garageFront-0.02,T.garageFront+0.02);
  guard("back",T.rearEnd,end,back-0.02,back+0.02);
  guard("side",end-0.02,end+0.02,T.garageFront,landing);
  guard("return",end-0.02,end+0.02,landing+T.stairWidth,back);
  const look: WorldBox = { ...base, id: `${base.id}-look`, variant: `tom-${face}`, address: T.address };
  return { boxes, look };
}

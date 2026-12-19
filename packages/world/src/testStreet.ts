import type { WorldBox, WorldManifest } from "@lansdale/shared";

/**
 * Fictional test street for the multiplayer sandbox. Not Lansdale: the real
 * neighborhood arrives in M4 from supplied maps and photos.
 *
 * The street runs along X. Yards are snow; the road and sidewalks are cleared.
 */
const boxes: WorldBox[] = [
  { id: "house-a", kind: "house", x: -14, y: 3, z: -18, hx: 5, hy: 3, hz: 4, color: "#b5553c" },
  { id: "house-b", kind: "house", x: 12, y: 3, z: 19, hx: 6, hy: 3, hz: 4.5, color: "#6f8fa8" },

  // House A back yard
  { id: "fence-a-back", kind: "fence", x: -14, y: 0.45, z: -27, hx: 8, hy: 0.45, hz: 0.1 },
  { id: "fence-a-side", kind: "fence", x: -22, y: 0.45, z: -20.5, hx: 0.1, hy: 0.45, hz: 6.5 },
  // House B front yard, with a gap for the path
  { id: "fence-b-front-w", kind: "fence", x: 7.5, y: 0.45, z: 10, hx: 3.5, hy: 0.45, hz: 0.1 },
  { id: "fence-b-front-e", kind: "fence", x: 17, y: 0.45, z: 10, hx: 3, hy: 0.45, hz: 0.1 },

  { id: "tree-1", kind: "tree", x: -30, y: 2, z: 11, hx: 0.3, hy: 2, hz: 0.3 },
  { id: "tree-2", kind: "tree", x: -2, y: 2, z: -12, hx: 0.3, hy: 2, hz: 0.3 },
  { id: "tree-3", kind: "tree", x: 28, y: 2, z: -13, hx: 0.3, hy: 2, hz: 0.3 },
  { id: "tree-4", kind: "tree", x: 36, y: 2, z: 15, hx: 0.3, hy: 2, hz: 0.3 },
  { id: "tree-5", kind: "tree", x: -42, y: 2, z: -15, hx: 0.3, hy: 2, hz: 0.3 },

  { id: "mailbox-a", kind: "prop", x: -8, y: 0.55, z: -4.8, hx: 0.15, hy: 0.55, hz: 0.15, color: "#3a4a5c" },
  // Somewhere to hide, round the side of house A
  { id: "trashcan-a", kind: "prop", variant: "trashcan", x: -6, y: 0.525, z: -20, hx: 0.34, hy: 0.525, hz: 0.34 },
  { id: "bush-a", kind: "prop", variant: "hidebush", x: -3, y: 0.8, z: -24, hx: 1, hy: 0.8, hz: 1 },
  // Hockey nets at each end of a stretch of the street
  { id: "hockey-net-w", kind: "prop", variant: "hockey-net-e", x: 22, y: 0.61, z: 0, hx: 0.35, hy: 0.61, hz: 0.92 },
  { id: "hockey-net-e", kind: "prop", variant: "hockey-net-w", x: 42, y: 0.61, z: 0, hx: 0.35, hy: 0.61, hz: 0.92 },
  // Snow walls to duck behind
  { id: "snow-wall-1", kind: "prop", x: 22, y: 0.5, z: -10, hx: 2, hy: 0.5, hz: 0.4, color: "#f4f8fc" },
  { id: "snow-wall-2", kind: "prop", x: -27, y: 0.5, z: 13, hx: 2, hy: 0.5, hz: 0.4, color: "#f4f8fc" },
];

export const testStreet: WorldManifest = {
  id: "test-street",
  name: "Test street",
  version: 1,
  bounds: { minX: -60, maxX: 60, minZ: -32, maxZ: 32 },
  roads: [
    { minX: -60, maxX: 60, minZ: -4, maxZ: 4 },
    // Turnaround bulbs at each end
    { minX: 50, maxX: 60, minZ: -8, maxZ: 8 },
    { minX: -60, maxX: -50, minZ: -8, maxZ: 8 },
  ],
  sidewalks: [
    { minX: -50, maxX: 50, minZ: 5.5, maxZ: 7.5 },
    { minX: -50, maxX: 50, minZ: -7.5, maxZ: -5.5 },
  ],
  boxes,
  spawns: [
    { x: -3, z: 6.5, yaw: 0 },
    { x: -1, z: 6.5, yaw: 0 },
    { x: 1, z: 6.5, yaw: 0 },
    { x: 3, z: 6.5, yaw: 0 },
    { x: -5, z: 6.5, yaw: 0 },
    { x: 5, z: 6.5, yaw: 0 },
    { x: -7, z: 6.5, yaw: 0 },
    { x: 7, z: 6.5, yaw: 0 },
    { x: -9, z: 6.5, yaw: 0 },
    { x: 9, z: 6.5, yaw: 0 },
  ],
  hunt: {
    home: "House A",
    yard: { minX: -21.5, maxX: -6.5, minZ: -26.5, maxZ: -22.3 },
    starts: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({ x: -20.5 + (i % 5) * 1.7, z: i < 5 ? -25.5 : -23.5, yaw: Math.PI / 2 })),
    area: { minX: -50, maxX: 50, minZ: -31, maxZ: 31 },
    areaName: "the test street",
  },
  // On the street itself, kerb to kerb. Red defends the west net.
  hockey: [{
    name: "the street",
    label: "The street",
    rink: { minX: 20, maxX: 44, minZ: -4, maxZ: 4 },
    centre: { x: 32, z: 0 },
    goals: [
      { net: { minX: 21.65, maxX: 22.35, minZ: -0.92, maxZ: 0.92 }, open: "maxX" },
      { net: { minX: 41.65, maxX: 42.35, minZ: -0.92, maxZ: 0.92 }, open: "minX" },
    ],
    starts: [
      [0, -1.5, 1.5, -3, 3].map((dz) => ({ x: 28, z: dz, yaw: -Math.PI / 2 })),
      [0, -1.5, 1.5, -3, 3].map((dz) => ({ x: 36, z: dz, yaw: Math.PI / 2 })),
    ],
  }],
  // Eastbound in the +Z lane, loop around the bulb, westbound in the -Z lane.
  carRoute: [
    { x: -50, z: 2 },
    { x: 50, z: 2 },
    { x: 54, z: 4 },
    { x: 57, z: 2.5 },
    { x: 58, z: 0 },
    { x: 57, z: -2.5 },
    { x: 54, z: -4 },
    { x: 50, z: -2 },
    { x: -50, z: -2 },
    { x: -54, z: -4 },
    { x: -57, z: -2.5 },
    { x: -58, z: 0 },
    { x: -57, z: 2.5 },
    { x: -54, z: 4 },
  ],
};

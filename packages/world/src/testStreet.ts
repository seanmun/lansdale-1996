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

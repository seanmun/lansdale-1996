import type { PigGround, Rect } from "@lansdale/shared";

/**
 * The public pool on E 4th St, frozen over. You came in through the bathhouse on 4th (#560): the
 * 3 ft end is nearest it, the 5 ft end beyond, and the 8 ft diving well is the short leg of the L,
 * on the left from the entrance, with the two boards.
 *
 * The ice itself is laid out in tools/neighborhood/edits.json ("pool ice"); these are the same
 * rectangles in the game's frame, and a test keeps the two in step.
 */
export const POOL = {
  shallow: { minX: -82.6, maxX: -61.6, minZ: 693.5, maxZ: 716.5 },
  middle: { minX: -61.6, maxX: -32.6, minZ: 693.5, maxZ: 716.5 },
  deep: { minX: -47.6, maxX: -32.6, minZ: 680, maxZ: 693.5 },
  /** The kiddie pool, a foot deep, on its own beside the bathhouse on the left. */
  kiddie: { minX: -91.2, maxX: -80, minZ: 682, maxZ: 691 },
} as const satisfies Record<string, Rect>;

/**
 * The ceramic pig. It stands in the back left corner of the pool fence as you come in from 4th St,
 * past the diving well; in the story it was carried to the pool by four kids and thrown in the deep end.
 */
export const poolPig: PigGround = {
  home: { x: -10.3, z: 677.6 },
  ice: [POOL.shallow, POOL.middle, POOL.deep],
  frozen: [POOL.kiddie],
};

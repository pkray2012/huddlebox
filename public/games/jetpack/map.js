// The arena. Everything is in a fixed 1920x1080 world that fits one TV screen.
// "oneWay" platforms can be jumped or flown through from below and dropped through
// by holding down; solid blocks stop players from every side. Both stop bullets.

export const WORLD = { w: 1920, h: 1080 };

/** Players can't fly above this line, so they never hide behind the score bar. */
export const CEILING = 100;

export const BLOCKS = [
  // floor
  { x: 0, y: 1040, w: 1920, h: 40, solid: true },
  // center bunker
  { x: 900, y: 930, w: 120, h: 110, solid: true },
  // low side platforms
  { x: 140, y: 840, w: 380, h: 20, oneWay: true },
  { x: 1400, y: 840, w: 380, h: 20, oneWay: true },
  // middle
  { x: 740, y: 720, w: 440, h: 20, oneWay: true },
  { x: 60, y: 600, w: 260, h: 20, oneWay: true },
  { x: 1600, y: 600, w: 260, h: 20, oneWay: true },
  // cover walls on the middle platform
  { x: 740, y: 650, w: 20, h: 70, solid: true },
  { x: 1160, y: 650, w: 20, h: 70, solid: true },
  // upper
  { x: 480, y: 480, w: 300, h: 20, oneWay: true },
  { x: 1140, y: 480, w: 300, h: 20, oneWay: true },
  { x: 850, y: 320, w: 220, h: 20, oneWay: true },
  { x: 260, y: 270, w: 240, h: 20, oneWay: true },
  { x: 1420, y: 270, w: 240, h: 20, oneWay: true },
];

/** Feet positions where players can (re)spawn. */
export const SPAWNS = [
  { x: 330, y: 840 }, { x: 1590, y: 840 },
  { x: 190, y: 600 }, { x: 1730, y: 600 },
  { x: 630, y: 480 }, { x: 1290, y: 480 },
  { x: 380, y: 270 }, { x: 1540, y: 270 },
  { x: 200, y: 1040 }, { x: 1720, y: 1040 },
];

/** Places where weapon and health pickups appear. */
export const PICKUP_SPOTS = [
  { x: 960, y: 290 },
  { x: 960, y: 690 },
  { x: 960, y: 900 },
  { x: 190, y: 570 },
  { x: 1730, y: 570 },
  { x: 560, y: 1010 },
  { x: 1360, y: 1010 },
];

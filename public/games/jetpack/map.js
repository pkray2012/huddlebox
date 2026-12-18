// Arenas. Each one fits a single TV screen (1920x1080 world units) and has its
// own layout, theme and twist. A new arena is used for every match.
//
// Block types:
//   oneWay  – thin platform: fly or jump up through it, land on top, hold down to drop
//   solid   – wall or block: stops players from every side
//   move    – (oneWay only) slides back and forth: { dx, dy, period } in px / seconds
// Every block stops bullets.

export const WORLD = { w: 1920, h: 1080 };

/** Players can't fly above this line, so they never hide behind the score bar. */
export const CEILING = 100;

const FLOOR = { x: 0, y: 1040, w: 1920, h: 40, solid: true };
const p = (x, y, w, extra = {}) => ({ x, y, w, h: 20, oneWay: true, ...extra });
const wall = (x, y, w, h) => ({ x, y, w, h, solid: true });

export const MAPS = [
  {
    id: 'neon-city',
    name: 'Neon City',
    theme: {
      bgTop: '#0d1230', bgBottom: '#05070f', grid: 'rgba(120,140,255,0.06)',
      edge: '#39f0ff', solidEdge: '#7f8cff', fill: '#121a33',
      glows: [[400, 300, 500, 'rgba(255,79,216,0.07)'], [1500, 700, 600, 'rgba(57,240,255,0.06)']],
      deco: 'skyline',
    },
    blocks: [
      FLOOR,
      wall(900, 930, 120, 110),
      p(140, 840, 380), p(1400, 840, 380),
      p(740, 720, 440), p(60, 600, 260), p(1600, 600, 260),
      wall(740, 650, 20, 70), wall(1160, 650, 20, 70),
      p(480, 480, 300), p(1140, 480, 300),
      p(850, 320, 220), p(260, 270, 240), p(1420, 270, 240),
    ],
    spawns: [[330, 840], [1590, 840], [190, 600], [1730, 600], [630, 480], [1290, 480], [380, 270], [1540, 270], [200, 1040], [1720, 1040]],
    pickups: [[960, 290], [960, 690], [960, 900], [190, 570], [1730, 570], [560, 1010], [1360, 1010]],
  },
  {
    id: 'lava-core',
    name: 'Lava Core',
    twist: 'Sliding platforms',
    theme: {
      bgTop: '#1a0a0a', bgBottom: '#2a0c05', grid: 'rgba(255,120,60,0.05)',
      edge: '#ff8a3d', solidEdge: '#ff4f4f', fill: '#24100c',
      glows: [[960, 1100, 900, 'rgba(255,90,30,0.22)'], [300, 200, 400, 'rgba(255,60,60,0.06)']],
      deco: 'embers',
    },
    blocks: [
      FLOOR,
      wall(900, 760, 120, 280),
      p(180, 880, 320), p(1420, 880, 320),
      p(520, 740, 260, { move: { dx: 140, dy: 0, period: 5 } }),
      p(1140, 740, 260, { move: { dx: -140, dy: 0, period: 5 } }),
      p(260, 580, 300), p(1360, 580, 300),
      p(760, 460, 400),
      p(100, 330, 240), p(1580, 330, 240),
      p(860, 250, 200, { move: { dx: 0, dy: 60, period: 4 } }),
    ],
    spawns: [[340, 880], [1580, 880], [410, 580], [1510, 580], [220, 330], [1700, 330], [960, 460], [960, 760], [150, 1040], [1770, 1040]],
    pickups: [[960, 420], [960, 720], [410, 550], [1510, 550], [650, 1010], [1270, 1010], [960, 150]],
  },
  {
    id: 'frost-station',
    name: 'Frost Station',
    twist: 'Rising lifts',
    theme: {
      bgTop: '#0a1a2e', bgBottom: '#0d2a3f', grid: 'rgba(170,230,255,0.06)',
      edge: '#a8ecff', solidEdge: '#5fb8ff', fill: '#11263b',
      glows: [[960, 0, 800, 'rgba(160,230,255,0.10)'], [200, 900, 400, 'rgba(120,200,255,0.06)']],
      deco: 'snow',
    },
    blocks: [
      FLOOR,
      wall(380, 760, 60, 280), wall(1480, 760, 60, 280),
      p(80, 900, 300), p(1540, 900, 300),
      p(560, 880, 800),
      p(700, 660, 520),
      p(140, 640, 300), p(1480, 640, 300),
      p(440, 460, 240, { move: { dx: 0, dy: 140, period: 6 } }),
      p(1240, 460, 240, { move: { dx: 0, dy: -140, period: 6 } }),
      p(800, 300, 320),
    ],
    spawns: [[230, 900], [1690, 900], [960, 880], [960, 660], [290, 640], [1630, 640], [960, 300], [640, 1040], [1280, 1040], [200, 1040]],
    pickups: [[960, 260], [960, 620], [960, 1010], [290, 610], [1630, 610], [230, 860], [1690, 860]],
  },
  {
    id: 'toxic-jungle',
    name: 'Toxic Jungle',
    twist: 'Drifting islands',
    theme: {
      bgTop: '#06170f', bgBottom: '#0b2414', grid: 'rgba(125,255,106,0.05)',
      edge: '#7dff6a', solidEdge: '#d4ff3f', fill: '#0f2618',
      glows: [[960, 1080, 700, 'rgba(125,255,106,0.12)'], [1700, 200, 400, 'rgba(212,255,63,0.06)']],
      deco: 'vines',
    },
    blocks: [
      FLOOR,
      wall(640, 940, 40, 100), wall(1240, 940, 40, 100),
      p(60, 740, 320), p(1540, 740, 320),
      p(460, 880, 260), p(1200, 880, 260),
      p(820, 760, 280, { move: { dx: 260, dy: 0, period: 7 } }),
      p(400, 540, 300), p(1220, 540, 300),
      p(810, 400, 300, { move: { dx: 0, dy: 80, period: 5 } }),
      p(160, 300, 220), p(1540, 300, 220),
    ],
    spawns: [[220, 740], [1700, 740], [590, 880], [1330, 880], [550, 540], [1370, 540], [270, 300], [1650, 300], [400, 1040], [1520, 1040]],
    pickups: [[960, 1010], [550, 500], [1370, 500], [220, 700], [1700, 700], [270, 260], [1650, 260]],
  },
  {
    id: 'orbit-station',
    name: 'Orbit Station',
    twist: 'Low gravity',
    gravity: 0.55,
    theme: {
      bgTop: '#08061a', bgBottom: '#120a2a', grid: 'rgba(167,123,255,0.05)',
      edge: '#a77bff', solidEdge: '#ff4fd8', fill: '#160f30',
      glows: [[1500, 300, 380, 'rgba(167,123,255,0.14)'], [300, 900, 500, 'rgba(255,79,216,0.06)']],
      deco: 'space',
    },
    blocks: [
      FLOOR,
      wall(930, 560, 60, 60),
      p(120, 900, 260), p(1540, 900, 260),
      p(700, 880, 520, { move: { dx: 0, dy: -120, period: 8 } }),
      p(360, 700, 200), p(1360, 700, 200),
      p(140, 500, 220), p(1560, 500, 220),
      p(620, 520, 220, { move: { dx: 120, dy: 0, period: 6 } }),
      p(1080, 520, 220, { move: { dx: -120, dy: 0, period: 6 } }),
      p(380, 320, 220), p(1320, 320, 220),
      p(860, 240, 200),
    ],
    spawns: [[250, 900], [1670, 900], [460, 700], [1460, 700], [250, 500], [1670, 500], [490, 320], [1430, 320], [960, 240], [960, 1040]],
    pickups: [[960, 200], [250, 860], [1670, 860], [460, 660], [1460, 660], [250, 460], [1670, 460]],
  },
];

/** A fresh copy of a map, ready for a match (moving platforms remember where they started). */
export function loadMap(map) {
  return {
    ...map,
    gravity: map.gravity ?? 1,
    blocks: map.blocks.map((b) => ({ ...b, x0: b.x, y0: b.y, dX: 0, dY: 0 })),
    spawns: map.spawns.map(([x, y]) => ({ x, y })),
    pickups: map.pickups.map(([x, y]) => ({ x, y })),
  };
}

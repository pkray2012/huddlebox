// Tilt Rally tracks: closed loops drawn as smooth curves through control
// points on the 1920x1080 stage. Copy one to add a track; it joins the rotation.

export const TRACKS = [
  {
    name: 'Neon Loop', color: '#39f0ff', width: 120,
    points: [[300, 860], [960, 900], [1560, 850], [1720, 600], [1550, 300], [1180, 210], [960, 420], [740, 210], [360, 230], [200, 520]],
    pads: [0.12, 0.55],
  },
  {
    name: 'Sunset Switchback', color: '#ff8a3d', width: 112,
    points: [[260, 880], [800, 920], [1100, 740], [1400, 900], [1720, 760], [1660, 420], [1360, 520], [1240, 220], [860, 200], [700, 520], [440, 330], [220, 560]],
    pads: [0.05, 0.42, 0.78],
  },
  {
    name: 'Pink Figure Eight', color: '#ff4fd8', width: 112,
    points: [[420, 840], [800, 620], [1120, 460], [1500, 240], [1760, 430], [1520, 820], [1120, 620], [800, 460], [420, 240], [170, 540]],
    pads: [0.25, 0.75],
  },
];

/** Sample a closed Catmull-Rom curve into evenly spaced points with tangents. */
export function sampleTrack(track, n = 600) {
  const P = track.points, m = P.length;
  const raw = [];
  for (let i = 0; i < m; i++) {
    const [p0, p1, p2, p3] = [P[(i - 1 + m) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]];
    for (let k = 0; k < 40; k++) {
      const t = k / 40, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // Re-space evenly by arc length.
  const lens = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    lens.push(lens[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lens[lens.length - 1];
  const pts = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (i / n) * total;
    while (lens[j + 1] < d) j++;
    const a = raw[j], b = raw[(j + 1) % raw.length];
    const k = (d - lens[j]) / (lens[j + 1] - lens[j] || 1);
    pts.push({ x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k });
  }
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    pts[i].tx = (b.x - a.x) / len; pts[i].ty = (b.y - a.y) / len;
  }
  return { pts, length: total };
}

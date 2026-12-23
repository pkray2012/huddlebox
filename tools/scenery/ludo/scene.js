// The scenery of Ludo: a lacquered board with ivory tiles and gold inlays on an embroidered
// cloth, with brass lamps and marigolds. Everything in a player's color is white here (seat0..3);
// the game tints it, because the colors depend on who plays.

import { rng } from '/games/kit/gfx.js';
import { TRACK, SAFE, HOME_COLUMN, YARD, cellOf } from '/games/ludo/rules.js';
import { THREE, tint, merge, collector, box, lathe, torus, plate, starPoints, matrix, picture } from '../parts.js';

const IVORY = '#f6ecd6', WHITE = '#f4f4f4', GOLD = '#e8b04a';
const X = (c) => c - 7.5; // board squares to units

function marigold() {
  const list = [], r = rng(2);
  for (let ring = 0; ring < 7; ring++) {
    const n = 22 - ring * 2, tilt = 0.15 + ring * 0.2;
    for (let i = 0; i < n; i++) {
      const p = new THREE.SphereGeometry(0.17, 12, 8); p.scale(1.15, 0.16, 0.62);
      const pos = p.attributes.position; for (let k = 0; k < pos.count; k++) pos.setY(k, pos.getY(k) + Math.sin(pos.getZ(k) * 40) * 0.012);
      p.translate(0.42 - ring * 0.045, 0, 0); p.rotateZ(tilt + (r() - 0.5) * 0.15); p.rotateY((i / n) * 6.283 + ring * 0.4 + r() * 0.1); p.translate(0, ring * 0.012, 0);
      list.push(p);
    }
  }
  const g = merge(list); g.computeVertexNormals(); return g;
}

export function build() {
  const { parts, add } = collector();
  // Tray and rails.
  add('lacquer', tint(box(16.7, 0.7, 16.7, 0.26, 0, -0.07, 0, 10), '#a0481c'));
  for (const [w, d, x, z] of [[16.5, 0.52, 0, -7.96], [16.5, 0.52, 0, 7.96], [0.52, 16.5, -7.96, 0], [0.52, 16.5, 7.96, 0]]) add('lacquer', tint(box(w, 0.4, d, 0.12, x, 0.16, z, 10), '#8a3614'));
  for (const s of [-1, 1]) { add('gold', tint(box(15.36, 0.1, 0.07, 0.03, 0, 0.03, s * 7.63), GOLD)); add('gold', tint(box(0.07, 0.1, 15.36, 0.03, s * 7.63, 0.03, 0), GOLD)); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const c = lathe([[0, 0.12], [0.1, 0.12], [0.2, 0.07], [0.27, 0.02], [0.3, -0.02]]); c.translate(x * 7.96, 0.17, z * 7.96); add('gold', tint(c, GOLD)); }
  add('grout', tint(box(15.2, 0.2, 15.2, 0.02, 0, -0.045, 0), '#5a2a14'));

  const cell = ([c, r], name, color) => add(name, tint(box(0.93, 0.12, 0.93, 0.045, X(c) + 0.5, 0, X(r) + 0.5), color));
  TRACK.forEach((cr, i) => {
    const seat = [0, 13, 26, 39].indexOf(i);
    cell(cr, seat >= 0 ? `seat${seat}` : 'ivory', seat >= 0 ? WHITE : IVORY);
    if (SAFE.has(i)) add(seat >= 0 ? 'ivory' : 'gold', tint(plate(starPoints(X(cr[0]) + 0.5, X(cr[1]) + 0.5, 0.36), 0.02, 0.012, 0.012), seat >= 0 ? '#ffffff' : GOLD));
  });
  HOME_COLUMN.forEach((col, seat) => col.forEach((cr) => cell(cr, `seat${seat}`, WHITE)));

  YARD.forEach(([cx, cy], seat) => {
    const x = X(cx) + 3, z = X(cy) + 3;
    add(`seat${seat}`, tint(box(5.9, 0.14, 5.9, 0.06, x, 0, z), WHITE));
    const disc = lathe([[0, 0.012], [2.2, 0.012], [2.27, 0.008], [2.3, -0.02]], { seg: 200, crisp: true }); disc.translate(x, 0, z); add('ivory', tint(disc, IVORY));
    add('gold', tint(torus(2.32, 0.045, x, 0.012, z), GOLD));
    const petals = [];
    for (let i = 0; i < 28; i++) { const t = new THREE.TorusGeometry(0.17, 0.02, 10, 40); t.rotateX(Math.PI / 2); t.scale(1.55, 1, 0.8); t.translate(2.64, 0.006, 0); t.rotateY((i / 28) * 6.283); petals.push(t); }
    for (const a of [1, 3, 5, 7]) { const s = plate(starPoints(Math.cos(a * Math.PI / 4) * 3.62, Math.sin(a * Math.PI / 4) * 3.62, 0.3, 0.35, 4), 0.02, 0.012, 0.012); petals.push(s); }
    const p = merge(petals); p.translate(x, 0, z); add('gold', tint(p, GOLD));
    for (let i = 0; i < 4; i++) {
      const [c, r] = cellOf(seat, -1, i), px = X(c), pz = X(r);
      const cup = lathe([[0, 0.016], [0.48, 0.016], [0.5, 0.012]], { crisp: true }); cup.translate(px, 0, pz); add(`seat${seat}`, tint(cup, WHITE));
      add('gold', tint(torus(0.52, 0.028, px, 0.018, pz), GOLD));
    }
  });

  // Home: four triangles meeting under a lotus.
  const g = 0.05, k = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
  [[3, 0], [0, 1], [1, 2], [2, 3]].forEach(([a, b], seat) => {
    const mx = (k[a][0] + k[b][0]) / 3, mz = (k[a][1] + k[b][1]) / 3, shrink = ([x, z]) => [mx + (x - mx) * (1 - g * 1.6), mz + (z - mz) * (1 - g * 1.6)];
    add(`seat${seat}`, tint(plate([k[a], k[b], [0, 0]].map(shrink), 0.1, 0.03, 0), WHITE));
  });
  const lotus = [];
  for (const [n, len, y, tilt, turn] of [[12, 0.62, 0.02, 0.05, 0], [12, 0.46, 0.05, 0.3, 0.26], [8, 0.3, 0.08, 0.6, 0]]) for (let i = 0; i < n; i++) {
    const p = new THREE.SphereGeometry(0.5, 24, 16); p.scale(len, 0.05, len * 0.36); p.translate(len * 0.5, 0, 0); p.rotateZ(tilt); p.rotateY((i / n) * 6.283 + turn); p.translate(0, y, 0); lotus.push(p);
  }
  add('gold', tint(merge(lotus), GOLD));

  // A brass plate for the die; its floor is level with the cloth.
  const plateGeo = lathe([[0, -0.803], [1.75, -0.803], [1.9, -0.79], [1.98, -0.74], [2.05, -0.72], [2.12, -0.74], [2.16, -0.82]], { seg: 200 }); plateGeo.translate(-10.1, 0, 5.2); add('brass', tint(plateGeo, '#d9a044'));
  const beads = []; for (let i = 0; i < 44; i++) { const b = new THREE.SphereGeometry(0.06, 20, 14); b.translate(-10.1 + Math.cos((i / 44) * 6.283) * 2.05, -0.72, 5.2 + Math.sin((i / 44) * 6.283) * 2.05); beads.push(b); }
  add('brass', tint(merge(beads), '#f0bf60'));

  // Oil lamps.
  const lamps = [[-10.9, -5.4, 0.4], [10.6, -6.6, 2.4], [-11.6, 0.3, -0.5], [11.4, 7.3, 3.4]];
  const bowl = lathe([[0, 0], [0.55, 0], [0.62, 0.05], [0.5, 0.12], [0.42, 0.2], [0.7, 0.36], [0.98, 0.62], [1.02, 0.7], [0.96, 0.68], [0.7, 0.46], [0, 0.4]]), bp = bowl.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i); if (x > 0.3 && y > 0.3) { const q = Math.pow(Math.max(0, x - 0.3), 1.5) * Math.exp(-((bp.getZ(i) / 0.5) ** 2)); bp.setX(i, x + q * 0.8); bp.setY(i, y + q * 0.12); } }
  bowl.computeVertexNormals();
  const oil = new THREE.CircleGeometry(0.86, 64); oil.rotateX(-Math.PI / 2); oil.translate(0, 0.56, 0);
  const flame = lathe([[0, 0], [0.07, 0.05], [0.11, 0.18], [0.075, 0.36], [0.02, 0.52], [0, 0.56]], { seg: 32 }); flame.translate(1.16, 0.74, 0);
  const at = lamps.map(([x, z, ry]) => matrix(x, -0.82, z, { ry }));
  add('brass', tint(bowl, '#e0a545'), at); add('oil', tint(oil, '#a85a08'), at); add('flame', tint(flame, '#ffb040'), at);

  // Marigolds: a garland along the far side and loose heads around the lamps.
  const r = rng(11), heads = { a: [], b: [] }, put = (x, z, s) => heads[r() < 0.5 ? 'a' : 'b'].push(matrix(x, -0.80, z, { ry: r() * 6, rx: (r() - 0.5) * 0.4, rz: (r() - 0.5) * 0.4, s }));
  for (let i = 0; i < 46; i++) { const t = i / 45, x = -15.5 + t * 31, z = -9.9 - Math.abs(Math.sin(t * Math.PI * 5)) * 1.5; put(x, z, 0.82 + r() * 0.15); }
  for (let i = 0; i < 40; i++) { const t = i / 39; put(11.2 + Math.sin(t * 9) * 0.9, -4.6 + t * 10.5, 0.8 + r() * 0.15); }
  for (const [x, z, n] of [[-10.9, -5.4, 5], [-11.6, 0.3, 4], [-9.7, 8.9, 3], [-13, 7.4, 2]]) for (let i = 0; i < n; i++) { const a = r() * 6.28, d = 1.7 + r() * 0.7; put(x + Math.cos(a) * d * (n < 4 ? 0.5 : 1), z + Math.sin(a) * d * (n < 4 ? 0.5 : 0.9), 0.7 + r() * 0.3); }
  const m = marigold(); add('petal', tint(m.clone(), '#ff8a12'), heads.a); add('petal', tint(m, '#ffc01e'), heads.b);
  const loose = new THREE.SphereGeometry(0.16, 12, 8); loose.scale(1.2, 0.12, 0.7);
  for (const color of ['#ff8a12', '#ffc01e', '#e0245a']) { const list = []; for (let i = 0; i < 46; i++) { const x = (r() < 0.6 ? -1 : 1) * (9 + r() * 5), z = (r() - 0.45) * 19; if (Math.hypot(x + 10.1, z - 5.2) < 2.4) continue; list.push(matrix(x, -0.79, z, { ry: r() * 6, rx: (r() - 0.5) * 0.7, s: 0.7 + r() * 0.6 })); } add('petal', tint(loose.clone(), color), list); }
  return parts;
}

/** The cloth: `thread` draws only the embroidery, white on black, so it can shine like gold. */
function cloth(thread) {
  return picture(4096, 4096, (g, w) => {
    const c = w / 2, k = w / 2048, gold = thread ? '#ffffff' : '#e9b45c';
    if (thread) { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); } else { const bg = g.createRadialGradient(c, c, 400, c, c, c * 1.3); bg.addColorStop(0, '#9a1c4a'); bg.addColorStop(1, '#5a0e36'); g.fillStyle = bg; g.fillRect(0, 0, w, w); }
    g.translate(c, c); g.scale(k, k);
    const petal = (R, n, len, wd, fill) => { for (let i = 0; i < n; i++) { g.save(); g.rotate((i / n) * 6.2832); g.beginPath(); g.moveTo(R, 0); g.quadraticCurveTo(R + len * 0.5, wd, R + len, 0); g.quadraticCurveTo(R + len * 0.5, -wd, R, 0); if (fill && !thread) { g.fillStyle = fill; g.fill(); } g.strokeStyle = gold; g.lineWidth = 4; g.stroke(); g.beginPath(); g.moveTo(R + len * 0.2, 0); g.lineTo(R + len * 0.8, 0); g.lineWidth = 2; g.stroke(); g.restore(); } };
    const dots = (R, n, s) => { g.fillStyle = gold; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, s, 0, 7); g.fill(); } };
    const circle = (R, lw) => { g.strokeStyle = gold; g.lineWidth = lw; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke(); };
    petal(400, 32, 100, 30, '#c2472a'); circle(510, 6); dots(530, 90, 6); circle(550, 4);
    petal(556, 44, 120, 34, '#b8224e'); petal(585, 44, 66, 14, '#e08a3a');
    dots(700, 72, 9); circle(724, 7); petal(732, 60, 104, 24, '#b8452c'); circle(850, 5); dots(872, 110, 5);
    petal(884, 72, 80, 18, '#a81a4a'); circle(976, 4); circle(986, 2);
    // Small motifs in the corners.
    for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) { const px = x * 78 + (y % 2 ? 39 : 0), py = y * 78; if (Math.hypot(px, py) < 1010) continue; g.save(); g.translate(px, py); g.fillStyle = gold; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.ellipse(9, 0, 7, 3, 0, 0, 7); g.fill(); } g.restore(); }
  });
}
export const images = () => ({ cloth: cloth(false), thread: cloth(true) });

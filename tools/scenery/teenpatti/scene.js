// The scenery of Teen Patti: an emerald table with a padded leather rail and velvet chairs on a damask carpet.

import { slab, rng } from '/games/kit/gfx.js';
import { drawSuit } from '/games/teenpatti/cards.js';
import { RX, RZ } from '/games/teenpatti/world.js';
import { THREE, tint, merge, collector, box, matrix, picture } from '../parts.js';

/** A profile [[distance outside the felt, height], ...] swept around the oval table. */
function rail(profile, seg = 360) {
  const p = new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48), pos = [], uv = [], idx = [];
  let along = 0;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    if (i) along += Math.hypot(Math.cos(a) * RX - Math.cos(a - 6.2832 / seg) * RX, Math.sin(a) * RZ - Math.sin(a - 6.2832 / seg) * RZ);
    p.forEach((q, j) => {
      pos.push(Math.cos(a) * (RX + q.x), q.y, Math.sin(a) * (RZ + q.x)); uv.push(along, j / 48);
      if (i && j) { const k = i * p.length + j, o = k - p.length; idx.push(o - 1, k - 1, o, o, k - 1, k); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function build() {
  const { parts, add } = collector(), GOLD = '#f0b850';
  // Rail, from the felt outwards: gold bead, padded leather, gold bead, polished wood.
  add('leather', tint(rail([[0.02, -0.05], [0.05, 0.14], [0.16, 0.30], [0.38, 0.38], [0.6, 0.31], [0.71, 0.14], [0.74, -0.05]]), '#5a1024'));
  add('wood', tint(rail([[0.72, 0], [0.78, 0.10], [0.95, 0.15], [1.12, 0.10], [1.22, -0.05], [1.24, -0.35], [1.12, -0.6], [0.9, -0.8], [0.5, -0.95]]), '#5e2811'));
  const bead = (o, y, r) => { const n = 24; return rail(Array.from({ length: n + 1 }, (_, i) => [o + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r])); };
  add('gold', tint(bead(0.0, 0.045, 0.05), GOLD)); add('gold', tint(bead(0.75, 0.10, 0.04), GOLD)); add('gold', tint(bead(1.21, -0.1, 0.035), GOLD));
  const studs = [], stitch = [];
  for (let i = 0; i < 96; i++) { const a = (i / 96) * 6.2832, b = new THREE.SphereGeometry(0.05, 20, 14); b.scale(1, 0.7, 1); b.translate(Math.cos(a) * (RX + 0.96), 0.155, Math.sin(a) * (RZ + 0.96)); studs.push(b); }
  add('gold', tint(merge(studs), GOLD));
  for (const o of [0.17, 0.59]) for (let i = 0; i < 260; i++) { const a = (i / 260) * 6.2832, b = slab(0.075, 0.012, 0.016, 0.005, 2); b.rotateY(-Math.atan2(Math.cos(a) * RZ, -Math.sin(a) * RX)); b.translate(Math.cos(a) * (RX + o), 0.312, Math.sin(a) * (RZ + o)); stitch.push(b); }
  add('thread', tint(merge(stitch), '#e8b86a'));

  // Chairs, where the game has its eight seats. Button-tufted backs.
  const pad = (w, h, d, r, cols, rows, depth, face) => {
    const g = new THREE.BoxGeometry(w, h, d, 72, 72, 72), p = g.attributes.position, v0 = new THREE.Vector3(), inner = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { // round the edges
      v0.fromBufferAttribute(p, i); inner.set(...[w, h, d].map((s, k) => THREE.MathUtils.clamp(v0.getComponent(k), r - s / 2, s / 2 - r)));
      v0.sub(inner).setLength(r).add(inner); p.setXYZ(i, v0.x, v0.y, v0.z);
    }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / w * cols, y = (face === 'y' ? p.getZ(i) / d : p.getY(i) / h) * rows, v = Math.pow(Math.abs(Math.sin((x + y) * Math.PI) * Math.sin((x - y) * Math.PI)), 0.4);
      if (face === 'y' && p.getY(i) > 0) p.setY(i, p.getY(i) - depth * (1 - v)); if (face === 'z') p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * depth * (1 - v));
    }
    g.computeVertexNormals(); return g;
  };
  const seat = pad(1.9, 0.5, 1.7, 0.2, 2, 2, 0.07, 'y'); seat.translate(0, -1.25, 0);
  const back = pad(2.05, 2.05, 0.46, 0.2, 3, 3, 0.07, 'z'); back.translate(0, -0.3, 0.98);
  const wood = [], nails = [];
  for (const x of [-1.02, 1.02]) { wood.push(box(0.2, 0.18, 1.75, 0.08, x, -0.8, 0.1)); wood.push(box(0.16, 0.7, 0.16, 0.05, x, -0.85, -0.65)); wood.push(box(0.17, 2.4, 0.2, 0.07, x, 0.66, 1.0)); }
  wood.push(box(2.2, 0.2, 0.26, 0.09, 0, 0.82, 1.0));
  for (let i = 0; i < 19; i++) { const b = new THREE.SphereGeometry(0.035, 14, 10); b.translate(-0.9 + i * 0.1, 0.68, 0.75); nails.push(b); }
  const at = [];
  for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + (i / 8) * 6.283; at.push(matrix(Math.cos(a) * (RX + 2.1), 0, Math.sin(a) * (RZ + 1.9), { ry: Math.PI / 2 - Math.atan2(Math.sin(a) * RX, Math.cos(a) * RZ * 1.5) })); }
  add('velvet', tint(merge([seat, back]), '#8a1434'), at); add('wood', tint(merge(wood), '#6a3012'), at); add('gold', tint(merge(nails), GOLD), at);
  return parts;
}

function felt() {
  return picture(4096, 2592, (g, w, h) => {
    const cx = w / 2, cy = h / 2, sx = cx / RX, sy = cy / RZ, k = w / 2048;
    const base = g.createRadialGradient(cx, cy, 60, cx, cy, cx); base.addColorStop(0, '#12804f'); base.addColorStop(0.6, '#0c6a42'); base.addColorStop(1, '#084c31');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const oval = (q, lw, c, dash = []) => { g.beginPath(); g.ellipse(cx, cy, cx - q * sx, cy - q * sy, 0, 0, 7); g.lineWidth = lw * k; g.strokeStyle = c; g.setLineDash(dash.map((d) => d * k)); g.stroke(); g.setLineDash([]); };
    oval(0.32, 8, '#e6b95c'); oval(0.42, 3, '#cfa550'); oval(2.62, 4, '#b9a052', [4, 16]);
    // A gold leaf every few steps between the two lines.
    for (let i = 0; i < 72; i++) { const a = (i / 72) * 6.2832; g.save(); g.translate(cx + Math.cos(a) * (cx - 0.62 * sx), cy + Math.sin(a) * (cy - 0.62 * sy)); g.rotate(Math.atan2(Math.sin(a) * RX, Math.cos(a) * RZ)); g.fillStyle = i % 2 ? '#c79c48' : '#0a5236'; g.beginPath(); g.ellipse(0, 0, 13 * k, 5 * k, 0, 0, 7); g.fill(); g.restore(); }
    g.save(); g.translate(cx, cy); g.scale(k, k); g.translate(0, -26); g.fillStyle = '#0b5237';
    g.font = '800 118px "Baloo 2", sans-serif'; g.textAlign = 'center'; g.fillText('TEEN  PATTI', 0, -134);
    [0, 1, 2, 3].forEach((s, i) => drawSuit(g, s, (i - 1.5) * 92, 268, 54, '#0b5237')); g.restore();
  });
}
function carpet() {
  return picture(2048, 2048, (g, w) => {
    g.fillStyle = '#4a0f22'; g.fillRect(0, 0, w, w); g.scale(2, 2);
    const motif = (x, y, k) => {
      g.save(); g.translate(x, y); g.strokeStyle = '#a8713a'; g.fillStyle = '#7c2436'; g.lineWidth = 5;
      for (const m of [1, -1]) for (const n of [1, -1]) { g.save(); g.scale(m, n); g.beginPath(); g.moveTo(0, -96); g.bezierCurveTo(60, -80, 74, -34, 34, -20); g.bezierCurveTo(8, -14, 10, -46, 32, -42); g.moveTo(0, -60); g.bezierCurveTo(26, -56, 26, -34, 0, -26); g.stroke(); g.beginPath(); g.ellipse(64, -76, 9, 22, 0.8, 0, 7); g.fill(); g.restore(); }
      drawSuit(g, k, 0, 0, 34, '#c08a44'); g.restore();
    };
    for (let j = 0; j <= 4; j++) for (let i = -1; i <= 4; i++) motif(i * 256 + (j % 2 ? 128 : 0), j * 256, (((i + 4) % 4) + j) % 4);
  });
}
export const images = () => ({ felt: felt(), carpet: carpet() });

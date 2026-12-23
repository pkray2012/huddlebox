// The scenery of Bumper Brawl: a floating carnival over a sea of clouds, and the arena's floor (painted here, given depth in render.py).

import { slab, rng, colorOf } from '/games/kit/gfx.js';
import { THREE, tint, merge, collector, lathe, picture } from '../parts.js';
import { clouds } from '../clouds.js';
import { CAMERA, SUN } from '/games/bumper/world.js';

/** A striped surface of revolution: `points` turned, with `n` stripes in two colors. */
function striped(points, n, a, b, opts) {
  const g = lathe(points, { seg: n * 8, ...opts }).toNonIndexed(), p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2);
    const c = colorOf(Math.floor((Math.atan2(z, x) / 6.28319 + 0.5) * n) % 2 ? a : b);
    for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** An island: lawn on top, rock tapering away below. Its lawn is at y = 0. */
function island(add, x, y, z, r, seed) {
  const q = rng(seed), rock = new THREE.CylinderGeometry(r, r * 0.12, r * 1.3, 48, 14, false), p = rock.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 3 + seed) * 0.06 + Math.sin(a * 7 + p.getY(i) * 1.4) * 0.05; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  rock.computeVertexNormals(); rock.translate(x, y - r * 0.65 - 0.3, z); add('rock', tint(rock, '#8a5a4c'));
  const lawn = new THREE.CylinderGeometry(r * 1.02, r * 0.98, 0.7, 64, 1), l = lawn.attributes.position;
  for (let i = 0; i < l.count; i++) { const a = Math.atan2(l.getZ(i), l.getX(i)), k = 1 + Math.sin(a * 3 + seed) * 0.06; l.setX(i, l.getX(i) * k); l.setZ(i, l.getZ(i) * k); }
  lawn.translate(x, y - 0.35, z); add('lawn', tint(lawn, '#58b84e'));
  for (let i = 0; i < 9; i++) { // bushy trees round the edge
    const a = q() * 6.28, d = r * (0.78 + q() * 0.14), s = 0.6 + q() * 0.5, tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
    const trunk = new THREE.CylinderGeometry(0.1 * s, 0.14 * s, 1.2 * s, 10); trunk.translate(tx, y + 0.6 * s, tz); add('wood', tint(trunk, '#6a4028'));
    const leaves = [];
    for (let k = 0; k < 7; k++) { const b = new THREE.IcosahedronGeometry(0.5 * s, 4); b.translate(tx + (q() - 0.5) * 0.9 * s, y + (1.3 + q() * 0.8) * s, tz + (q() - 0.5) * 0.9 * s); leaves.push(b); }
    add('leaf', tint(merge(leaves), q() < 0.3 ? '#ff8ab8' : '#4aa858'));
  }
}

function tent(add, x, y, z, r, a, b) {
  add('cloth', striped([[r * 0.98, 0], [r, r * 0.8]], 16, a, b, { crisp: true }).translate(x, y, z));
  add('cloth', striped([[r * 1.12, r * 0.74], [r * 1.08, r * 0.84], [r * 0.55, r * 1.2], [r * 0.2, r * 1.62], [0.02, r * 1.95]], 16, a, b).translate(x, y, z));
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1.2, 10); pole.translate(x, y + r * 1.95 + 0.5, z); add('gold', tint(pole, '#ffcf5a'));
  const flag = new THREE.PlaneGeometry(0.9, 0.5, 8, 1), p = flag.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 6) * 0.08);
  flag.computeVertexNormals(); flag.translate(x + 0.5, y + r * 1.95 + 0.85, z); add('cloth', tint(flag, a));
  for (let i = 0; i < 24; i++) { const l = new THREE.SphereGeometry(0.075, 10, 8), t = (i / 24) * 6.283; l.translate(x + Math.cos(t) * r * 1.13, y + r * 0.74, z + Math.sin(t) * r * 1.13); add('bulb', tint(l, '#ffd890')); }
}

function balloon(add, x, y, z, s, a, b) {
  const g = striped([[0.55, -4.3], [1.1, -3.6], [2.3, -1.9], [3, 0.2], [2.75, 1.6], [1.7, 2.75], [0.01, 3.15]], 16, a, b); g.scale(s, s, s); g.translate(x, y, z); add('cloth', g);
  const basket = slab(1, 0.8, 1, 0.14); basket.scale(s, s, s); basket.translate(x, y - 6.1 * s, z); add('wood', tint(basket, '#a8683a'));
  for (const i of [-1, 1]) for (const k of [-1, 1]) { const rope = new THREE.CylinderGeometry(0.025 * s, 0.025 * s, 1.2 * s, 6); rope.translate(x + i * 0.42 * s, y - 4.8 * s, z + k * 0.42 * s); add('wood', tint(rope, '#5a3a20')); }
}

export function build() {
  const { parts, add } = collector();
  // The big wheel.
  island(add, 21, -15, -26, 9, 2);
  const wheel = [], turn = new THREE.Matrix4().makeRotationY(-0.35).setPosition(21, -4.2, -27), put = (n, g) => { g.applyMatrix4(turn); add(n, g); };
  for (const z of [-0.9, 0.9]) for (const [R, t] of [[9, 0.17], [8.3, 0.08], [4.5, 0.1]]) { const o = new THREE.TorusGeometry(R, t, 16, 160); o.translate(0, 0, z); wheel.push(o); }
  for (let i = 0; i < 12; i++) for (const z of [-0.9, 0.9]) { const b = new THREE.CylinderGeometry(0.06, 0.06, 18, 10); b.rotateZ((i / 12) * Math.PI); b.translate(0, 0, z); wheel.push(b); }
  put('white', tint(merge(wheel), '#fff2fa'));
  const hub = new THREE.CylinderGeometry(0.8, 0.8, 2.6, 40); hub.rotateX(Math.PI / 2); put('gold', tint(hub, '#ffcf5a'));
  for (let i = 0; i < 48; i++) for (const z of [-1.1, 1.1]) { const a = (i / 48) * 6.283, l = new THREE.SphereGeometry(0.13, 12, 8); l.translate(Math.cos(a) * 9, Math.sin(a) * 9, z); put('bulb', tint(l, i % 2 ? '#ffd890' : '#ff8ad0')); }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283 + 0.12, c = ['#ff4f7a', '#ffc62e', '#3fc0ff', '#6ae08a'][i % 4], x = Math.cos(a) * 9, y = Math.sin(a) * 9 - 1.1;
    put('gloss', tint(lathe([[0.02, -0.75], [0.7, -0.62], [0.95, -0.1], [0.97, 0.1]], { seg: 40 }).translate(x, y, 0), c));
    put('gloss', tint(lathe([[1.12, 0.92], [0.8, 1.2], [0.02, 1.45]], { seg: 40 }).translate(x, y, 0), c));
    for (const k of [0, 1, 2, 3]) { const p = new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), t = k * 1.571 + 0.78; p.translate(x + Math.cos(t) * 0.85, y + 0.5, Math.sin(t) * 0.85); put('gold', tint(p, '#ffcf5a')); }
  }
  for (const s of [-1, 1]) for (const z of [-1.6, 1.6]) { const l = slab(0.42, 12, 0.42, 0.1); l.translate(0, -12, 0); l.rotateZ(s * 0.42); l.translate(0, 0.2, z); put('gloss', tint(l, '#9a6ae0')); }
  tent(add, 14.5, -15, -21.5, 1.9, '#ff4f6a', '#fff4e8'); tent(add, 26.5, -15, -20.5, 1.7, '#3fa8ff', '#fff4e8'); tent(add, 19.5, -15, -19.5, 1.3, '#ffb52e', '#fff4e8');
  // A big top on the left, more islands further off.
  island(add, -24, -15, -21, 7.5, 5); tent(add, -24, -15, -22.5, 4.1, '#ff3f6e', '#fff4e8'); tent(add, -19.2, -15, -18.4, 1.3, '#8a5af0', '#fff4e8'); tent(add, -27.6, -15, -16.6, 1.4, '#ffb52e', '#fff4e8');
  island(add, -3, -18, -46, 6, 9); tent(add, -4.4, -18, -46, 2.4, '#3fc0a8', '#fff4e8'); tent(add, 0, -18, -44, 1.5, '#ff7a4a', '#fff4e8');
  island(add, 26, -17, -3, 4.2, 11); tent(add, 26.4, -17, -3.4, 1.7, '#ff5fb0', '#fff4e8');
  island(add, -26, -18, 1, 4, 13); tent(add, -26, -18, 0.6, 1.6, '#4fb0ff', '#fff4e8');
  balloon(add, -12.5, -8, -34, 1, '#3fb8ff', '#ffffff'); balloon(add, 8, -9, -40, 0.9, '#ffb52e', '#ff5f4a'); balloon(add, -31, -7, -36, 1.1, '#ff5f9a', '#fff2d8');
  balloon(add, -20.5, -11, -7.5, 0.62, '#8a5af0', '#ffd23f'); balloon(add, 21.5, -11, 5, 0.6, '#ff4f6a', '#fff2d8');
  return parts;
}

/** The arena's floor from above, one picture for its colors and one for its height. */
function floor(paint) {
  return picture(2048, 2048, (g, w) => {
    const c = w / 2, disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, c * r, 0, 7); g.fill(); }, hoop = (r, lw, f) => { g.strokeStyle = f; g.lineWidth = lw; g.beginPath(); g.arc(0, 0, c * r, 0, 7); g.stroke(); };
    const wedge = (i, n, r0, r1, f) => { g.fillStyle = f; g.beginPath(); g.arc(0, 0, c * r1, (i / n) * 6.28319, ((i + 1) / n) * 6.28319 + 0.002); g.arc(0, 0, c * r0, ((i + 1) / n) * 6.28319 + 0.002, (i / n) * 6.28319, true); g.closePath(); g.fill(); };
    const star = (r, k, n, f, a0 = -Math.PI / 2) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = a0 + (i / n) * Math.PI, q = c * (i % 2 ? r * k : r); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); };
    const [violet, cream, gold, pink, deep] = paint ? ['#6b48cf', '#f3e8f8', '#e8a83a', '#f04a94', '#38207e'] : ['#808080', '#808080', '#c8c8c8', '#9a9a9a', '#707070'];
    g.fillStyle = violet; g.fillRect(0, 0, w, w); g.translate(c, c);
    for (let i = 0; i < 24; i++) wedge(i, 24, 0.3, 1, i % 2 ? violet : cream);
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * 6.28319; g.save(); g.rotate(a); g.translate(c * 0.83, 0); g.scale(1, 0.8); star(0.036, 0.42, 5, i % 2 ? gold : violet, 0); g.restore(); }
    g.lineCap = 'butt'; const seam = paint ? 'rgba(40,14,90,.55)' : '#303030';
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28319; g.strokeStyle = seam; g.lineWidth = 3; g.beginPath(); g.moveTo(Math.cos(a) * c * 0.3, Math.sin(a) * c * 0.3); g.lineTo(Math.cos(a) * c, Math.sin(a) * c); g.stroke(); }
    for (const [r, lw, f] of [[0.985, 30, gold], [0.68, 34, pink], [0.68, 10, gold], [0.42, 14, gold]]) { hoop(r, lw + 6, seam); hoop(r, lw, f); }
    hoop(0.55, 3, seam); hoop(0.83 + 0.07, 3, seam); hoop(0.83 - 0.07, 3, seam);
    disc(0.305, seam); disc(0.3, gold); disc(0.282, deep);
    star(0.262, 0.45, 5, gold); star(0.2, 0.45, 5, paint ? '#ffd676' : '#e8e8e8');
    for (let i = 0; i < 48; i++) { const a = ((i + 0.5) / 48) * 6.28319, r = i % 2 ? 0.955 : 0.645; for (const [q, f] of [[9, seam], [7, paint ? '#f6d48a' : '#ffffff']]) { g.fillStyle = f; g.beginPath(); g.arc(Math.cos(a) * c * r, Math.sin(a) * c * r, q, 0, 7); g.fill(); } }
  });
}
const sea = (w) => picture(w, w * 9 / 16, (g, W, H) => {
  g.fillStyle = '#5a4cc0'; g.fillRect(0, 0, W, H);
  g.drawImage(clouds({ camera: CAMERA, sun: SUN, top: -15, bottom: -31, shade: '#7a62c4', blush: '#e58cc0', light: '#fff0e2', w }), 0, 0);
});
export const images = (w = 1920) => ({ clouds: sea(w), floor: floor(true), height: floor(false) });

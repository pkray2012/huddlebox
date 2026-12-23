// The scenery of Snakes & Ladders as a 3D model: far more detail than a TV could draw live.
// It runs only on a developer's computer. export.cjs saves it, render.py turns it into board.webp.
// The game itself draws just the pieces, the die and the sparks on top (public/games/ladders/world.js).
//
// Every part is { name, geo, at?: [matrix...] }; render.py gives each name its material.

import { THREE, slab, tint, merge, rng } from '/games/kit/gfx.js';
import { SIZE, LADDERS, SNAKES } from '/games/ladders/board.js';
import { squareAt, snakePath, snakeShape } from '/games/ladders/world.js';

const SKINS = [['#e8413c', '#ffcf4a', '#7a1420'], ['#8a4be0', '#ff9ad8', '#3a1a78'], ['#1fa86a', '#e6ff6a', '#0a5a3c'], ['#ff8a1f', '#fff0a8', '#8a3a08'], ['#2f7de0', '#8af0ff', '#123a8a'], ['#d8329a', '#ffe06a', '#6a0f58'], ['#5a9a1c', '#f4ff9a', '#2a520a'], ['#c8502a', '#ffd9a0', '#5a1c10']];
const TONES = ['#ffd98a', '#7fd096', '#ff9f63', '#74baf0', '#f583a8'];

const setColors = (g, fn) => {
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) { fn(c, i); c.toArray(col, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};

function snake(head, tail, [base, spot, dark]) {
  const N = 420, ring = 40, P = snakePath(head, tail, N), pos = [], col = [], uv = [], idx = [];
  const cb = new THREE.Color(base), cs = new THREE.Color(spot), cd = new THREE.Color(dark), belly = new THREE.Color('#fff2cf'), c = new THREE.Color();
  let along = 0;
  P.forEach((p, i) => {
    const t = i / N, q = P[Math.min(N, i + 1)], o = P[Math.max(0, i - 1)];
    let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    if (i) along += Math.hypot(p.x - o.x, p.z - o.z);
    const { r, y } = snakeShape(t);
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * Math.PI * 2, side = Math.sin(a), up = Math.cos(a);
      pos.push(p.x - tz * side * r, y + up * r * 0.92, p.z + tx * side * r);
      uv.push(along, j / ring);
      const u = (t * 91) / 7, d = Math.abs((u % 1) - 0.5) * 2 + Math.abs(side) * 1.1;
      const edge = (v, at) => THREE.MathUtils.smoothstep(v, at - 0.05, at + 0.05);
      if (up > -0.05) c.copy(cs).lerp(cd, edge(d, 0.62)).lerp(cb, edge(d, 0.92)); else c.copy(cb).lerp(belly, edge(-up, 0.35));
      col.push(c.r, c.g, c.b);
      if (i && j < ring) { const k = i * (ring + 1) + j; idx.push(k - ring - 1, k - ring, k, k, k - ring, k + 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();

  const h0 = P[0], h1 = P[18], a = Math.atan2(h0.z - h1.z, h0.x - h1.x), y = snakeShape(0).y + 0.08;
  const skin = [], eyes = [];
  const ball = (r, sx, sy, sz, x, yy, z, color, to = skin) => { const s = new THREE.SphereGeometry(r, 64, 48); s.scale(sx, sy, sz); s.translate(x, yy, z); to.push(tint(s, color)); };
  ball(0.25, 1.25, 0.72, 0.98, 0, 0, 0, base);
  ball(0.16, 1.2, 0.7, 1.05, 0.22, -0.03, 0, base);
  ball(0.2, 1.1, 0.8, 0.8, -0.05, 0.045, 0, spot);
  for (const s of [-1, 1]) {
    ball(0.1, 1, 1, 1, 0.085, 0.115, s * 0.13, base);
    ball(0.09, 1, 1, 1, 0.105, 0.135, s * 0.138, '#fffdf2', eyes);
    ball(0.052, 1, 1, 1, 0.15, 0.17, s * 0.152, '#0a060c', eyes);
    ball(0.014, 1, 1, 1, 0.172, 0.215, s * 0.14, '#ffffff', eyes);
    ball(0.018, 1, 0.8, 1, 0.385, 0.02, s * 0.06, dark);
    const f = slab(0.14, 0.012, 0.022, 0.005); f.rotateY(-s * 0.5); f.translate(0.62, -0.06, s * 0.035); eyes.push(tint(f, '#ff2f55'));
  }
  const tongue = slab(0.24, 0.012, 0.028, 0.005); tongue.translate(0.46, -0.06, 0); eyes.push(tint(tongue, '#ff2f55'));
  const put = (list) => { const m = merge(list); m.rotateY(-a); m.translate(h0.x, y, h0.z); return m; };
  return { body: g, head: put(skin), eyes: put(eyes) };
}

function ladder(from, to) {
  const a = squareAt(from), b = squareAt(to), dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) + 0.35, wood = [], rope = [], r = rng(from);
  const pole = (r1, r2, l) => { const c = new THREE.CylinderGeometry(r1, r2, l, 28, 24); const p = c.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getY(i) * 5 + from) * 0.05; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } return c; };
  for (const s of [-1, 1]) {
    const rail = pole(0.052, 0.062, len); rail.rotateZ(Math.PI / 2); rail.translate(0, 0, s * 0.2); wood.push(tint(rail, s < 0 ? '#b9772f' : '#c98a3c'));
    for (const e of [-1, 1]) { const cap = new THREE.SphereGeometry(0.074, 32, 24); cap.translate((e * len) / 2, 0, s * 0.2); wood.push(tint(cap, '#e8b45a')); }
  }
  const n = Math.round(len / 0.33);
  for (let i = 1; i < n; i++) {
    const x = -len / 2 + (i / n) * len;
    const rung = pole(0.036, 0.036, 0.46); rung.rotateY(r() * 6); rung.rotateX(Math.PI / 2); rung.rotateY((r() - 0.5) * 0.1); rung.translate(x, 0.01, 0); wood.push(tint(rung, r() > 0.5 ? '#e0a95c' : '#d39a4e'));
    for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) { const t = new THREE.TorusGeometry(0.063, 0.014, 12, 32); t.rotateY(Math.PI / 2 + k * 0.12); t.translate(x + k * 0.024, 0, s * 0.2); rope.push(tint(t, '#d8bf94')); }
  }
  const put = (list) => { const g = merge(list); g.rotateY(-Math.atan2(dz, dx)); g.translate((a.x + b.x) / 2, 0.2, (a.z + b.z) / 2); return g; };
  return { wood: put(wood), rope: put(rope) };
}

/** One long leaf, folded along its middle, arching to the ground. uv.x runs to the tip, uv.y across. */
function leaf(len, wd, c1, c2, seed) {
  const pos = [], idx = [], col = [], uv = [], a = new THREE.Color(c1), b = new THREE.Color(c2), c = new THREE.Color(), r = rng(seed), wob = r() * 6, L = 36, W = 12;
  for (let i = 0; i <= L; i++) {
    const k = i / L, w = wd * Math.pow(Math.sin(Math.pow(k, 0.72) * Math.PI), 0.85) + 0.004, y = 0.55 * len * Math.sin(k * 2.0) * (1 - k * 0.45), x = len * k;
    for (let j = 0; j <= W; j++) {
      const s = (j / W) * 2 - 1, f = Math.abs(s);
      pos.push(x, y - w * 0.28 * Math.pow(f, 1.4) + Math.sin(k * 17 + wob + s) * 0.02 * f, s * w);
      uv.push(k, j / W);
      c.copy(a).lerp(b, 0.12 + k * 0.4 + (f < 0.1 ? 0.55 : 0)); col.push(c.r, c.g, c.b);
      if (i && j < W) { const q = i * (W + 1) + j, o = q - W - 1; idx.push(o, o + 1, q, q, o + 1, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function flower(petals, len, wide) {
  const list = [], heart = [];
  for (let i = 0; i < petals; i++) {
    const p = leaf(len, wide, '#ffffff', '#ffffff', i + 1); p.scale(1, 0.55, 1); p.rotateX(((i % 2) - 0.5) * 0.16); p.rotateY((i / petals) * 6.283); list.push(p);
  }
  const h = new THREE.SphereGeometry(len * 0.2, 32, 20); h.scale(1, 0.7, 1); h.translate(0, len * 0.1, 0); heart.push(tint(h, '#ffc21f'));
  for (let i = 0; i < 14; i++) { const d = new THREE.SphereGeometry(len * 0.035, 12, 8); d.translate(Math.cos(i * 2.4) * len * 0.13, len * 0.23, Math.sin(i * 2.4) * len * 0.13); heart.push(tint(d, '#d8720a')); }
  return [merge(list), merge(heart)];
}

function rock(seed) {
  const g = new THREE.IcosahedronGeometry(0.6, 24), p = g.attributes.position, r = rng(seed), v = new THREE.Vector3(), cuts = Array.from({ length: 16 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.4 + r() * 0.16]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const k = v.dot(n) - d; if (k > 0) v.addScaledVector(n, -k * 0.93); } p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return tint(g, '#8f9484');
}

/** Everything painted flat on the tiles: numbers, rims and the crown. Transparent elsewhere. */
function decals(N = 4096) {
  const U = N / 10, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  for (let n = 1; n <= SIZE; n++) {
    const p = squareAt(n), x = (p.x + 4.5) * U, y = (p.z + 4.5) * U;
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = U * 0.018; g.beginPath(); g.roundRect(x + U * 0.1, y + U * 0.1, U * 0.8, U * 0.8, U * 0.1); g.stroke();
    if (n < SIZE) { g.font = `800 ${U * 0.36}px "Baloo 2"`; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#331a0c'; g.fillText(String(n), x + U * 0.16, y + U * 0.14); }
  }
  const f = squareAt(SIZE), x = (f.x + 4.5) * U, y = (f.z + 4.5) * U, k = U / 156;
  g.fillStyle = '#7a3a04'; g.beginPath(); [[28, 104], [22, 50], [52, 78], [78, 34], [104, 78], [134, 50], [128, 104]].forEach(([a, b], i) => (i ? g.lineTo(x + a * k, y + b * k) : g.moveTo(x + a * k, y + b * k))); g.closePath(); g.fill();
  g.fillRect(x + 28 * k, y + 110 * k, 100 * k, 12 * k);
  return c.toDataURL('image/png');
}

export function build() {
  const parts = [], add = (name, geo, at) => parts.push({ name, geo, at }), r = rng(8);
  Object.entries(SNAKES).forEach(([h, t], i) => { const s = snake(+h, t, SKINS[i % SKINS.length]); add('snake', s.body); add('skin', s.head); add('eyes', s.eyes); });
  Object.entries(LADDERS).forEach(([a, b]) => { const l = ladder(+a, b); add('wood', l.wood); add('rope', l.rope); });

  // Board: a stone base, a dark wooden tray and a hundred rounded tiles whose tops are at height 0.
  const c = new THREE.Color();
  const box = (w, h, d, rad, x, top, z) => { const g = slab(w, h, d, rad, 8); g.translate(x, top - h, z); return g; };
  add('stone', tint(box(11.3, 0.5, 11.3, 0.16, 0, -0.05, 0), '#a9a58c'));
  for (const [w, d, x, z] of [[10.66, 0.26, 0, -5.2], [10.66, 0.26, 0, 5.2], [0.26, 10.66, -5.2, 0], [0.26, 10.66, 5.2, 0]]) add('trim', tint(box(w, 0.2, d, 0.06, x, 0.06, z), '#6b3a18'));
  for (const x of [-1, 1]) for (const z of [-1, 1]) { add('brass', tint(box(0.42, 0.24, 0.42, 0.07, x * 5.2, 0.09, z * 5.2), '#ffb84a')); const k = new THREE.SphereGeometry(0.085, 32, 24); k.scale(1, 0.6, 1); k.translate(x * 5.2, 0.09, z * 5.2); add('brass', tint(k, '#ffd98a')); }
  add('grout', tint(box(10.3, 0.1, 10.3, 0.02, 0, -0.035, 0), '#3a2716'));
  add('stone', tint(box(1.15, 0.48, 1.4, 0.16, -6.2, -0.01, 4.5), '#b5b097'));
  for (let n = 1; n <= SIZE; n++) {
    const p = squareAt(n), g = box(0.955, 0.12, 0.955, 0.045, p.x, 0, p.z);
    c.set(n === SIZE ? '#ffc637' : TONES[(n * 2 + Math.floor((n - 1) / 10)) % 5]); const k = 0.94 + r() * 0.1; c.multiplyScalar(k);
    add(n === SIZE ? 'gold' : 'tile', setColors(g, (o) => o.copy(c)));
  }
  // A flat stone for the die.
  const dish = new THREE.CylinderGeometry(1.25, 1.32, 0.3, 96, 1); dish.translate(-6.75, -0.70, 1.9); add('stone', tint(dish, '#a39f86'));

  const m = (x, y, z, ry, s, rx = 0, rz = 0, sy = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s * sy, s)).elements.slice();
  // Same clearing as before: nothing over the board, the start stone or the die.
  const spot = (pad = 0) => { for (;;) { const x = (r() - 0.5) * 32, z = (r() - 0.62) * 26; if ((Math.abs(x) > 6.9 + pad || Math.abs(z) > 6.8 + pad) && !(x < -5.4 && x > -9 - pad && z > -0.6 - pad) && z < 7.6) return [x, z]; } };
  const kinds = [['#0b4a22', '#1f8a3c', 1.9, 0.42, 11], ['#0a4436', '#15745a', 2.3, 0.34, 9], ['#2f6a10', '#7ab82e', 1.7, 0.3, 13], ['#174f16', '#4a9a2a', 1.3, 0.5, 9]];
  kinds.forEach(([a, b, len, wd, count], q) => {
    const at = [], bunch = [];
    for (let i = 0; i < count; i++) { const g = leaf(len * (0.7 + r() * 0.5), wd * (0.85 + r() * 0.4), a, b, i + q * 20); g.rotateZ((r() - 0.3) * 0.35); g.rotateY((i / count) * 6.283 + r() * 0.5); bunch.push(g); }
    for (let i = 0; i < 34; i++) { const [x, z] = spot(q === 1 ? 0.5 : 0.1); if (z > 6 && Math.abs(x) < 7.4) continue; at.push(m(x, -0.62, z, r() * 6.28, 0.6 + r() * 0.75)); }
    add('leaf', merge(bunch), at);
  });
  [['#ff4f8a', 6, 0.42, 0.13], ['#ffa21e', 7, 0.36, 0.09], ['#ffffff', 8, 0.32, 0.07], ['#b070ff', 5, 0.4, 0.15]].forEach(([color, n, len, wide]) => {
    const [petals, heart] = flower(n, len, wide), at = [];
    for (let i = 0; i < 24; i++) { const [x, z] = spot(-0.2); at.push(m(x, 0.15 + r() * 0.6, z, r() * 6, 0.8 + r() * 0.8, 0.2 + r() * 0.5, (r() - 0.5) * 0.7)); }
    add('petal', tint(petals, color), at); add('heart', heart, at);
  });
  for (let q = 0; q < 4; q++) { const at = []; for (let i = 0; i < 9; i++) { const [x, z] = spot(-0.35); at.push(m(x, -0.5, z, r() * 6, 0.35 + r() * 0.85, r(), r(), 0.75)); } add('rock', rock(q + 3), at); }
  return parts;
}

/** Pictures the materials use. */
export const images = () => ({ decals: decals() });

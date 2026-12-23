// The scenery of Jetstorm's five arenas: their platforms and everything behind them.
// Units: 40 game pixels = 1. The fight happens on the plane z = 0, the floor's top is y = 0.
//
//     node tools/scenery/export.cjs jetpack/<arena> <folder>

import { rng, makeNoise, slab } from '/games/kit/gfx.js';
import { MAPS } from '/games/jetpack/map.js';
import { U, X, Y, MOVER } from '/games/jetpack/arenas.js';
import { CAMERA } from '/games/jetpack/world.js';
import { clouds } from '../clouds.js';
import { THREE, tint, merge, collector, lathe, tower, picture } from '../parts.js';

const DEPTH = 2.8;   // how deep platforms are, front to back
const PINK = '#ff4fb8', CYAN = '#3fe8ff';

const at = (g, x, y, z = 0) => { g.translate(x, y, z); return g; };
const box = (w, h, d, color, x, y, z = 0, r = 0.05) => tint(at(slab(w, h, d, r, 3), x, y, z), color);

/** A box pushed around by noise: rock, ice or earth. Bottom at y = 0. */
function rocky(w, h, d, { amp = 0.25, seed = 1, seg = 0.7, taper = 0, flatTop = true, ends = 0 } = {}) {
  const n = makeNoise(seed, 32);
  const g = new THREE.BoxGeometry(w, h, d, Math.min(330, Math.max(2, Math.round(w / seg))), Math.max(2, Math.round(h / seg)), Math.max(2, Math.round(d / seg)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = (y / h + 0.5), top = flatTop && k > 0.99;
    const a = (n(x * 1.3 + 40, y * 1.3 + z * 2.1 + 40) - 0.5) * 2 * amp, b = (n(x * 1.7 + 90, z * 1.7 + y + 70) - 0.5) * 2 * amp;
    const s = 1 - taper * (1 - k);
    x *= s; z *= s;
    x += a * (top ? 0.4 : 1); z += b * (top ? 0.4 : 1);
    if (!top) y += b * 0.8;
    if (ends) y += Math.max(0, Math.abs(x) / (w / 2) - 0.4) * ends * (1 - k);
    p.setXYZ(i, x, y + h / 2, z);
  }
  const f = g.toNonIndexed(); f.computeVertexNormals();
  return f;
}

/** Color each triangle by its height and slope. */
function shade(g, fn) {
  const p = g.attributes.position, nn = g.attributes.normal, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { col.set(fn(p.getX(i), p.getY(i), p.getZ(i), nn.getY(i))); col.toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}


// ---- What stands behind the platforms ---------------------------------------------------
// Each adds its parts, named after the materials in render.py.

/** Ground seen edge-on: height(x, z) over a grid that gets coarser with distance. */
function land(w, near, far, height, nx = 520, nz = 260) {
  const g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.5 - p.getY(i), z = near + (far - near) * k ** 1.5, x = p.getX(i) * w * (0.45 + 0.55 * k); p.setXYZ(i, x, height(x, z), z); }
  g.computeVertexNormals();
  return g;
}
const ridged = (n, x, y, oct = 6) => { let a = 0.5, s = 0, t = 1; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(n(x, y) * 2 - 1); s += v * v * a * t; t = Math.min(1, v * 1.6); x = x * 2.03 + 11.3; y = y * 2.03 + 7.1; a *= 0.5; } return s; };
const spot = (x, y, z, s = 1, turn = 0, sy = s) => new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(s, sy, s)).setPosition(x, y, z).toArray();

function neonScene(add) {
  const r = rng(12), tones = ['#5a5090', '#6a4a8a', '#46569a', '#7a4a80'];
  for (let row = 0; row < 6; row++) for (let i = 0; i < 22; i++) {
    const w = 5 + r() * 5, x = (i - 10.5) * (6.2 + row * 2.2) + r() * 3, z = -18 - row * 21 - r() * 8, h = 30 + (row ? 5 : -8) + r() ** 1.7 * (20 + row * 6), c = tones[i % 4], q = Math.floor(r() * 50);
    add('tower', tower(x, -34, z, w, h, w, c, q));
    let top = h - 34;
    if (r() < 0.55) { add('tower', tower(x, top, z, w * 0.66, 2 + r() * 5, w * 0.66, c, q + 3)); top += 2; }
    for (const e of [-1, 1]) add('trim', box(0.22, h, 0.3, '#2c2658', x + e * w * 0.5, -34, z + w * 0.5));
    for (let k = 0; k < 3; k++) add('trim', box(0.7 + r(), 0.5 + r(), 0.8, '#2c2658', x + (r() - 0.5) * w * 0.7, h - 34, z + w * 0.3));
    if (r() < 0.5) { add('trim', tint(at(new THREE.CylinderGeometry(0.05, 0.12, 7, 8), x, top + 3, z), '#2c2658')); add('glow', tint(at(new THREE.SphereGeometry(0.2, 12, 8), x, top + 6.6, z), '#ff3a4a')); }
    if (r() < 0.45) add('glow', box(0.16, h * 0.8, 0.16, [PINK, CYAN, '#9a6aff', '#ffb040'][Math.floor(r() * 4)], x + (r() < 0.5 ? -1 : 1) * w * 0.51, -34 + h * 0.18, z + w * 0.53));
  }
  BOARDS.forEach(([, , , , x, y, s], i) => {
    const z = -12 - (i % 2) * 1.4, turn = (i % 2 ? -1 : 1) * 0.16, m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z), put = (n, g) => add(n, g.applyMatrix4(m));
    put(`board${i}`, tint(at(new THREE.PlaneGeometry(s, s * 0.5625), 0, 0, 0.1), '#ffffff'));
    put('trim', box(s + 0.4, s * 0.5625 + 0.4, 0.3, '#2c2658', 0, -s * 0.28 - 0.2, -0.22));
    for (const e of [-0.3, 0.3]) put('trim', box(0.3, 30, 0.3, '#2c2658', s * e, -30, -0.5));
    for (let k = 0; k < 5; k++) { put('trim', box(0.07, 0.07, 0.8, '#2c2658', (k - 2) * s * 0.2, s * 0.28 + 0.3, 0.3)); put('glow', box(0.4, 0.09, 0.16, '#fff0c8', (k - 2) * s * 0.2, s * 0.28 + 0.24, 0.7)); }
  });
}
const BOARDS = [['JET', 'COLA', '#ff4fb8', '#ffe45e', -20, 16.5, 7], ['ドラゴン', 'NOODLE', '#ff5a3a', '#fff2c8', -8.6, 8.5, 5.6], ['NOVA', 'MOTORS', '#2ac8ff', '#ffffff', 6, 18.2, 6.4], ['24H', 'ARCADE', '#8a5aff', '#8affea', 14.5, 9.5, 5.6], ['STORM', 'FM 98', '#2ad88a', '#f4ffe0', 24, 17, 7]];

function lavaScene(add) {
  const r = rng(5), n = makeNoise(31, 64);
  const lake = new THREE.PlaneGeometry(420, 200, 1, 1).rotateX(-Math.PI / 2); add('lake', tint(at(lake, 0, -3.4, -104), '#ffffff'));
  // The volcano: a cone with gullies.
  const cone = new THREE.CylinderGeometry(9, 78, 52, 360, 120, true), p = cone.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = p.getY(i) / 52 + 0.5, R = Math.hypot(p.getX(i), p.getZ(i)), s = 9 + (R - 9) * (0.55 + 0.45 * (1 - k)) + (ridged(n, (a + 4) * 5, k * 2 + 3) - 0.5) * 11 * (1 - k * 0.7); p.setXYZ(i, Math.cos(a) * s, p.getY(i) + (n(a * 6 + 30, 5) - 0.5) * 5 * k, Math.sin(a) * s); }
  cone.computeVertexNormals(); add('volcano', tint(at(cone, 6, 20, -170), '#4a2028'));
  for (let i = 0; i < 19; i++) {
    const z = -9 - r() * 46, side = i % 2 ? 1 : -1, x = side * (3 + r() * 32) * (1 - z / 70), h = 7 + r() * 16, w = 2.5 + r() * 3.5;
    const c = rocky(w, h, w, { amp: 0.7, seed: 50 + i, seg: 0.2, taper: -0.5, flatTop: false }); c.rotateX(Math.PI); add('crag', tint(at(c, x, h - 4, z), '#5a3436'));
  }
  for (let i = 0; i < 15; i++) { const h = 3 + r() * 6, c = rocky(3 + r() * 3, h, 3, { amp: 0.5, seed: 90 + i, seg: 0.2, taper: 0.9, flatTop: false }); add('crag', tint(at(c, (i - 7) * 6.4 + r() * 3, 27.8 - h * 0.7, -8 - r() * 9), '#4a2a30')); }
  for (const [x, z, w, h] of [[-20, -15, 3, 26], [19.5, -17, 3.6, 28], [-3, -30, 2.6, 24]]) {
    const cliff = rocky(w + 7, h + 5, 4, { amp: 1, seed: 7 + w * 10, seg: 0.9 }); add('crag', tint(at(cliff, x, -5, z - 2.9), '#5a3236'));
    const f = new THREE.CylinderGeometry(w / 2, w / 2 + 0.35, h, 64, 60, true, -Math.PI / 2, Math.PI); f.scale(1, 1, 0.4); add('fall', tint(at(f, x, h / 2 - 4, z), '#ffffff'));
  }
}

function frostScene(add) {
  const r = rng(9), n = makeNoise(77, 64), m = makeNoise(5, 64);
  add('peaks', tint(land(420, -4, -210, (x, z) => {
    const far = Math.min(1, Math.max(0, (-z - 34) / 70)), wall = far * far * (3 - 2 * far);
    return -4.6 + n.fbm(x / 13 + 30, z / 13 + 30, 4) * 3.4 + wall * (ridged(m, x / 62 + 20, z / 62 + 20, 7) * 62 - 12);
  }, 900, 420), '#ffffff'));
  for (const [x, z, s] of [[-13, -14, 3.6], [-5.5, -17, 2.6], [12, -15, 4], [20.5, -19, 3]]) {
    add('hull', tint(at(new THREE.SphereGeometry(s, 64, 32, 0, 6.2832, 0, 1.58), x, -1.2, z), '#eef4ff'));
    for (let i = 0; i < 8; i++) { const t = new THREE.TorusGeometry(s * 1.004, 0.05, 8, 60, Math.PI); t.rotateY((i / 8) * Math.PI); add('paint', tint(at(t, x, -1.2, z), '#9fb4d8')); }
    for (const [h, k] of [[0.55, 0.835], [0.1, 0.995]]) add('paint', tint(at(new THREE.TorusGeometry(s * k, 0.06, 8, 90).rotateX(Math.PI / 2), x, -1.2 + s * h, z), '#9fb4d8'));
    add('paint', tint(at(new THREE.CylinderGeometry(s * 1.05, s * 1.12, 1.7, 64), x, -1.7, z), '#ff6a34'));
    for (let i = 0; i < 7; i++) { const a = -1.2 + i * 0.4, w = box(0.62, 0.5, 0.12, '#ffce7a', 0, 0, 0, 0.1); w.rotateX(-0.28); w.rotateY(a); add('glow', at(w, x + Math.sin(a) * s * 0.965, -1.2 + s * 0.2, z + Math.cos(a) * s * 0.965)); }
    add('hull', tint(at(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 32), x, -1.2 + s, z), '#d8e2f4')); add('glow', tint(at(new THREE.SphereGeometry(0.18, 16, 10), x, -0.7 + s, z), '#7affea'));
  }
  for (const [x, z] of [[-9.3, -15.5], [16.3, -17]]) { const c = new THREE.CapsuleGeometry(0.75, 6, 10, 32); c.rotateZ(Math.PI / 2); add('hull', tint(at(c, x, -0.9, z), '#d8e4f6')); for (let k = -2; k <= 2; k++) { const o = new THREE.TorusGeometry(0.77, 0.07, 8, 40); o.rotateY(Math.PI / 2); add('paint', tint(at(o, x + k * 1.3, -0.9, z), '#ff6a34')); } }
  for (const [x, z, h] of [[-16.8, -15, 13], [7.4, -16, 11]]) {
    for (const [a, b] of [[-1, -1], [1, -1], [0, 1]]) { const leg = new THREE.CylinderGeometry(0.05, 0.07, h, 8); leg.translate(0, h / 2, 0); leg.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-b * 0.035, 0, a * 0.035))); add('paint', tint(at(leg, x + a * 0.5, -2, z + b * 0.5), '#ff6a34')); }
    for (let k = 1; k < h; k += 1) { const w = 1 - (k / h) * 0.75; add('paint', box(w, 0.05, 0.05, '#e8ecf8', x, k - 2, z - 0.4 * w)); const d = box(w * 1.3, 0.04, 0.04, '#e8ecf8', 0, 0); d.rotateZ(k % 2 ? 0.7 : -0.7); add('paint', at(d, x, k - 1.5, z + 0.1)); }
    const dish = new THREE.SphereGeometry(1.1, 40, 16, 0, 6.2832, 0, 0.9); dish.rotateX(-1.2); add('hull', tint(at(dish, x, h * 0.72 - 2, z + 1.2), '#f4f8ff')); add('glow', tint(at(new THREE.SphereGeometry(0.22, 16, 10), x, h - 1.8, z), '#ff4a4a'));
  }
  for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 64, z = -5 - r() * 14, k = 0.5 + r() * 0.9; for (let j = 0; j < 4; j++) { const l = (1 + r() * 1.6) * k, c = new THREE.CylinderGeometry(0.02, 0.34 * k, l * 1.5, 6); c.rotateZ((j - 1.5) * -0.34); add('ice', tint(at(c, x + (j - 1.5) * 0.4 * k, l * 0.4 - 2, z), ['#9adcff', '#c8f0ff', '#6ab8f8'][j % 3])); } }
}

/** One spray of leaves; `n` cards bent over and pointing out of a ball. */
function spray(seed, n, len, wide, flat = 0.62) {
  const q = rng(seed), out = [], up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n * 2, a = i * 2.39996, k = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * k, y * flat + 0.12, Math.sin(a) * k), l = len * (0.7 + q() * 0.6);
    const g = new THREE.PlaneGeometry(wide, l, 2, 4), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) { const t = p.getY(v) / l + 0.5, w = Math.sin(Math.min(1, t * 1.05 + 0.06) * Math.PI) ** 0.7; p.setXYZ(v, p.getX(v) * w, -t * t * l * 0.35 + Math.abs(p.getX(v)) * 0.35, t * l); }
    g.computeVertexNormals(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize())); g.translate(d.x * 0.72 * (0.5 + q() * 0.5), d.y * 0.72, d.z * 0.72 * (0.5 + q() * 0.5));
    out.push(g);
  }
  return merge(out.map((g) => tint(g, '#ffffff')));
}
function jungleScene(add) {
  const r = rng(17), leaves = [[], [], []], tufts = [], fern = [];
  for (let i = 0; i < 24; i++) {
    const z = -9 - (i % 4) * 14 - r() * 6, x = ((i - 11.5) * 4.4 + r() * 4) * (1 - z / 70), rad = 0.9 + r() * 1.3, n = makeNoise(Math.floor(r() * 999), 32);
    const pts = Array.from({ length: 7 }, (_, k) => new THREE.Vector3(x + Math.sin(k * 0.9 + x) * 0.9, k * 7 - 6, z)), t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, rad, 64), p = t.attributes.position;
    for (let k = 0; k < p.count; k++) { const y = p.getY(k), cx = x + Math.sin(((y + 6) / 7) * 0.9 + x) * 0.9, a = Math.atan2(p.getZ(k) - z, p.getX(k) - cx), low = Math.max(0, (5 - y) / 10), f = 1 + low ** 2 * (1.6 + 1.5 * Math.sin(a * 5 + x) ** 2) + (n((a + 4) * 3, y * 0.4 + 9) - 0.5) * 0.35; p.setX(k, cx + (p.getX(k) - cx) * f); p.setZ(k, z + (p.getZ(k) - z) * f); }
    t.computeVertexNormals(); add('bark', tint(t, '#7a5638'));
    for (let k = 0; k < 9; k++) { const a = r() * 6.28, d = 2 + r() * 5, y = 21 + r() * 9; for (let j = 0; j < 11; j++) leaves[Math.floor(r() * 3)].push(spot(x + Math.cos(a) * d + (r() - 0.5) * 5, y + (r() - 0.5) * 2.4, z + Math.sin(a) * d * 0.6 + (r() - 0.5) * 3, 0.8 + r() * 0.9, r() * 6)); }
    for (let k = 0; k < 2; k++) if (r() < 0.8) hang(add, x + (r() - 0.5) * 7, 25, z + 1.5, 6 + r() * 11, r);
    for (let k = 0; k < 4; k++) { const a = r() * 3.14, y = r() * 18; leaves[k % 3].push(spot(x + Math.cos(a) * rad * 1.1, y, z + Math.sin(a) * rad * 1.1, 0.45 + r() * 0.4, r() * 6)); }
  }
  for (let i = 0; i < 520; i++) { const z = -3.2 - r() ** 1.4 * 60; leaves[i % 3].push(spot((r() - 0.5) * (54 - z * 1.3), -1.9 + r() * 1.6 * Math.min(1, -z / 9), z, 0.8 + r() * 1.3, r() * 6)); }
  for (let i = 0; i < 90; i++) { const z = -2.6 - r() * 16; fern.push(spot((r() - 0.5) * (54 - z), -1.4, z, 1.1 + r() * 1.2, r() * 6)); }
  leaves.forEach((l, i) => add('leaf', tint(spray(i + 1, 130, 0.5, 0.26), ['#3f9a3a', '#5cb842', '#2c8048'][i]), l));
  add('leaf', tint(spray(9, 26, 1.9, 0.34, 0.9), '#58b03a'), fern);
  add('soil', tint(land(420, -1, -190, (x, z) => -2.6 + makeHill(x, z), 160, 90), '#3f7a34'));
  const cliff = rocky(17, 40, 5, { amp: 1.4, seed: 71, seg: 0.9 }); add('stone', tint(at(cliff, 4, -7, -47), '#7a8474'));
  const fall = new THREE.CylinderGeometry(2.9, 3.4, 36, 80, 80, true, -Math.PI / 2, Math.PI); fall.scale(1, 1, 0.3); add('water', tint(at(fall, 4, 13, -44), '#ffffff'));
  for (let i = 0; i < 26; i++) leaves[i % 3].push(spot(4 + (i % 2 ? 1 : -1) * (3.6 + r() * 5), -5 + r() * 34, -43.6, 1 + r(), r() * 6));
  for (const [x, z, w] of [[-17, -7, 5], [-6, -13, 7], [7, -9, 5], [18, -15, 8]]) { const s = new THREE.PlaneGeometry(w, 50); s.rotateZ(-0.42); add('shaft', tint(at(s, x, 13, z), '#fff0a8')); }
}
const makeHill = (() => { const n = makeNoise(12, 32); return (x, z) => n.fbm(x / 12 + 20, z / 12 + 20, 3) * 2.2; })();
function hang(add, x, y, z, len, r) {
  const p = Array.from({ length: 6 }, (_, k) => new THREE.Vector3(x + Math.sin(k * 1.3 + x) * 0.25, y - (k / 5) * len, z)); add('bark', tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 40, 0.05, 8), '#3a6a30'));
  const l = []; for (let k = 0; k < len; k += 0.45) l.push(spot(x + (r() - 0.5) * 0.3, y - k, z, 0.3, r() * 6)); add('leaf', tint(spray(4, 9, 0.9, 0.5), '#4fae44'), l);
}

function orbitScene(add) {
  const r = rng(23);
  add('planet', tint(at(new THREE.SphereGeometry(30, 160, 100).rotateZ(0.35), 34, 26, -130), '#ffffff'));
  const g = new THREE.RingGeometry(37, 64, 256, 1), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - 37) / 27, 0.5);
  g.rotateX(-1.25); g.rotateY(0.34); add('ring', tint(at(g, 34, 26, -130), '#ffffff'));
  add('moon', tint(at(new THREE.SphereGeometry(5.5, 200, 130), -34, 27, -90), '#cfc6ee'));
  const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.35, 0.75, 0)).setPosition(-19, 11, -44), W = (n, q) => add(n, q.applyMatrix4(tilt));
  W('hull', tint(new THREE.TorusGeometry(8, 0.9, 40, 200), '#eceaf8'));
  for (let i = 0; i < 24; i++) { const o = new THREE.TorusGeometry(0.93, 0.06, 10, 40), a = (i / 24) * 6.283; o.rotateX(Math.PI / 2); o.translate(8, 0, 0); o.rotateZ(a); W('paint', tint(o, i % 6 ? '#a39cd0' : '#ff7a34')); }
  for (let i = 0; i < 6; i++) { const b = new THREE.CylinderGeometry(0.34, 0.34, 8, 24); b.translate(0, 4, 0); b.rotateZ((i * Math.PI) / 3); W('paint', tint(b, '#b5aee0')); for (let k = 2; k < 7; k += 0.8) { const c = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 24); c.translate(0, k, 0); c.rotateZ((i * Math.PI) / 3); W('hull', tint(c, '#eceaf8')); } }
  W('hull', tint(new THREE.SphereGeometry(2, 60, 40), '#dcd8f4')); for (const s of [-1, 1]) W('paint', tint(at(new THREE.CylinderGeometry(1.1, 1.4, 1.6, 40).rotateX(Math.PI / 2), 0, 0, s * 2), '#ff7a34'));
  for (let i = 0; i < 72; i++) for (const z of [0.5, -0.5]) { const a = (i / 72) * 6.283, b = box(0.3, 0.2, 0.14, i % 5 ? '#ffd88a' : '#8ae0ff', 0, 0, 0, 0.05); b.rotateZ(a); W('glow', at(b, Math.cos(a) * 8.0, Math.sin(a) * 8.0, z > 0 ? 0.9 : -0.9)); }
  const sat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.2, -0.5, 0.22)).scale(new THREE.Vector3(0.75, 0.75, 0.75)).setPosition(17, 0, -58), S = (n, q) => add(n, q.applyMatrix4(sat));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { S('solar', tint(at(new THREE.PlaneGeometry(2.5, 5), s * (5 + i * 2.7), j * 5.3 + 2.5, 0.08), '#24306e')); S('paint', box(2.62, 5.12, 0.1, '#d4d0f0', s * (5 + i * 2.7), j * 5.3 - 0.06)); }
  S('paint', box(23, 0.3, 0.3, '#d4d0f0', 0, 5.1, -0.1)); S('hull', tint(at(new THREE.CylinderGeometry(1.2, 1.2, 8, 48), 0, 5, 0), '#e8e6fa')); S('paint', box(2.6, 0.5, 2.6, '#ff7a34', 0, 7)); S('paint', box(2.6, 0.5, 2.6, '#ff7a34', 0, 2.4));
  for (let i = 0; i < 16; i++) { const g = new THREE.IcosahedronGeometry(0.5 + r() * 1.7, 5), q = g.attributes.position, m = makeNoise(i + 3, 16); for (let k = 0; k < q.count; k++) { const f = 0.7 + m(q.getX(k) * 0.9 + 8, q.getY(k) * 0.9 + q.getZ(k) * 0.8 + 8) * 0.7; q.setXYZ(k, q.getX(k) * f * 1.2, q.getY(k) * f, q.getZ(k) * f); } add('crag', tint(at(g, r() * 90 - 45, r() * 36 - 7, -26 - r() * 46), '#6a5e8a')); }
}

// ---- Platforms -------------------------------------------------------------------------
// deck(w, h, r, b): a thin platform. block(w, h, r, b): a wall or the floor.
// Both return lists of shapes centred on x, with the top at y = 0.

const neon = {
  deck(w, h, r) {
    const c = r() < 0.5 ? CYAN : PINK, body = [box(w, h * 0.8, DEPTH, '#6a62c0', 0, -h * 0.8), box(w - 0.1, 0.09, DEPTH - 0.1, '#c0b8ff', 0, -0.07)];
    const glow = [box(w - 0.2, 0.13, 0.1, c, 0, -h * 0.52, DEPTH / 2 + 0.02), box(0.1, 0.13, DEPTH, c, -w / 2 - 0.02, -h * 0.52), box(0.1, 0.13, DEPTH, c, w / 2 + 0.02, -h * 0.52)];
    for (let x = -w / 2 + 0.9; x < w / 2 - 0.5; x += 1.9) { body.push(box(0.85, 0.32, DEPTH * 0.7, '#2c2658', x, -h - 0.16)); glow.push(box(0.4, 0.05, 0.4, '#fff0c8', x, -h - 0.2, 0.6)); }
    for (const s of [-1, 1]) body.push(box(0.5, h + 0.06, DEPTH + 0.12, '#2a2454', s * (w / 2 - 0.42), -h * 0.86));
    return { body, glow };
  },
  block(w, h, r, b) {
    const body = [box(w, h, DEPTH, '#3a3474', 0, -h, 0, 0.08)], glow = [];
    if (b.floor) {
      for (let x = -w / 2 + 2; x < w / 2; x += 4) body.push(box(3.86, 0.06, DEPTH - 0.1, '#6a62b0', x, -0.05));
      glow.push(box(w, 0.1, 0.08, CYAN, 0, -0.34, DEPTH / 2 + 0.03));
      for (let x = -w / 2 + 1; x < w / 2; x += 2.4) glow.push(box(0.9, 0.07, 0.06, '#ffce5a', x, -0.66, DEPTH / 2 + 0.03));
      // Rooftop clutter behind the fighters.
      for (const [x, k] of [[-19.5, 1.5], [-12.4, 1], [11.6, 1.2], [19, 1.6]]) { body.push(box(2.4 * k, 1.5 * k, 1.6, '#5a5298', x, 0, -3.6)); for (let i = 0; i < 4; i++) body.push(box(2 * k, 0.1, 0.1, '#2c2658', x, 0.3 + i * 0.26 * k, -2.76)); glow.push(box(0.14, 0.14, 0.1, '#ff5a6a', x + k, 1.35 * k, -2.76)); }
      for (const x of [-15.6, 15.4, -7]) { const pole = new THREE.CylinderGeometry(0.06, 0.1, 6.5, 6); body.push(tint(at(pole, x, 3.2, -4), '#8f86d8')); glow.push(tint(at(new THREE.SphereGeometry(0.16, 8, 6), x, 6.6, -4), '#ff4a5a')); }
    } else {
      body.push(box(w + 0.16, 0.16, DEPTH + 0.16, '#8f86d8', 0, -0.16));
      if (w > 1.5) { glow.push(box(0.09, h, 0.08, PINK, -w / 2 + 0.12, -h, DEPTH / 2 + 0.02), box(0.09, h, 0.08, PINK, w / 2 - 0.12, -h, DEPTH / 2 + 0.02)); for (let y = -0.7; y > -h + 0.4; y -= 0.62) glow.push(box(w * 0.5, 0.2, 0.05, r() < 0.6 ? '#ffd98a' : '#7a6ad0', 0, y, DEPTH / 2 + 0.02)); } else glow.push(box(w * 0.4, h - 0.3, 0.06, CYAN, 0, -h + 0.05, DEPTH / 2 + 0.02));
    }
    return { body, glow };
  },
  scene: neonScene,
};

const lava = {
  deck(w, h, r, b) {
    const seed = Math.floor(r() * 1e4), g = rocky(w, h + 0.75, DEPTH, { amp: 0.2, seed, seg: 0.2, taper: 0.18, ends: 0.55 }); g.translate(0, -h - 0.75, 0);
    shade(g, (x, y, z, ny) => (ny > 0.6 && y > -0.15 ? '#b8a4b4' : y < -h ? '#4c3a4c' : '#705a6a'));
    const glow = [];
    if (b.move) for (const s of [-1, 1]) glow.push(tint(at(new THREE.CylinderGeometry(0.42, 0.16, 0.3, 12), s * w * 0.28, -h - 0.85, 0), '#ffc04a'));
    return { body: [], molten: [g], glow };
  },
  block(w, h, r, b) {
    const g = b.floor ? rocky(w, 3, DEPTH, { amp: 0.16, seed: 4, seg: 0.2 }) : rocky(w, h + 0.4, DEPTH, { amp: 0.2, seed: 8, seg: 0.2 });
    g.translate(0, b.floor ? -3 : -h - 0.4, 0);
    shade(g, (x, y, z, ny) => (ny > 0.6 && y > -0.2 ? '#a896a6' : '#5c4858'));
    const glow = [];
    return { body: [], molten: [g], glow };
  },
  scene: lavaScene,
};

const frost = {
  deck(w, h, r, b) {
    const body = [], glow = [];
    const slabs = [], ice = rocky(w, h + 0.35, DEPTH, { amp: 0.12, seed: Math.floor(r() * 1e4), seg: 0.2, taper: 0.12 }); ice.translate(0, -h - 0.4, 0);
    slabs.push(shade(ice, (x, y) => (y < -h * 0.8 ? '#4a8ad8' : '#86c4f4')));
    // Snow lies in soft rolls along the top.
    const snow = slab(w + 0.18, 0.3, DEPTH + 0.2, 0.15); snow.translate(0, -0.24, 0); body.push(tint(snow, '#ffffff'));
    for (let x = -w / 2 + 0.2; x < w / 2; x += 0.6 + r() * 0.8) { const s = new THREE.SphereGeometry(0.2 + r() * 0.2, 10, 7); s.scale(1.6, 0.7, 0.6); body.push(tint(at(s, x, -0.2, DEPTH / 2 + 0.04), '#f4faff')); }
    for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.28 + r() * 0.5) { const l = 0.25 + r() * 0.75, c = new THREE.ConeGeometry(0.09, l, 6); c.rotateX(Math.PI); body.push(tint(at(c, x, -h - 0.3 - l / 2, DEPTH / 2 - 0.3 - r() * 0.5), '#c8ecff')); }
    if (b.move) for (const s of [-1, 1]) { body.push(box(0.6, 0.5, 0.9, '#5a6a94', s * w * 0.3, -h - 0.85)); glow.push(box(0.4, 0.12, 0.5, '#7affea', s * w * 0.3, -h - 0.95)); }
    return { body, glow, ice: slabs };
  },
  block(w, h, r, b) {
    const body = [], slabs = [], H = b.floor ? 3 : h, ice = rocky(w, H, DEPTH, { amp: 0.14, seed: 31, seg: 0.2 }); ice.translate(0, -H, 0);
    slabs.push(shade(ice, (x, y) => (y < -H * 0.6 ? '#4f90dc' : '#7ab8ee')));
    body.push(tint(at(slab(w + 0.2, 0.28, DEPTH + 0.2, 0.14), 0, -0.23, 0), '#ffffff'));
    for (let x = -w / 2; x < w / 2; x += 0.5 + r()) { const s = new THREE.SphereGeometry(0.2 + r() * 0.22, 10, 7); s.scale(1.7, 0.8, 0.6); body.push(tint(at(s, x, -0.2, DEPTH / 2 + 0.05), '#f4faff')); }
    if (b.floor) for (const [x, k] of [[-21, 1.4], [-10.5, 0.8], [9.6, 0.9], [20.6, 1.5]]) for (let i = 0; i < 4; i++) { const l = (1.4 + r() * 1.8) * k, c = new THREE.ConeGeometry(0.42 * k, l * 1.5, 5); c.rotateZ((i - 1.5) * -0.32); body.push(tint(at(c, x + (i - 1.5) * 0.5 * k, l * 0.5, -3), ['#a8e4ff', '#d8f6ff', '#7ac8ff', '#b8e8ff'][i])); }
    return { body, glow: [], ice: slabs };
  },
  scene: frostScene,
};

const jungle = {
  deck(w, h, r, b) {
    const body = [], rock = [], glow = [], soil = rocky(w * 0.97, 1.5 + w * 0.06, DEPTH, { amp: 0.28, seed: Math.floor(r() * 1e4), seg: 0.2, taper: 0.55, ends: 1.1 }), H = 1.5 + w * 0.06; soil.translate(0, -H - 0.1, 0);
    rock.push(shade(soil, (x, y) => (y > -0.55 ? '#8a5f3a' : y > -1 ? '#6f4c34' : '#7d7468')));
    this.turf(body, w, r);
    for (let i = 0; i < w * 0.55; i++) this.vine(body, (r() - 0.5) * (w - 0.6), -0.4, DEPTH / 2 + 0.06, 0.7 + r() * 1.7, r);
    if (r() < 0.75) this.shroom(body, glow, (r() < 0.5 ? -1 : 1) * (w / 2 - 0.7), 0, -0.95, 0.8 + r() * 0.5, r);
    if (b.move) glow.push(tint(at(new THREE.OctahedronGeometry(0.42), 0, -H - 0.35, 0.3), '#b0ff5a'));
    return { body, rock, glow };
  },
  turf(body, w, r) {
    body.push(tint(at(slab(w + 0.16, 0.36, DEPTH + 0.18, 0.17), 0, -0.34, 0), '#58c84a'));
    for (let x = -w / 2; x < w / 2; x += 0.34 + r() * 0.3) { const s = new THREE.SphereGeometry(0.22 + r() * 0.13, 8, 6); s.scale(1.1, 1.15, 0.5); body.push(tint(at(s, x, -0.32, DEPTH / 2 + 0.05), ['#4ab840', '#6ad852', '#3fa83e'][Math.floor(r() * 3)])); }
    for (let i = 0; i < w * 2.2; i++) { const c = new THREE.ConeGeometry(0.05, 0.3 + r() * 0.35, 4); c.rotateZ((r() - 0.5) * 0.7); body.push(tint(at(c, (r() - 0.5) * w * 0.97, 0.13, -DEPTH / 2 + 0.2 + r() * 0.8), r() < 0.5 ? '#7ae85a' : '#4fc04a')); }
  },
  vine(body, x, y, z, len, r) {
    const c = new THREE.CylinderGeometry(0.035, 0.025, len, 5); body.push(tint(at(c, x, y - len / 2, z), '#3a8a3a'));
    for (let k = 0.2; k < len; k += 0.26) { const s = new THREE.SphereGeometry(0.11, 6, 5); s.scale(1.2, 0.7, 0.5); body.push(tint(at(s, x + (r() - 0.5) * 0.16, y - k, z + 0.03), r() < 0.5 ? '#5fce50' : '#48b048')); }
    if (r() < 0.4) body.push(tint(at(new THREE.SphereGeometry(0.13, 8, 6), x, y - len, z), '#ff7ac0'));
  },
  shroom(body, glow, x, y, z, s, r) {
    body.push(tint(at(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 0.9 * s, 8), x, y + 0.45 * s, z), '#f4ecd8'));
    const cap = new THREE.SphereGeometry(0.55 * s, 18, 10, 0, 6.3, 0, 1.6); cap.scale(1, 0.8, 1); glow.push(tint(at(cap, x, y + 0.82 * s, z), r() < 0.5 ? '#38e8d8' : '#c878ff'));
    for (let i = 0; i < 5; i++) { const a = i * 1.25 + 0.3, d = new THREE.SphereGeometry(0.07 * s, 6, 5); body.push(tint(at(d, x + Math.cos(a) * 0.36 * s, y + 1.13 * s, z + Math.sin(a) * 0.3 * s), '#ffffff')); }
  },
  block(w, h, r, b) {
    const body = [], rock = [], glow = [], H = b.floor ? 3 : h;
    if (b.floor) {
      const g = rocky(w, H, DEPTH, { amp: 0.2, seed: 5, seg: 0.2 }); g.translate(0, -H - 0.1, 0); rock.push(shade(g, () => '#80583a')); this.turf(body, w, r);
      for (const [x, s] of [[-21, 2.2], [-19.2, 1.3], [-9, 1.6], [8.3, 1.3], [18.2, 1.6], [20.5, 2.4]]) this.shroom(body, glow, x, 0, -2.8, s, r);
    } else {   // old carved stone post
      body.push(box(w, H, DEPTH * 0.8, '#8f9a86', 0, -H, 0, 0.1), box(w + 0.24, 0.3, DEPTH * 0.9, '#a8b49c', 0, -0.3, 0, 0.08)); glow.push(box(w * 0.4, 0.3, 0.06, '#c8ff5a', 0, -1.1, DEPTH * 0.4 + 0.02), box(w * 0.4, 0.3, 0.06, '#c8ff5a', 0, -1.7, DEPTH * 0.4 + 0.02));
    }
    return { body, rock, glow };
  },
  scene: jungleScene,
};

const orbit = {
  deck(w, h, r, b) {
    const body = [box(w, h, DEPTH, '#e8e6fa', 0, -h, 0, 0.16), box(w - 0.5, 0.36, DEPTH * 0.7, '#5a4fa0', 0, -h - 0.34, 0, 0.12)], glow = [box(w - 0.7, 0.12, 0.06, b.move ? '#5affd8' : '#b07aff', 0, -h * 0.62, DEPTH / 2 + 0.02, 0.02)];
    for (let x = -w / 2 + 1.25; x < w / 2 - 0.4; x += 1.25) body.push(box(0.05, 0.03, DEPTH - 0.2, '#8a84c0', x, -0.015, 0, 0.01), box(0.05, h * 0.9, 0.04, '#a8a2d8', x, -h * 0.95, DEPTH / 2 + 0.01, 0.01));
    for (const s of [-1, 1]) {
      body.push(box(0.3, h + 0.1, DEPTH + 0.1, '#ff8a4a', s * (w / 2 - 0.3), -h - 0.02));
      const e = new THREE.CylinderGeometry(0.24, 0.42, 0.5, 14); body.push(tint(at(e, s * w * 0.32, -h - 0.55, 0), '#46407a')); glow.push(tint(at(new THREE.CylinderGeometry(0.34, 0.2, 0.12, 14), s * w * 0.32, -h - 0.84, 0), '#7ac8ff'));
    }
    return { body, glow };
  },
  block(w, h, r, b) {
    const body = [], glow = [];
    if (b.floor) {
      body.push(box(w, 3, DEPTH, '#d4d0f0', 0, -3, 0, 0.1));
      for (let x = -w / 2 + 1.5; x < w / 2; x += 3) { body.push(box(2.9, 0.05, DEPTH - 0.1, '#f0eeff', x, -0.03, 0, 0.02), box(1.6, 0.4, 0.08, '#6a5fb0', x, -0.86, DEPTH / 2, 0.03)); }
      glow.push(box(w, 0.1, 0.06, '#ff6ae0', 0, -0.32, DEPTH / 2 + 0.02));
      // Station modules along the back edge.
      for (const [x, k] of [[-20, 1.3], [-11.5, 1], [10.8, 1], [19.6, 1.3]]) { const c = new THREE.CylinderGeometry(0.95 * k, 0.95 * k, 4.2 * k, 20); c.rotateZ(Math.PI / 2); body.push(tint(at(c, x, 1 * k, -3.4), '#e8e6fa')); for (const s of [-1.6, 0, 1.6]) { const rr = new THREE.TorusGeometry(0.97 * k, 0.08, 8, 24); rr.rotateY(Math.PI / 2); body.push(tint(at(rr, x + s * k, k, -3.4), '#ff8a4a')); } for (const s of [-0.8, 0.8]) { const p = new THREE.CircleGeometry(0.34 * k, 18); glow.push(tint(at(p, x + s * k, 1.1 * k, -3.4 + 0.97 * k), '#8ae0ff')); } }
    } else {   // reactor core
      body.push(box(w, h, DEPTH * 0.7, '#5a4fa0', 0, -h, 0, 0.2), box(w + 0.1, 0.2, DEPTH * 0.76, '#ff8a4a', 0, -0.24), box(w + 0.1, 0.2, DEPTH * 0.76, '#ff8a4a', 0, -h + 0.04)); glow.push(tint(at(new THREE.CircleGeometry(0.42, 24), 0, -h / 2, DEPTH * 0.35 + 0.03), '#ff6ae0'));
    }
    return { body, glow };
  },
  scene: orbitScene,
};

const THEMES = { 'neon-city': neon, 'lava-core': lava, 'frost-station': frost, 'toxic-jungle': jungle, 'orbit-station': orbit };

/** The floor and the platforms that stay put, then what's behind. Moving platforms are called mover<n>, by their place in map.blocks. */
export function build(id) {
  const map = MAPS.find((m) => m.id === id), T = THEMES[id], r = rng(id.length * 31 + 7), { parts, add } = collector();
  map.blocks.forEach((b, i) => {
    const w = b.w * U, h = b.h * U, floor = b.solid && b.w >= 1900, x = floor ? 0 : X(b.x + b.w / 2), y = Y(b.y), name = b.move ? `mover${i}-` : '';
    const { body, glow, rock = [], molten = [], ice = [] } = b.oneWay ? T.deck(w, h, r, b) : T.block(floor ? 66 : w, h, r, { ...b, floor });
    for (const [mat, list] of [['deck', body], ['glow', glow], ['crag', rock], ['molten', molten], ['ice', ice]]) for (const g of list) add(name + mat, at(g, x, y));
  });
  T.scene(add);
  return parts;
}

// ---- Skies, as seen by the game's camera -------------------------------------------------

const VIEW = { ...CAMERA, fov: 2 * Math.atan(Math.tan(CAMERA.fov * Math.PI / 360) * CAMERA.roomy) * 180 / Math.PI };
/** Gradient from top to bottom, then draw(g, w, h), then clouds. */
const skyOf = (w, stops, draw, cloud) => picture(w, w * 9 / 16, (g, W, H) => {
  const b = g.createLinearGradient(0, 0, 0, H); stops.forEach(([k, c]) => b.addColorStop(k, c)); g.fillStyle = b; g.fillRect(0, 0, W, H);
  draw(g, W, H);
  if (cloud) for (const c of [cloud].flat()) { g.globalAlpha = c.alpha ?? 1; g.drawImage(clouds({ camera: VIEW, w: W, ...c }), 0, 0, W, H); g.globalAlpha = 1; }
});
const halo = (g, x, y, r, stops) => { const l = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([k, c]) => l.addColorStop(k, c)); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2); };
const stars = (g, w, h, n, seed, low = 1) => { const r = rng(seed); for (let i = 0; i < n; i++) { const s = (r() ** 6 * 2.6 + 0.55) * w / 2560; g.fillStyle = `rgba(${200 + r() * 55 | 0},${210 + r() * 45 | 0},255,${0.25 + r() * 0.75})`; g.beginPath(); g.arc(r() * w, r() * h * low, s, 0, 7); g.fill(); } };

const SKIES = {
  'neon-city': (w) => ({
    sky: skyOf(w, [[0, '#191650'], [0.25, '#5a329c'], [0.42, '#e85a9c'], [0.52, '#ffb07a'], [1, '#6a3a80']], (g, W, H) => { stars(g, W, H, 260, 3, 0.3); halo(g, W * 0.6, H * 0.4, W * 0.3, [[0, 'rgba(255,240,200,1)'], [0.12, 'rgba(255,226,176,.95)'], [0.14, 'rgba(255,170,150,.6)'], [1, 'rgba(255,120,150,0)']]); },
      { sun: [0.5, 0.1, -1], top: 78, bottom: 38, cover: 1.16, grain: 0.07, shade: '#5a3a94', blush: '#e0689c', light: '#ffc8a0' }),
    ...Object.fromEntries(BOARDS.map(([a, b, c1, c2], i) => [`board${i}`, picture(1024, 576, (g, w, h) => {
      const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, c1); bg.addColorStop(1, '#2a1660'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.save(); g.translate(w * 0.5, h * 0.45); for (let k = 0; k < 20; k++) { g.rotate(Math.PI / 10); g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(900, -70); g.lineTo(900, 70); g.fill(); } g.restore();
      g.textAlign = 'center'; g.font = '800 300px "Baloo 2", sans-serif'; g.lineJoin = 'round'; g.lineWidth = 26; g.strokeStyle = 'rgba(30,10,70,.75)'; g.strokeText(a, w / 2, 310, w - 130); g.fillStyle = c2; g.fillText(a, w / 2, 310, w - 130); g.font = '700 148px Outfit, sans-serif'; g.fillStyle = '#fff'; g.fillText(b, w / 2, 480, w - 160);
      g.strokeStyle = c2; g.lineWidth = 16; g.strokeRect(20, 20, w - 40, h - 40);
    })])),
  }),
  'lava-core': (w) => ({ sky: skyOf(w, [[0, '#1c0a18'], [0.28, '#7a1c24'], [0.5, '#ff7a34'], [1, '#d8501c']], (g, W, H) => halo(g, W * 0.535, H * 0.12, W * 0.32, [[0, 'rgba(255,230,150,1)'], [0.25, 'rgba(255,130,50,.7)'], [1, 'rgba(255,80,20,0)']]),
    { sun: [0.15, -0.35, -1], top: 80, bottom: 34, cover: 0.95, grain: 0.07, shade: '#2a0e18', blush: '#8a2418', light: '#ff9a48' }) }),
  'frost-station': (w) => ({ sky: skyOf(w, [[0, '#122a80'], [0.3, '#3a74d8'], [0.5, '#bcdcff'], [1, '#8ab8f0']], (g, W, H) => {
    stars(g, W, H, 420, 5, 0.34); const n = makeNoise(4), k0 = W / 2048; g.globalCompositeOperation = 'screen';
    for (const [c, y0, k] of [['90,255,190', 0.24, 1], ['120,200,255', 0.33, 2], ['200,130,255', 0.15, 3]]) for (let x = 0; x < W; x += 1.5 * k0) {
      const u = x / k0, y = (y0 + (n.fbm(u / 260 + k * 9, k, 3) - 0.5) * 0.5) * H, len = (150 + n(u / 26, k) * 190) * k0, a = 0.5 * Math.sin((x / W) * Math.PI) * (0.35 + n(u / 9, k + 4) * 0.75);
      const l = g.createLinearGradient(0, y - len, 0, y + 24 * k0); l.addColorStop(0, `rgba(${c},0)`); l.addColorStop(0.86, `rgba(${c},${a})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(x, y - len, 1.5 * k0 + 0.5, len + 24 * k0);
    }
    g.globalCompositeOperation = 'source-over';
  }, { sun: [-0.5, 0.35, -0.6], top: 62, bottom: 40, cover: 1.32, grain: 0.06, shade: '#5f8fe0', blush: '#b8d4ff', light: '#ffffff', alpha: 0.85 }) }),
  'toxic-jungle': (w) => ({ sky: skyOf(w, [[0, '#2a9a88'], [0.35, '#8fdca0'], [0.5, '#eef4b4'], [0.6, '#bfe0a8'], [1, '#bfe0a8']], (g, W, H) => halo(g, W * 0.42, H * 0.2, W * 0.5, [[0, 'rgba(255,255,226,1)'], [0.3, 'rgba(255,250,180,.6)'], [1, 'rgba(255,250,180,0)']]), null) }),
  'orbit-station': (w) => ({
    sky: picture(w, w * 9 / 16, (g, W, H) => {
      const c = document.createElement('canvas'), cw = 1280, ch = 720; c.width = cw; c.height = ch; const cg = c.getContext('2d'), img = cg.createImageData(cw, ch), n = makeNoise(18, 64), m = makeNoise(41, 64);
      for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i += 4) {
        const wx = n.fbm(x / 190, y / 190, 5) * 2.2, a = n.fbm(x / 210 + wx, y / 170 + wx * 0.6, 7), b = m.fbm(x / 150 + 20 + wx, y / 130 + 9, 7), dust = m.fbm(x / 90 + wx * 1.4, y / 80 + 30, 6), band = Math.exp(-(((y - 330 - (x - 640) * 0.24) / 200) ** 2));
        const p = Math.max(0, a - 0.36) * 3.1 * band, q = Math.max(0, b - 0.42) * 3 * band, d = 1 - Math.min(0.8, Math.max(0, dust - 0.46) * 4.5) * band;
        img.data[i] = (12 + p * 215 + q * 55) * d; img.data[i + 1] = (8 + p * 70 + q * 125) * d; img.data[i + 2] = (40 + p * 185 + q * 235) * (d * 0.8 + 0.2); img.data[i + 3] = 255;
      }
      cg.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, W, H); stars(g, W, H, 3200, 7);
      const r = rng(8); for (let i = 0; i < 16; i++) { const x = r() * W, y = r() * H, s = (10 + r() * 26) * W / 2560; halo(g, x, y, s, [[0, 'rgba(255,255,255,.95)'], [0.12, 'rgba(200,220,255,.6)'], [1, 'rgba(160,190,255,0)']]); }
    }),
    planet: picture(2048, 1024, (g, w0, h0) => {
      const n = makeNoise(18, 64), img = g.createImageData(w0, h0), cs = ['#ffd9a0', '#f08a7a', '#fff0d0', '#c85a8a', '#ffb880', '#8a4aa0'].map((c) => new THREE.Color(c).convertLinearToSRGB());
      for (let y = 0, i = 0; y < h0; y++) for (let x = 0; x < w0; x++, i += 4) { const u = x / w0 * 64, v = y / h0, swirl = (n.fbm(u / 4, v * 16, 7) - 0.5) * 1.7, f = (((v + 0.05 * (n.fbm(u / 2, v * 40, 5) - 0.5)) * 13 + swirl) % 6 + 6) % 6, k = Math.floor(f), t = (f - k) ** 2 * (3 - 2 * (f - k)), a = cs[k], b = cs[(k + 1) % 6]; img.data[i] = (a.r + (b.r - a.r) * t) * 255; img.data[i + 1] = (a.g + (b.g - a.g) * t) * 255; img.data[i + 2] = (a.b + (b.b - a.b) * t) * 255; img.data[i + 3] = 255; }
      g.putImageData(img, 0, 0);
    }),
    ring: picture(1024, 8, (g, w0) => { const n = makeNoise(3); for (let x = 0; x < w0; x++) { const a = Math.max(0, n(x / 17, 3) * 0.6 + n(x / 5, 8) * 0.5 - (Math.abs(x - 600) < 24 ? 1 : 0)) * Math.min(1, x / 60, (w0 - x) / 60); g.fillStyle = `rgba(255,${212 - x / 12 | 0},${190 + x / 24 | 0},${a})`; g.fillRect(x, 0, 1, 8); } }),
  }),
};
export const images = (id, w = 1920) => SKIES[id](w);
/** What render.py needs to know besides: where each moving platform starts, as [middle x, top y, width]. */
export const info = (id) => ({ arena: id, card: MOVER, movers: Object.fromEntries(MAPS.find((m) => m.id === id).blocks.flatMap((b, i) => (b.move ? [[i, [X(b.x + b.w / 2), Y(b.y), b.w * U]]] : []))) });

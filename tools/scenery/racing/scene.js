// Art for the two racing games (Highway Rush and Drag Duel). Their cameras move, so instead of one
// picture each they get a drawn sky and detailed surfaces: building fronts, palms, a crowd and the ground.
//
//     node tools/scenery/export.cjs racing <folder>

import { rng, makeNoise, slab } from '/games/kit/gfx.js';
import { clouds } from '../clouds.js';
import { THREE, tint, merge, collector, box, lathe, tower, picture } from '../parts.js';

const at = (g, x, y, z = 0) => { g.translate(x, y, z); return g; };
const bar = (w, h, d, x, y, z, r = 0.02) => at(slab(w, h, d, r, 2), x, y - h / 2, z - d / 2 + d / 2);

// ---- Building fronts: 8 rooms wide (24 m), 8 floors high (28 m), so they repeat in both directions -------

const BAY = 3, FLOOR = 3.5, N = 8;
const WARM = ['#ffc070', '#ffd9a0', '#ffb058', '#ffe6c0'], COOL = ['#9fd0ff', '#ff9ad0', '#a8ffe0'];

/** A room behind a window: lit or dark, with curtains. */
function room(put, r, x, y, w, h, z, share) {
  const on = r() < share, c = on ? (r() < 0.82 ? WARM : COOL)[Math.floor(r() * 3)] : ['#12141f', '#181a28', '#0f1420'][Math.floor(r() * 3)];
  put(on ? 'room' : 'dark', tint(at(new THREE.PlaneGeometry(w, h), x, y, z), c));
  if (r() < 0.6) for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w * (0.14 + r() * 0.2), h, 14, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 30) * 0.035); g.computeVertexNormals(); put('cloth', tint(at(g, x + s * w * 0.4, y, z + 0.1), on ? '#ffdcae' : '#4a4456')); }
  if (on && r() < 0.5) { put('dark', tint(at(slab(w * 0.3, h * 0.3, 0.05, 0.02), x + (r() - 0.5) * w * 0.4, y - h * 0.5, z + 0.06), '#4a2f28')); put('dark', tint(at(new THREE.SphereGeometry(h * 0.08, 12, 8), x + (r() - 0.5) * w * 0.4, y - h * 0.12, z + 0.06), '#5a3628')); }
}
const FRONTS = [
  function flats(put, r) {   // concrete flats with balconies
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = (i + 0.5) * BAY, y = (j + 0.5) * FLOOR; room(put, r, x, y + 0.1, 2.3, 2.6, -0.9, 0.5);
      put('trim', bar(0.07, 2.6, 0.08, x - 0.2, y + 1.4, -0.7)); put('glass', tint(at(new THREE.PlaneGeometry(2.3, 2.6), x, y + 0.1, -0.72), '#ffffff'));
      put('wall', tint(bar(BAY, 0.34, 1.5, x, y - 1.33, -0.35), '#e8cdbb')); put('wall', tint(bar(0.42, FLOOR, 1.2, i * BAY, y + FLOOR / 2, -0.5), '#dcb8a6'));
      if ((i + j) % 2) { for (let k = 0; k < 9; k++) put('trim', bar(0.035, 0.95, 0.035, x - 1.2 + k * 0.3, y - 0.3, 0.36)); put('trim', bar(2.6, 0.07, 0.09, x, y - 0.28, 0.36)); } else { put('glass', tint(at(new THREE.PlaneGeometry(2.6, 0.95), x, y - 0.78, 0.36), '#ffffff')); put('trim', bar(2.6, 0.06, 0.08, x, y - 0.28, 0.36)); }
      if (r() < 0.4) { const g = []; for (let k = 0; k < 9; k++) g.push(at(new THREE.IcosahedronGeometry(0.16 + r() * 0.1, 2), x + 0.6 + r() * 0.5, y - 0.75 + r() * 0.5, 0.1 + r() * 0.15)); put('leaf', tint(merge(g), '#3f8a4a')); }
    }
  },
  function glassy(put, r) {   // curtain wall
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = (i + 0.5) * BAY, y = (j + 0.5) * FLOOR; room(put, r, x, y + 0.2, 2.9, 2.7, -0.7, 0.36);
      put('mirror', tint(at(new THREE.PlaneGeometry(BAY, 2.9), x, y + 0.2, -0.1), '#ffffff')); put('dark', tint(bar(BAY, 0.6, 0.12, x, y - 1.22, -0.08), '#2a3a5c'));
      put('trim', bar(0.12, FLOOR, 0.24, i * BAY, y + FLOOR / 2, 0)); put('trim', bar(0.05, FLOOR, 0.12, x, y + FLOOR / 2, -0.02)); put('trim', bar(BAY, 0.08, 0.2, x, y - 1.2, 0));
    }
  },
  function brick(put, r) {   // brick with stone sills
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = (i + 0.5) * BAY, y = (j + 0.5) * FLOOR; room(put, r, x, y, 1.5, 2.2, -0.5, 0.45);
      put('brick', tint(bar(0.75, FLOOR, 0.6, i * BAY + 0.375, y + FLOOR / 2, -0.3, 0), '#b0583c')); put('brick', tint(bar(0.75, FLOOR, 0.6, (i + 1) * BAY - 0.375, y + FLOOR / 2, -0.3, 0), '#b0583c'));
      put('brick', tint(bar(1.5, 0.65, 0.6, x, y + 1.75, -0.3, 0), '#a85238')); put('brick', tint(bar(1.5, 0.65, 0.6, x, y - 1.1, -0.3, 0), '#a85238'));
      put('wall', tint(bar(1.85, 0.16, 0.3, x, y - 1.05, 0.08), '#efdcc4')); put('wall', tint(bar(1.8, 0.24, 0.2, x, y + 1.32, 0.05), '#efdcc4'));
      for (const [w, h, u, v] of [[0.08, 2.2, 0, 1.1], [1.5, 0.08, 0, 0.1], [0.09, 2.2, -0.72, 1.1], [0.09, 2.2, 0.72, 1.1]]) put('trim', tint(bar(w, h, 0.08, x + u, y + v, -0.3), '#f4ead8'));
      put('glass', tint(at(new THREE.PlaneGeometry(1.5, 2.2), x, y, -0.36), '#ffffff'));
      if (r() < 0.22) { put('trim', tint(bar(0.9, 0.55, 0.5, x, y - 0.45, 0.05), '#c8c4cc')); put('dark', tint(bar(0.7, 0.35, 0.05, x, y - 0.55, 0.31), '#3a3a44')); }
    }
    for (let j = 0; j < N; j += 4) put('wall', tint(bar(N * BAY, 0.2, 0.25, N * BAY / 2, j * FLOOR + 0.1, 0.05), '#efdcc4'));
  },
  function deco(put, r) {   // pastel hotel with fins and neon lines
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = (i + 0.5) * BAY, y = (j + 0.5) * FLOOR; room(put, r, x, y, 2.1, 2.1, -0.5, 0.55);
      put('wall', tint(bar(BAY, 1.45, 0.5, x, y - 1.02, -0.25), '#f0a8b4')); put('wall', tint(bar(0.5, FLOOR, 0.9, i * BAY, y + FLOOR / 2, -0.1, 0.1), '#ffd6cc'));
      put('trim', tint(bar(2.1, 0.07, 0.08, x, y + 0.03, -0.36), '#fff4ea')); put('trim', tint(bar(0.07, 2.1, 0.08, x, y + 1.05, -0.36), '#fff4ea')); put('glass', tint(at(new THREE.PlaneGeometry(2.1, 2.1), x, y, -0.4), '#ffffff'));
      put('wall', tint(bar(BAY - 0.5, 0.12, 0.7, x, y - 1.0, 0), '#fff0e4')); if (j % 4 === 0) put('neon', tint(bar(BAY, 0.08, 0.08, x, y - 1.3, 0.12), '#ff5fb0'));
    }
  },
];

// ---- Palms -------------------------------------------------------------------------------------------

function palm(put, seed) {
  const r = rng(seed), H = 7.5, bend = seed % 2 ? 1 : -0.7, pts = Array.from({ length: 11 }, (_, i) => new THREE.Vector3(bend * (i / 10) ** 2, H * i / 10, 0));
  const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.17, 40), p = t.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = p.getY(i) / H, cx = bend * k * k, f = (1.25 - k * 0.45 + Math.max(0, 0.06 - k) * 6) * (1 + 0.1 * Math.abs(((k * 30) % 1) - 0.4)); p.setX(i, cx + (p.getX(i) - cx) * f); p.setZ(i, p.getZ(i) * f); }
  t.computeVertexNormals(); put('trunk', tint(t, '#8a6246'));
  for (let i = 0; i < 7; i++) { const a = i * 0.9; put('trunk', tint(at(new THREE.SphereGeometry(0.17, 20, 14), bend + Math.cos(a) * 0.26, H - 0.25, Math.sin(a) * 0.26), '#6a4a28')); }
  for (let f = 0; f < 26; f++) {
    const a = f * 2.39996, up = f / 26, len = 3.3 + r() * 0.9, rise = 1.5 - up * 1.7, drop = 1.7 + up * 1.4, spine = (k) => new THREE.Vector3(len * k * (1 - 0.18 * k), rise * Math.sin(k * 1.9) - drop * k * k, 0), m = new THREE.Matrix4().makeRotationY(a).setPosition(bend, H, 0), leaf = [];
    leaf.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => spine(i / 6))), 24, 0.03, 6));
    for (let i = 3; i < 46; i++) for (const s of [-1, 1]) { // leaflets
      const k = i / 46, b = spine(k), l = 0.95 * Math.sin(Math.min(1, k * 1.15 + 0.1) * Math.PI) ** 0.6 + 0.08, g = new THREE.PlaneGeometry(l, 0.075, 4, 1), q = g.attributes.position;
      for (let v = 0; v < q.count; v++) { const u = q.getX(v) / l + 0.5; q.setXYZ(v, u * l, -u * u * l * 0.5, q.getY(v) * (1 - u * 0.85)); }
      g.computeVertexNormals(); g.rotateY(-s * (1.05 - k * 0.35) + (r() - 0.5) * 0.15); g.translate(b.x, b.y, 0); leaf.push(g);
    }
    put('frond', tint(merge(leaf.map((g) => tint(g, '#ffffff'))), up > 0.8 ? '#a8913a' : ['#3f9a48', '#57b04a', '#2f8448'][f % 3]).applyMatrix4(m));
  }
}

// ---- A crowd in its seats: 24 m wide, 8 rows, repeats sideways ------------------------------------------

function crowd(put) {
  const r = rng(9), SHIRTS = ['#ff4f6e', '#ffc83a', '#3fb4ff', '#f4f2ff', '#5fdc8a', '#a56bff', '#ff8a3a', '#2a3f8a', '#e8e0d0'], SKIN = ['#e8b48c', '#b97a50', '#7a4a30', '#f0c8a4', '#9a6240'], HAIR = ['#1a1210', '#3a2216', '#0f0f16', '#6a4020'];
  for (let j = 0; j < 8; j++) {
    const y = j * 1.55, z = -j * 1.15;
    put('step', tint(bar(26, 1.55, 1.3, 12, y - 0.78, z - 0.1, 0.02), '#4a4290')); put('neon', tint(bar(26, 0.05, 0.05, 12, y - 0.03, z + 0.57), '#6a5aff'));
    for (let i = 0; i < 36; i++) {
      const x = ((i + 0.5) / 36) * 24, seat = at(slab(0.52, 0.7, 0.09, 0.05), x, y, z - 0.12); put('seat', tint(seat, i % 12 < 6 ? '#ff4f9a' : '#7a5aff'));
      if (r() < 0.07) continue;
      const s = 0.95 + r() * 0.15, lean = (r() - 0.5) * 0.12, up = r() < 0.3 ? 0.22 : 0, X0 = x + lean, c = SHIRTS[Math.floor(r() * 9)], k = SKIN[Math.floor(r() * 5)], h = HAIR[Math.floor(r() * 4)];
      const person = (n, g) => { g.translate(-X0, -y, -z); g.scale(1.22, 1.22, 1.22); g.translate(X0, y, z); put(n, g); if (x < 0.6) { const q = g.clone(); q.translate(24, 0, 0); put(n, q); } if (x > 23.4) { const q = g.clone(); q.translate(-24, 0, 0); put(n, q); } };
      const chest = new THREE.CapsuleGeometry(0.19 * s, 0.34, 6, 18); chest.scale(1.15, 1, 0.8); person('shirt', tint(at(chest, X0, y + 0.42 + up, z + 0.1), c));
      const head = new THREE.SphereGeometry(0.135 * s, 22, 16); head.scale(0.92, 1.12, 1); person('skin', tint(at(head, X0, y + 0.98 + up, z + 0.12), k));
      const hair = new THREE.SphereGeometry(0.148 * s, 22, 12, 0, 6.3, 0, 1.45); hair.rotateX(-0.35); person('hair', tint(at(hair, X0, y + 1.0 + up, z + 0.1), r() < 0.25 ? SHIRTS[Math.floor(r() * 9)] : h));
      const cheer = r();
      for (const e of [-1, 1]) {
        const arm = new THREE.CapsuleGeometry(0.055, 0.36, 4, 10), raise = cheer < 0.34 || (cheer < 0.5 && e > 0); arm.translate(0, raise ? 0.22 : -0.2, 0); arm.rotateZ(raise ? -e * (0.25 + r() * 0.4) : e * 0.22); arm.rotateX(raise ? 0.15 : -0.5);
        person('shirt', tint(at(arm, X0 + e * 0.24 * s, y + 0.66 + up, z + 0.14), c));
        if (raise) person('skin', tint(at(new THREE.SphereGeometry(0.065, 12, 8), X0 + e * (0.24 + 0.2) * s, y + 1.1 + up + r() * 0.05, z + 0.2), k));
      }
      if (cheer < 0.06) person('shirt', tint(at(slab(0.8, 0.42, 0.03, 0.02), X0, y + 1.2 + up, z + 0.3), '#fff6d8'));
      if (cheer > 0.95) person('room', tint(at(slab(0.09, 0.16, 0.02, 0.01), X0 + 0.1, y + 0.8 + up, z + 0.4), '#dff0ff'));
    }
  }
}

// ---- The coast far ahead of Highway Rush --------------------------------------------------------------

function coast(put) {
  const r = rng(21), n = makeNoise(5, 64);
  const land = new THREE.PlaneGeometry(1, 1, 900, 200), p = land.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.5 - p.getY(i), z = -430 - k * 900, x = p.getX(i) * (1300 + k * 2200), wall = Math.min(1, k * 2.6), side = 0.45 + 0.55 * Math.min(1, Math.abs(x + 30) / 420);
    let a = 0.5, s = 0, u = x / 260 + 20, v = z / 260 + 40, t = 1; for (let o = 0; o < 7; o++) { const q = 1 - Math.abs(n(u, v) * 2 - 1); s += q * q * a * t; t = Math.min(1, q * 1.6); u = u * 2.03 + 11.3; v = v * 2.03 + 7.1; a *= 0.5; }
    p.setXYZ(i, x, -8 + wall * side * s * 230, z);
  }
  land.computeVertexNormals(); put('hill', tint(land, '#9a5a78'));
  // Windows four times larger than life, or they'd be too small to see from here.
  const block = (...a) => { const g = tower(...a), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4); return g; };
  const tones = ['#4a3468', '#5a3458', '#3f3a70', '#603a5a'];
  for (let i = 0; i < 130; i++) {
    const side = r() < 0.36 ? -1 : 1, z = -330 - r() * 170, x = side * (24 + r() ** 1.3 * 420) + 6, near = Math.max(0, 1 - Math.abs(x) / 330), w = 12 + r() * 16, h = 14 + r() * 40 + near * near * 90 * r();
    put('tower', block(x, -8, z, w, h, w, tones[i % 4], Math.floor(r() * 50))); if (r() < 0.5) put('tower', block(x, -8 + h, z, w * 0.6, 4 + r() * 12, w * 0.6, tones[i % 4], 3));
  }
  put('sea', tint(new THREE.PlaneGeometry(4000, 1400).rotateX(-Math.PI / 2).translate(-2020, -2, -700), '#ffffff'));
}

const SHOTS = {
  front0: { box: [0, 0, 24, 28], size: [1024, 1195] }, front1: { box: [0, 0, 24, 28], size: [1024, 1195] }, front2: { box: [0, 0, 24, 28], size: [1024, 1195] }, front3: { box: [0, 0, 24, 28], size: [1024, 1195] },
  palm0: { box: [-4.6, -0.2, 4.6, 9.8], size: [768, 832], clear: true }, palm1: { box: [-4.6, -0.2, 4.6, 9.8], size: [768, 832], clear: true },
  crowd: { box: [0, 0, 24, 15], size: [2048, 1280], tilt: 0.5 },
  coast: { size: [3072, 1536], fov: 2 * Math.atan(575 / 520 / 2) * 180 / Math.PI, shift: 0.12 },
};
export function build() {
  const { parts, add } = collector(), into = (shot) => (name, geo) => add(`${shot}-${name}`, geo.attributes.color ? geo : tint(geo, '#8f86a0'));
  FRONTS.forEach((f, i) => f(into(`front${i}`), rng(31 + i)));
  palm(into('palm0'), 3); palm(into('palm1'), 8); crowd(into('crowd')); coast(into('coast'));
  return parts;
}
export const info = () => ({ shots: SHOTS, camera: { from: [0, 6, 0], to: [0, 6, -10], fov: 50 }, sun: [-20, 60, -250] });

// ---- Ground, painted flat. Every tile repeats without a seam ----------------------------------------------

/** Pixels from fn(u, v, x, y) -> [r, g, b], u and v from 0 to 1. */
const pixels = (g, w, h, fn) => { const img = g.createImageData(w, h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const c = fn(x / w, y / h, x, y); img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255; } g.putImageData(img, 0, 0); };
/** Seamless noise: `across` and `down` are how many bumps fit in the tile. */
const seamless = (seed) => {
  const made = new Map();
  return (u, v, across, down, oct = 5) => {
    let layers = made.get(across * 4096 + down);
    if (!layers) made.set(across * 4096 + down, layers = []);
    while (layers.length < oct) { const o = layers.length, r = rng((seed + o) * 97 + across * 7 + down), w = Math.round(across * 2 ** o), h = Math.round(down * 2 ** o); layers.push({ w, h, g: Float32Array.from({ length: w * h }, () => r()) }); }
    let s = 0, a = 0.5, t = 0;
    for (let o = 0; o < oct; o++) {
      const { w, h, g } = layers[o], x = (u - Math.floor(u)) * w, y = (v - Math.floor(v)) * h, x0 = Math.floor(x) % w, y0 = Math.floor(y) % h, x1 = (x0 + 1) % w, y1 = (y0 + 1) % h;
      let fx = x - Math.floor(x), fy = y - Math.floor(y); fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const p = g[y0 * w + x0], q = g[y0 * w + x1], m = g[y1 * w + x0], n = g[y1 * w + x1];
      s += (p + (q - p) * fx + (m - p) * fy + (p - q - m + n) * fx * fy) * a; t += a; a *= 0.55;
    }
    return s / t;
  };
};

/** Asphalt with stones in it, wheel tracks, patches and tar-filled cracks. */
function asphalt(w, h, { seed, across, down, base, wear, marks }) {
  const n = seamless(seed), r = rng(seed);
  return picture(w, h, (g) => {
    pixels(g, w, h, (u, v) => { const stone = r(), k = base + (n(u, v, across, down, 7) - 0.5) * 34 + (stone > 0.985 ? 30 : stone < 0.03 ? -14 : (stone - 0.5) * 13) + (n(u, v, across * 24, down * 24, 2) - 0.5) * 22 - wear(u) * (0.7 + n(u, v, 4, 6) * 0.6); return [k, k * 0.97, k * 1.1]; });
    const wrapped = (fn) => { for (const o of [-h, 0, h]) { g.save(); g.translate(0, o); fn(); g.restore(); } };
    for (let i = 0; i < 5; i++) { const x = r() * w * 0.9, y = r() * h, a = 60 + r() * 130, b = 90 + r() * 240, dark = r() < 0.6; wrapped(() => { g.fillStyle = dark ? 'rgba(12,10,18,.24)' : 'rgba(150,140,150,.1)'; g.fillRect(x, y, a, b); g.strokeStyle = 'rgba(8,6,12,.5)'; g.lineWidth = 3; g.strokeRect(x, y, a, b); }); }
    for (let i = 0; i < 9; i++) { const pts = [[r() * w, r() * h]]; let a = r() * 6.28; for (let k = 0; k < 34; k++) { a += (r() - 0.5) * 1.1; const [x, y] = pts[k]; pts.push([x + Math.cos(a) * 16, y + Math.sin(a) * 16]); } wrapped(() => { g.strokeStyle = 'rgba(8,6,12,.6)'; g.lineWidth = 1.6 + (i % 3); g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }); }
    // Worn paint: drawn on its own, then rubbed away where the noise says so.
    const c = document.createElement('canvas'); c.width = w; c.height = h; const p = c.getContext('2d'); marks(p, w, h);
    const d = p.getImageData(0, 0, w, h); for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d.data[i]) d.data[i] *= Math.min(1, Math.max(0.25, 2.5 - n(x / w, y / h, across * 10, down * 10, 4) * 2.9)); p.putImageData(d, 0, 0); g.drawImage(c, 0, 0);
  });
}
const LANES = 6, SHOULDER = 1.3 / (LANES * 3.7 + 2.6);
export const images = async () => {
  const sky = picture(3072, 1536, (g, W, H) => {
    const b = g.createLinearGradient(0, 0, 0, H * 0.63); [[0, '#2a2468'], [0.35, '#74409a'], [0.62, '#e2608a'], [0.84, '#ff9a6b'], [1, '#ffd890']].forEach(([k, c]) => b.addColorStop(k, c)); g.fillStyle = b; g.fillRect(0, 0, W, H);
    const x = W * 0.46, y = H * 0.545, l = g.createRadialGradient(x, y, 0, x, y, W * 0.24); [[0, '#fffbe6'], [0.16, '#fff0b8'], [0.18, 'rgba(255,214,130,.85)'], [0.5, 'rgba(255,150,100,.3)'], [1, 'rgba(255,120,100,0)']].forEach(([k, c]) => l.addColorStop(k, c)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    const V = { from: [0, 6, 0], to: [0, 6, -10], fov: SHOTS.coast.fov };
    g.drawImage(clouds({ camera: V, sun: [-0.08, 0.12, -1], top: 150, bottom: 62, cover: 1.42, grain: 0.04, far: 1500, shade: '#8a4a90', blush: '#e8628a', light: '#ffd09a', w: 1024, h: 512 }), -W * 0.12, 0, W * 1.24, H * 1.24);
  });
  return {
    'coast-sky': sky,
    road: asphalt(1024, 2048, { seed: 9, across: 6, down: 8, base: 64, wear: (u) => { const k = (u - SHOULDER) / (1 - SHOULDER * 2) * LANES; return Math.max(0, Math.abs(Math.sin(k * Math.PI * 2)) - 0.45) * 22; }, marks: (g, w, h) => {
      const lane = (1 - SHOULDER * 2) / LANES; g.fillStyle = '#fff3dc'; for (let l = 1; l < LANES; l++) for (let k = 0; k < 2; k++) g.fillRect(w * (SHOULDER + lane * l) - 5, h * (k * 0.5 + 0.1), 10, h * 0.2);
      g.fillStyle = '#ffc13b'; g.fillRect(w * SHOULDER - 9, 0, 11, h); g.fillRect(w * (1 - SHOULDER) - 2, 0, 11, h);
    } }),
    strip: asphalt(1024, 1024, { seed: 6, across: 9, down: 4, base: 58, wear: (u) => { const W = 3.9 * 8 + 4; return Math.pow(Math.abs(Math.sin((u * W - 2) / 3.9 * Math.PI)), 4) * 24; }, marks: (g, w, h) => { const W = 3.9 * 8 + 4; g.fillStyle = '#f4f0ff'; for (let l = 0; l <= 8; l++) g.fillRect((2 + l * 3.9) / W * w - 2.5, 0, 5, h); } }),
    sand: picture(1024, 1024, (g, w, h) => { const n = seamless(3), r = rng(4); pixels(g, w, h, (u, v) => { const a = n(u, v, 5, 5, 6), rip = Math.sin((v * 34 + n(u, v, 4, 6, 4) * 5) * 6.283) * 7 * n(u, v, 3, 3, 2), k = 0.78 + (a - 0.5) * 0.4 + (r() - 0.5) * 0.12 + rip / 100; return [238 * k, 166 * k, 122 * k]; }); }),
    verge: picture(1024, 1024, (g, w, h) => {   // paving, then dusk grass
      const n = seamless(13), r = rng(14); pixels(g, w, h, (u, v) => { const a = n(u, v, 6, 6, 7), b = r(); const k = 0.6 + (a - 0.5) * 1.1 + (b - 0.5) * 0.45; return [86 * k, 92 * k, 62 * k]; });
      for (let i = 0; i < 9000; i++) { const x = r() * w, y = r() * h; g.strokeStyle = `rgba(${90 + r() * 90 | 0},${110 + r() * 70 | 0},60,.35)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y - 4 - r() * 6); g.stroke(); }
    }),
    paving: picture(512, 512, (g, w, h) => { const n = seamless(23), r = rng(24), tone = Array.from({ length: 16 }, () => 0.85 + r() * 0.25); pixels(g, w, h, (u, v) => { const fx = (u * 4) % 1, fy = (v * 4) % 1, gap = Math.min(fx, 1 - fx, fy, 1 - fy) < 0.016, k = (gap ? 0.4 : tone[Math.floor(u * 4) + Math.floor(v * 4) * 4]) * (0.82 + n(u, v, 6, 6, 6) * 0.35 + (r() - 0.5) * 0.08); return [176 * k, 146 * k, 150 * k]; }); }),
    sea: picture(1024, 1024, (g, w, h) => { const n = seamless(33); pixels(g, w, h, (u, v) => { const wob = n(u, v, 4, 6, 3) * 0.5, a = n((u + wob * 0.2) % 1, v, 5, 22, 5), b = 1 - Math.abs(n(u, v, 9, 44, 4) * 2 - 1), k = Math.max(0, a * 0.65 + b * 0.5 - 0.42) * 1.7, s = Math.max(0, k - 0.62) * 3.2; return [58 + k * 150 + s * 90, 54 + k * 84 + s * 100, 112 + k * 40 + s * 20]; }); }),
  };
};

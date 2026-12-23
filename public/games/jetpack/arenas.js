// The five Jetstorm arenas in 3D. Each theme says how its platforms are built,
// what stands behind them and what floats in the air. world.js puts them on stage.
//
// Units: 40 game pixels = 1. The fight happens on the plane z = 0, the floor's top is y = 0.

import { THREE, paint, rng, makeNoise, slab, tint, merge } from '../kit/gfx.js';
import { skyTexture, Towers } from '../kit/scenery.js';

export const U = 1 / 40;
export const X = (x) => (x - 960) * U;
export const Y = (y) => (1040 - y) * U;

const DEPTH = 2.8;   // how deep platforms are, front to back

// ---- Building blocks ----------------------------------------------------------------

const grain = paint(256, 256, (g, w, h) => {
  const n = makeNoise(9, 16), img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = 255 * (n.fbm((i % w) / 16, Math.floor(i / w) / 16, 4) * 0.8 + 0.1); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
}, { srgb: false, repeat: [1, 1] });

/** Vertex-colored material with a rocky or brushed grain worked in, so surfaces never look flat. */
function solid({ rough = 0.7, metal = 0, grainAmount = 0.5, grainScale = 0.22, flat = false, stretch = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, flatShading: flat });
  m.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D grain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float gr = texture2D(grain, vec2(vAt.x * ${stretch.toFixed(3)} + vAt.z * .37, vAt.y + vAt.z * .61) * ${grainScale.toFixed(3)}).r;
      diffuseColor.rgb *= ${(1 - grainAmount * 0.5).toFixed(3)} + gr * ${grainAmount.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `grain${grainAmount}/${grainScale}/${stretch}`;
  return m;
}
const lit = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

const at = (g, x, y, z = 0) => { g.translate(x, y, z); return g; };
const box = (w, h, d, color, x, y, z = 0, r = 0.05) => tint(at(slab(w, h, d, r, 1), x, y, z), color);

/** A box pushed around by noise: rock, ice or earth. Bottom at y = 0. */
function rocky(w, h, d, { amp = 0.25, seed = 1, seg = 0.7, taper = 0, flatTop = true, ends = 0 } = {}) {
  const n = makeNoise(seed, 32);
  const g = new THREE.BoxGeometry(w, h, d, Math.min(40, Math.max(2, Math.round(w / seg))), Math.max(2, Math.round(h / seg)), Math.max(2, Math.round(d / seg)));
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

/** A light shaft or beam that fades at its ends. */
const beamTex = paint(64, 256, (g, w, h) => {
  const img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const u = (i % w) / w, v = Math.floor(i / w) / h; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255 * Math.sin(u * Math.PI) ** 2 * (1 - v) * Math.min(1, v * 6); }
  g.putImageData(img, 0, 0);
});
function beam(color, w, h, opacity) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: beamTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  m.renderOrder = 2;
  return m;
}

/** Glowing texture that streams downward or along: lava and water. */
function flow(colors, seed, w = 128, h = 256, stretch = 5) {
  return paint(w, h, (g) => {
    const n = makeNoise(seed, 8), img = g.createImageData(w, h), cs = colors.map((c) => new THREE.Color(c).convertLinearToSRGB());
    for (let i = 0; i < w * h; i++) {
      const u = ((i % w) / w) * 8, v = (Math.floor(i / w) / h) * 8;
      const f = Math.min(0.999, Math.max(0, (n.fbm(u, v, 4) * 0.7 + n(u * stretch / 2 | 0 ? u * 2 : u, v) * 0.3 - 0.22) * 1.8)) * (cs.length - 1), k = Math.floor(f), a = cs[k], b = cs[Math.min(cs.length - 1, k + 1)], t = f - k;
      img.data[i * 4] = (a.r + (b.r - a.r) * t) * 255; img.data[i * 4 + 1] = (a.g + (b.g - a.g) * t) * 255; img.data[i * 4 + 2] = (a.b + (b.b - a.b) * t) * 255; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [1, 1] });
}

function sky(group, tex, horizon = 0.62) {
  const w = 300, h = 150, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false }));
  m.position.set(0, EYE + h * (horizon - 0.5), -190);
  m.renderOrder = -10;
  group.add(m);
  return m;
}
export const EYE = 13;   // camera height: the horizon line on screen

// ---- Themes ---------------------------------------------------------------------------
// deck(w, h, r, b): parts for a thin platform. block(w, h, r, b): a wall or the floor.
// Both return { body, glow, extra } geometry lists centred on x, with the top at y = 0.

const PINK = '#ff4fb8', CYAN = '#3fe8ff';

const neon = {
  light: { key: ['#ffd9f0', 2.3, [-14, 26, 24]], hemi: ['#a89cff', '#5a2a70', 1.5], fog: ['#8a4aa8', 26, 118],
    env: { top: '#5a5ae0', side: '#d070c0', floor: '#2a1a50', intensity: 0.9, lamps: [['#ffffff', 7, -0.3, 0.8, 0.6, 0.5], [CYAN, 6, 0.9, 0.2, 0.4, 0.5], [PINK, 6, -0.9, 0.1, 0.4, 0.5]] } },
  material: () => solid({ rough: 0.36, metal: 0.45, grainAmount: 0.28, stretch: 0.15 }),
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
  scene(group) {
    const r = rng(12);
    sky(group, skyTexture({ stops: [[0, '#1c1a5e'], [0.45, '#6a3aa8'], [0.78, '#ff6aa8'], [1, '#ffc08a']], sun: [0.64, 0.5, 60, '#ffe2b0', 'rgba(255,150,170,.75)'], clouds: '#ffa0c8', cloudAlpha: 0.7, hills: [], city: '#4a2c78', stars: 220, horizon: 0.62, seed: 8 }));
    const base = new THREE.Group(); base.position.y = -34; group.add(base);
    const towers = new Towers(base, 70, 21, 0.34, 0.3);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 20; i++) {
      const w = 5 + r() * 5, x = (i - 9.5) * (6.4 + row * 3) + r() * 3, h = 34 + (row ? 4 : -6) + r() ** 1.6 * (17 + row * 6);
      towers.put(x, -17 - row * 24 - r() * 8, w, h, w, ['#c8b8ff', '#a8b0ff', '#ffb0e0'][i % 3]);
    }
    towers.flush();
    // Billboards on the near rooftops.
    const signs = [['JET', 'COLA', '#ff4fb8', '#ffe45e'], ['ドラゴン', 'NOODLE', '#ff5a3a', '#fff2c8'], ['NOVA', 'MOTORS', '#2ac8ff', '#ffffff'], ['24H', 'ARCADE', '#8a5aff', '#8affea'], ['STORM', 'FM 98', '#2ad88a', '#f4ffe0']];
    signs.forEach(([a, b, c1, c2], i) => {
      const t = paint(512, 288, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, c1); bg.addColorStop(1, '#2a1660'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(w * 0.8, h * 0.3, 130, 0, 7); g.fill();
        g.textAlign = 'center'; g.fillStyle = c2; g.font = '800 150px "Baloo 2", sans-serif'; g.fillText(a, w / 2, 155, w - 60); g.font = '700 74px Outfit, sans-serif'; g.fillStyle = '#fff'; g.fillText(b, w / 2, 240, w - 80);
        g.strokeStyle = c2; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
      });
      const x = [-20, -8.6, 6, 14.5, 24][i], y = [16.5, 8.5, 18.2, 9.5, 17][i], s = [7, 5.6, 6.4, 5.6, 7][i];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.5625), new THREE.MeshBasicMaterial({ map: t, color: '#b0a4c8', fog: true, toneMapped: false }));
      m.position.set(x, y, -12 - (i % 2) * 1.4); m.rotation.y = (i % 2 ? -1 : 1) * 0.16;
      group.add(m);
      const back = new THREE.Mesh(merge([box(s + 0.4, s * 0.5625 + 0.4, 0.3, '#2c2658', 0, -s * 0.28 - 0.2, -0.22), box(0.3, 30, 0.3, '#2c2658', -s * 0.3, -30, -0.4), box(0.3, 30, 0.3, '#2c2658', s * 0.3, -30, -0.4)]), new THREE.MeshLambertMaterial({ vertexColors: true }));
      back.position.copy(m.position); back.rotation.copy(m.rotation); group.add(back);
    });
    const beams = [-18, 4, 21].map((x, i) => { const b = beam(['#a0c8ff', '#ffb0e8', '#b0a0ff'][i], 5, 70, 0.34); b.geometry.translate(0, 35, 0); b.position.set(x, -10, -48); b.rotation.x = 0; group.add(b); return b; });
    const cars = Array.from({ length: 16 }, (_, i) => ({ x: r() * 90 - 45, y: 4 + r() * 18, z: -14 - r() * 18, v: (i % 2 ? 1 : -1) * (5 + r() * 6) }));
    return (t, dt, fx) => {
      beams.forEach((b, i) => { b.rotation.z = Math.sin(t * 0.25 + i * 2) * 0.5; });
      for (const c of cars) { c.x += c.v * dt; if (Math.abs(c.x) > 46) c.x = -46 * Math.sign(c.v); fx.glow(c.x, c.y, c.z, c.v > 0 ? '#ff4a5a' : '#fff0c8', 0.9, 0.9); fx.glow(c.x - Math.sign(c.v) * 0.8, c.y, c.z, c.v > 0 ? '#ff4a5a' : '#fff0c8', 0.6, 0.5); }
    };
  },
};

const LAVA = ['#8a1404', '#e8380a', '#ff7a14', '#ffc63a', '#fff0a0'];
const lava = {
  light: { key: ['#ffd0a0', 2.4, [-12, 26, 22]], hemi: ['#ffe4d8', '#c87858', 1.3], fog: ['#d8501c', 14, 120],
    env: { top: '#8a7a90', side: '#c8a090', floor: '#b0502a', intensity: 0.8, lamps: [['#ffffff', 6, -0.3, 0.8, 0.6, 0.5], ['#ff8a40', 4, 0.2, -0.8, 0.3, 0.6]] } },
  material: () => solid({ rough: 0.85, grainAmount: 0.7, grainScale: 0.3, flat: true }),
  deck(w, h, r, b) {
    const seed = Math.floor(r() * 1e4), g = rocky(w, h + 0.75, DEPTH, { amp: 0.2, seed, seg: 0.55, taper: 0.18, ends: 0.55 }); g.translate(0, -h - 0.75, 0);
    shade(g, (x, y, z, ny) => (ny > 0.6 && y > -0.15 ? '#9a8a9c' : y < -h ? '#3c2c3e' : '#54424f'));
    const glow = [];
    for (let i = 0; i < w * 1.3; i++) { const c = box(0.16 + r() * 0.5, 0.05 + r() * 0.05, 0.1, r() < 0.5 ? '#ffb03a' : '#ff6a1a', (r() - 0.5) * (w - 0.8), -0.25 - r() * 0.6, DEPTH / 2 + 0.05 - r() * 0.06); glow.push(c); }
    if (b.move) for (const s of [-1, 1]) glow.push(tint(at(new THREE.CylinderGeometry(0.42, 0.16, 0.3, 12), s * w * 0.28, -h - 0.85, 0), '#ffc04a'));
    return { body: [g], glow };
  },
  block(w, h, r, b) {
    const g = b.floor ? rocky(w, 3, DEPTH, { amp: 0.16, seed: 4, seg: 0.8 }) : rocky(w, h + 0.4, DEPTH, { amp: 0.2, seed: 8, seg: 0.6 });
    g.translate(0, b.floor ? -3 : -h - 0.4, 0);
    shade(g, (x, y, z, ny) => (ny > 0.6 && y > -0.2 ? '#8e7e90' : '#4c3a48'));
    const glow = [];
    for (let i = 0; i < (b.floor ? 40 : 14); i++) glow.push(box(0.2 + r() * 0.7, 0.07, 0.1, r() < 0.5 ? '#ffb03a' : '#ff5a1a', (r() - 0.5) * (w - 1), b.floor ? -0.3 - r() * 0.5 : -0.4 - r() * (h - 0.6), DEPTH / 2 + 0.06));
    return { body: [g], glow };
  },
  scene(group) {
    const r = rng(5);
    const tex = skyTexture({ stops: [[0, '#2a0e24'], [0.45, '#7a1f2a'], [0.8, '#f0602a'], [1, '#ffc46a']], sun: null, clouds: '#ff8a5a', cloudAlpha: 0.85, hills: ['#7a2424'], city: null, stars: 0, horizon: 0.62, seed: 14, ground: '#d8501c' });
    const g = tex.image.getContext('2d'), hz = 1024 * 0.62;
    // The volcano, with lava running down it.
    const cone = g.createLinearGradient(0, hz - 330, 0, hz); cone.addColorStop(0, '#3a1220'); cone.addColorStop(1, '#8a2c20');
    const gl = g.createRadialGradient(1010, hz - 320, 10, 1010, hz - 320, 330); gl.addColorStop(0, 'rgba(255,220,130,.95)'); gl.addColorStop(0.3, 'rgba(255,120,40,.5)'); gl.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = gl; g.fillRect(600, 0, 820, hz);
    g.fillStyle = cone; g.beginPath(); g.moveTo(640, hz + 4); g.quadraticCurveTo(880, hz - 90, 950, hz - 310); g.lineTo(1075, hz - 305); g.quadraticCurveTo(1150, hz - 90, 1400, hz + 4); g.fill();
    g.lineCap = 'round';
    for (const [x0, x1, w] of [[980, 860, 9], [1010, 1030, 13], [1050, 1190, 8]]) for (const [c, k] of [['#ff5a14', 1], ['#ffd05a', 0.45]]) { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.moveTo(x0, hz - 306); g.bezierCurveTo(x0 + (x1 - x0) * 0.2, hz - 180, x1 + 30, hz - 160, x1, hz + 4); g.stroke(); }
    tex.needsUpdate = true;
    sky(group, tex);
    const lake = flow(LAVA, 3, 256, 256, 1); lake.repeat.set(12, 9);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(360, 190).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: lake, toneMapped: false }));
    pool.position.set(0, -3.4, -98); group.add(pool);
    const rocks = [];
    for (let i = 0; i < 15; i++) {
      const z = -9 - r() * 34, side = i % 2 ? 1 : -1, x = side * (3 + r() * 30) * (1 - z / 70), h = 7 + r() * 15, w = 2.5 + r() * 3.5;
      const c = rocky(w, h, w, { amp: 0.7, seed: 50 + i, seg: 1.5, taper: -0.5, flatTop: false }); c.rotateX(Math.PI); c.translate(x, h - 4, z);
      rocks.push(shade(c, (a, y) => (y < -1.6 ? '#ff7a2a' : y < 0.5 ? '#a8402a' : '#5a3034')));
    }
    for (let i = 0; i < 13; i++) { const h = 3 + r() * 6, c = rocky(3 + r() * 3, h, 3, { amp: 0.5, seed: 90 + i, seg: 1.2, taper: 0.9, flatTop: false }); c.translate((i - 6) * 7 + r() * 3, 27.5 - h * 0.8, -9 - r() * 8); rocks.push(shade(c, () => '#4a2830')); }
    group.add(new THREE.Mesh(merge(rocks), solid({ rough: 0.95, grainAmount: 0.8, flat: true })));
    const falls = flow(LAVA, 6); falls.repeat.set(1, 1.6);
    const fallMat = new THREE.MeshBasicMaterial({ map: falls, toneMapped: false });
    const places = [[-20, -15, 3, 26], [19.5, -17, 3.6, 28], [-3, -26, 2.6, 22]];
    for (const [x, z, w, h] of places) {
      const cliff = rocky(w + 6, h + 5, 4, { amp: 1, seed: 7 + w * 10, seg: 1.6 }); cliff.translate(x, -5, z - 2.6); group.add(new THREE.Mesh(shade(cliff, (a, y) => (y < 0 ? '#a83c24' : '#603038')), solid({ rough: 0.95, grainAmount: 0.8, flat: true })));
      const geo = new THREE.CylinderGeometry(w / 2, w / 2 + 0.3, h, 14, 1, true, -Math.PI / 2, Math.PI); const f = new THREE.Mesh(geo, fallMat); f.scale.z = 0.35; f.position.set(x, h / 2 - 4, z); group.add(f);
    }
    return (t, dt, fx, low) => {
      lake.offset.set(t * 0.01, t * 0.02); falls.offset.y = t * 0.22;
      for (const [x, z, w] of places) { fx.glow(x, 0, z + 1, '#ff7a1a', 10, 0.5); fx.glow(x, 12, z + 1, '#ff6a1a', 9 + w, 0.22); }
      fx.glow(Math.sin(t * 0.3) * 3, 25, -120, '#ff7a30', 40, 0.25);
      if (Math.random() < dt * (low ? 8 : 26)) fx.puff(Math.random() * 56 - 28, -2 + Math.random() * 6, Math.random() * -12 + 3, Math.random() - 0.5, 2 + Math.random() * 3, 0, Math.random() < 0.5 ? '#ffb03a' : '#ff6a1a', 0.22 + Math.random() * 0.18, 3.5, -0.6);
    };
  },
};

const frost = {
  light: { key: ['#fff4e4', 2.7, [-14, 26, 22]], hemi: ['#bfe4ff', '#6a8ad0', 1.4], fog: ['#6fa4e4', 20, 130],
    env: { top: '#7ab8ff', side: '#d8f0ff', floor: '#5a80c8', intensity: 1, lamps: [['#ffffff', 8, -0.3, 0.8, 0.6, 0.6], ['#8affe0', 4, 0.8, 0.4, -0.4, 0.8]] } },
  material: () => solid({ rough: 0.42, grainAmount: 0.2, grainScale: 0.3 }),
  deck(w, h, r, b) {
    const body = [], glow = [];
    const ice = rocky(w, h + 0.35, DEPTH, { amp: 0.12, seed: Math.floor(r() * 1e4), seg: 0.6, taper: 0.12 }); ice.translate(0, -h - 0.4, 0);
    body.push(shade(ice, (x, y) => (y < -h * 0.8 ? '#4a8ad8' : '#86c4f4')));
    // Snow lies in soft rolls along the top.
    const snow = slab(w + 0.18, 0.3, DEPTH + 0.2, 0.15); snow.translate(0, -0.24, 0); body.push(tint(snow, '#ffffff'));
    for (let x = -w / 2 + 0.2; x < w / 2; x += 0.6 + r() * 0.8) { const s = new THREE.SphereGeometry(0.2 + r() * 0.2, 10, 7); s.scale(1.6, 0.7, 0.6); body.push(tint(at(s, x, -0.2, DEPTH / 2 + 0.04), '#f4faff')); }
    for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.28 + r() * 0.5) { const l = 0.25 + r() * 0.75, c = new THREE.ConeGeometry(0.09, l, 6); c.rotateX(Math.PI); body.push(tint(at(c, x, -h - 0.3 - l / 2, DEPTH / 2 - 0.3 - r() * 0.5), '#c8ecff')); }
    if (b.move) for (const s of [-1, 1]) { body.push(box(0.6, 0.5, 0.9, '#5a6a94', s * w * 0.3, -h - 0.85)); glow.push(box(0.4, 0.12, 0.5, '#7affea', s * w * 0.3, -h - 0.95)); }
    return { body, glow };
  },
  block(w, h, r, b) {
    const body = [], H = b.floor ? 3 : h, ice = rocky(w, H, DEPTH, { amp: 0.14, seed: 31, seg: 0.8 }); ice.translate(0, -H, 0);
    body.push(shade(ice, (x, y) => (y < -H * 0.6 ? '#4f90dc' : '#7ab8ee')));
    body.push(tint(at(slab(w + 0.2, 0.28, DEPTH + 0.2, 0.14), 0, -0.23, 0), '#ffffff'));
    for (let x = -w / 2; x < w / 2; x += 0.5 + r()) { const s = new THREE.SphereGeometry(0.2 + r() * 0.22, 10, 7); s.scale(1.7, 0.8, 0.6); body.push(tint(at(s, x, -0.2, DEPTH / 2 + 0.05), '#f4faff')); }
    if (b.floor) for (const [x, k] of [[-21, 1.4], [-10.5, 0.8], [9.6, 0.9], [20.6, 1.5]]) for (let i = 0; i < 4; i++) { const l = (1.4 + r() * 1.8) * k, c = new THREE.ConeGeometry(0.42 * k, l * 1.5, 5); c.rotateZ((i - 1.5) * -0.32); body.push(tint(at(c, x + (i - 1.5) * 0.5 * k, l * 0.5, -3), ['#a8e4ff', '#d8f6ff', '#7ac8ff', '#b8e8ff'][i])); }
    return { body, glow: [] };
  },
  scene(group) {
    const r = rng(9);
    const tex = skyTexture({ stops: [[0, '#1f3f9a'], [0.5, '#4f8ae0'], [0.82, '#8fc0fa'], [1, '#ffd8d0']], sun: [0.3, 0.44, 44, '#fff6e0', 'rgba(255,240,220,.7)'], clouds: '#ffffff', cloudAlpha: 0.35, hills: ['#86aee6', '#6a96da'], city: null, stars: 160, horizon: 0.62, seed: 30, ground: '#7fb0e8' });
    const g = tex.image.getContext('2d');
    // Aurora ribbons.
    g.globalCompositeOperation = 'screen';
    const n = makeNoise(4);
    for (const [c, y0, k] of [['90,255,200', 300, 1], ['140,190,255', 370, 2], ['210,140,255', 235, 3]]) for (let x = 500; x < 1600; x += 3) {
      const y = y0 + (n.fbm(x / 210 + k * 9, k, 3) - 0.5) * 330, len = 110 + n(x / 26, k) * 130, a = 0.55 * Math.sin(((x - 500) / 1100) * Math.PI) * (0.4 + n(x / 14, k + 4) * 0.7);
      const l = g.createLinearGradient(0, y - len, 0, y + 18); l.addColorStop(0, `rgba(${c},0)`); l.addColorStop(0.85, `rgba(${c},${a})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(x, y - len, 3.4, len + 18);
    }
    g.globalCompositeOperation = 'source-over'; tex.needsUpdate = true;
    sky(group, tex);
    // Peaks.
    const parts = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
      const h = 12 + r() * 14 + row * 5, c = new THREE.ConeGeometry(h * 0.62, h, 9, 7), p = c.attributes.position, m = makeNoise(row * 20 + i + 1, 16);
      for (let k = 0; k < p.count; k++) { const e = 1 - (p.getY(k) / h + 0.5); const x = p.getX(k), z = p.getZ(k); if (e > 0.02) { p.setX(k, x + (m(x + 20, z + p.getY(k) + 20) - 0.5) * 4.5); p.setZ(k, z + (m(z + 50, x + 50) - 0.5) * 4); p.setY(k, p.getY(k) + (m(x * 2 + 9, z * 2 + 9) - 0.5) * 2.4); } }
      const f = c.toNonIndexed(); f.computeVertexNormals(); f.translate((i - 4) * (13 + row * 5) + r() * 7, h / 2 - 9, -26 - row * 26 - r() * 8);
      parts.push(shade(f, (x, y, z, ny) => (ny > 0.42 + (y < 0 ? 0.2 : 0) || y > h * 0.62 ? '#a9ccf6' : '#4f78c4')));
    }
    const field = new THREE.PlaneGeometry(300, 240, 50, 30).rotateX(-Math.PI / 2), fp = field.attributes.position, fn = makeNoise(77);
    for (let i = 0; i < fp.count; i++) fp.setY(i, fn.fbm(fp.getX(i) / 14 + 30, fp.getZ(i) / 14 + 30, 3) * 6 - 6.5);
    field.computeVertexNormals(); parts.push(tint(at(field, 0, 0, -124), '#a4c6f2'));
    group.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
    // Research station: domes, tubes, mast.
    const st = [], lamps = [];
    for (const [x, z, s] of [[-13, -14, 3.6], [-5.5, -17, 2.6], [12, -15, 4], [20.5, -19, 3]]) {
      st.push(tint(at(new THREE.SphereGeometry(s, 24, 12, 0, 6.3, 0, 1.6), x, -1.2, z), '#f4f8ff'), tint(at(new THREE.CylinderGeometry(s * 1.04, s * 1.1, 1.6, 24), x, -1.6, z), '#ff7a4a'));
      for (let i = 0; i < 5; i++) { const a = -1.1 + i * 0.55; const w = box(0.75, 0.55, 0.2, '#ffd98a', 0, 0); w.rotateY(a); lamps.push(at(w, x + Math.sin(a) * s * 0.985, -0.3, z + Math.cos(a) * s * 0.985)); }
    }
    st.push(box(9, 1.2, 1.4, '#c8d8f0', -9, -1.4, -15.5, 0.4), box(9, 1.2, 1.4, '#c8d8f0', 16, -1.4, -17, 0.4));
    for (const [x, z, h] of [[-16.8, -15, 13], [7.4, -16, 11]]) { st.push(tint(at(new THREE.CylinderGeometry(0.08, 0.3, h, 6), x, h / 2 - 2, z), '#ff7a4a')); lamps.push(tint(at(new THREE.SphereGeometry(0.24, 10, 8), x, h - 1.9, z), '#ff5a5a')); }
    group.add(new THREE.Mesh(merge(st), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })), new THREE.Mesh(merge(lamps), lit()));
    const flakes = Array.from({ length: 80 }, () => ({ x: r() * 60 - 30, y: r() * 30 - 1, z: r() * 20 - 14, v: 1 + r() * 1.6, s: 0.12 + r() * 0.16, p: r() * 6 }));
    return (t, dt, fx, low) => {
      flakes.forEach((f, i) => { if (low && i > 34) return; f.y -= f.v * dt; f.x += Math.sin(t + f.p) * dt * 0.8 - dt * 0.7; if (f.y < -1) { f.y = 28; f.x = Math.random() * 64 - 28; } fx.glow(f.x, f.y, f.z, '#ffffff', f.s, 0.95); });
    };
  },
};

const jungle = {
  light: { key: ['#fff2c0', 2.8, [-10, 28, 20]], hemi: ['#b8ffd0', '#2a7a60', 1.25], fog: ['#3f9c86', 12, 100],
    env: { top: '#8affc8', side: '#4ab090', floor: '#1a4a30', intensity: 0.8, lamps: [['#fff8d0', 8, -0.3, 0.85, 0.5, 0.6]] } },
  material: () => solid({ rough: 0.85, grainAmount: 0.6, grainScale: 0.35 }),
  deck(w, h, r, b) {
    const body = [], glow = [], soil = rocky(w * 0.97, 1.5 + w * 0.06, DEPTH, { amp: 0.28, seed: Math.floor(r() * 1e4), seg: 0.6, taper: 0.55, ends: 1.1 }), H = 1.5 + w * 0.06; soil.translate(0, -H - 0.1, 0);
    body.push(shade(soil, (x, y) => (y > -0.55 ? '#8a5f3a' : y > -1 ? '#6f4c34' : '#7d7468')));
    this.turf(body, w, r);
    for (let i = 0; i < w * 0.55; i++) this.vine(body, (r() - 0.5) * (w - 0.6), -0.4, DEPTH / 2 + 0.06, 0.7 + r() * 1.7, r);
    if (r() < 0.75) this.shroom(body, glow, (r() < 0.5 ? -1 : 1) * (w / 2 - 0.7), 0, -0.95, 0.8 + r() * 0.5, r);
    if (b.move) glow.push(tint(at(new THREE.OctahedronGeometry(0.42), 0, -H - 0.35, 0.3), '#b0ff5a'));
    return { body, glow };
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
    const body = [], glow = [], H = b.floor ? 3 : h;
    if (b.floor) {
      const g = rocky(w, H, DEPTH, { amp: 0.2, seed: 5, seg: 0.8 }); g.translate(0, -H - 0.1, 0); body.push(shade(g, () => '#80583a')); this.turf(body, w, r);
      for (const [x, s] of [[-21, 2.2], [-19.2, 1.3], [-9, 1.6], [8.3, 1.3], [18.2, 1.6], [20.5, 2.4]]) this.shroom(body, glow, x, 0, -2.8, s, r);
    } else {   // old carved stone post
      body.push(box(w, H, DEPTH * 0.8, '#8f9a86', 0, -H, 0, 0.1), box(w + 0.24, 0.3, DEPTH * 0.9, '#a8b49c', 0, -0.3, 0, 0.08)); glow.push(box(w * 0.4, 0.3, 0.06, '#c8ff5a', 0, -1.1, DEPTH * 0.4 + 0.02), box(w * 0.4, 0.3, 0.06, '#c8ff5a', 0, -1.7, DEPTH * 0.4 + 0.02));
    }
    return { body, glow };
  },
  scene(group) {
    const r = rng(17);
    sky(group, skyTexture({ stops: [[0, '#1a6a6a'], [0.5, '#4ac0a0'], [0.85, '#c8f0a0'], [1, '#fff4c0']], sun: [0.42, 0.3, 40, '#fffbe0', 'rgba(255,255,210,.8)'], clouds: '#f4ffe0', cloudAlpha: 0.7, hills: ['#5ab898', '#3a9a80'], city: null, horizon: 0.62, seed: 41, ground: '#3f9c86' }));
    const wood = [], leaf = [];
    // Giant trees in three rows, roots spreading into the mist.
    const spots = []; for (let i = 0; i < 17; i++) spots.push([(i - 8) * 5.6 + r() * 4, -9 - (i % 3) * 13 - r() * 5]);
    for (const [x0, z] of spots) {
      const x = x0 * (1 - z / 80), rad = 1 + r() * 1.3, pts = Array.from({ length: 6 }, (_, k) => new THREE.Vector3(x + Math.sin(k * 0.9 + x) * 0.9, k * 7 - 6, z));
      const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, rad, 9), p = t.attributes.position, n = makeNoise(Math.floor(r() * 999), 16);
      for (let k = 0; k < p.count; k++) { const y = p.getY(k), f = 1 + Math.max(0, (3 - y) / 9) ** 2 * 1.3 + (n(p.getX(k) * 2 + 60, y * 0.3 + 9) - 0.5) * 0.3; p.setX(k, x + (p.getX(k) - x) * f); p.setZ(k, z + (p.getZ(k) - z) * f); }
      t.computeVertexNormals(); wood.push(shade(t, (a, y, c, ny) => (n(a * 1.3 + 30, y * 0.5 + 30) > 0.6 ? '#4f9a50' : '#7a5a44')));
      for (let k = 0; k < 6; k++) { const s = new THREE.IcosahedronGeometry(2.2 + r() * 2.4, 2); s.scale(1.5, 0.62, 1); leaf.push(tint(at(s, x + (r() - 0.5) * 9, 23 + r() * 7 - (k < 2 ? 3 : 0), z + (r() - 0.5) * 5), ['#3fa85a', '#58c060', '#2f8f5a'][k % 3])); }
      if (r() < 0.6) { const v = []; this.vine(v, x + 2 + r() * 2, 24, z + 1.6, 7 + r() * 9, r); leaf.push(...v); }
    }
    // Ferns and bushes at the foot.
    for (let i = 0; i < 60; i++) { const s = new THREE.IcosahedronGeometry(0.8 + r() * 1.5, 1), z = -4.5 - r() * 22; s.scale(1.4, 0.9, 1); leaf.push(tint(at(s, (r() - 0.5) * (56 - z), -1.4 + r(), z), ['#3a9a50', '#4fb45a', '#2c8050', '#74cc58'][i % 4])); }
    for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 60, z = -3.4 - r() * 4; for (let f = 0; f < 7; f++) { const c = new THREE.ConeGeometry(0.2, 2.6, 4); c.scale(1, 1, 0.25); c.translate(0, 1.3, 0); c.rotateZ((f - 3) * 0.36); leaf.push(tint(at(c, x, -0.6, z), f % 2 ? '#5fce50' : '#40a84c')); } }
    const ground = new THREE.PlaneGeometry(360, 190, 8, 8); ground.rotateX(-Math.PI / 2); leaf.push(tint(at(ground, 0, -2.6, -98), '#3f9a5a'));
    group.add(new THREE.Mesh(merge(wood), solid({ rough: 0.9, grainAmount: 0.8, grainScale: 0.3 })), new THREE.Mesh(merge(leaf), solid({ rough: 0.8, grainAmount: 0.7, grainScale: 0.5, flat: true })));
    const water = flow(['#7ad8e8', '#b8f0f4', '#e8ffff', '#ffffff'], 12); water.repeat.set(2, 1.4);
    const cliff = rocky(13, 34, 5, { amp: 1.4, seed: 71, seg: 1.8 }); cliff.translate(4, -7, -37); group.add(new THREE.Mesh(shade(cliff, (x, y, z, ny) => (ny > 0.3 ? '#4faa58' : '#7a8a7c')), solid({ rough: 0.9, flat: true })));
    const fall = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, 28, 16, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ map: water })); fall.scale.z = 0.3; fall.position.set(4, 9, -34); group.add(fall);
    const shafts = [-17, -6, 7, 18].map((x, i) => { const b = beam('#fff6b0', 5 + i % 2 * 3, 44, 0.3); b.position.set(x, 12, -6 - i * 2); b.rotation.z = -0.42; group.add(b); return b; });
    const flies = Array.from({ length: 40 }, () => ({ x: r() * 54 - 27, y: r() * 24, z: r() * 10 - 8, p: r() * 9 }));
    return (t, dt, fx, low) => {
      water.offset.y = t * 0.45;
      shafts.forEach((b, i) => { b.material.opacity = 0.24 + Math.sin(t * 0.5 + i * 1.7) * 0.09; });
      flies.forEach((f, i) => { if (low && i > 16) return; fx.glow(f.x + Math.sin(t * 0.5 + f.p) * 1.5, f.y + Math.sin(t * 0.8 + f.p * 2), f.z, i % 3 ? '#e8ff7a' : '#7affd8', 0.42, 0.45 + 0.45 * Math.sin(t * 2.4 + f.p * 3)); });
      fx.glow(4, -2, -33, '#e8ffff', 9, 0.4);
    };
  },
};

const orbit = {
  light: { key: ['#ffffff', 2.7, [-16, 24, 24]], hemi: ['#b8b0ff', '#6a4ac0', 1.1], fog: ['#2a1a5a', 90, 400],
    env: { top: '#4a4ab8', side: '#8a6ae8', floor: '#2a1a50', intensity: 0.95, lamps: [['#ffffff', 9, -0.4, 0.7, 0.6, 0.5], ['#ff8af0', 5, 0.9, -0.2, 0.3, 0.6]] } },
  material: () => solid({ rough: 0.3, metal: 0.25, grainAmount: 0.12, stretch: 0.2 }),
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
  scene(group) {
    const r = rng(23), n = makeNoise(18);
    const tex = paint(2048, 1024, (g, w, h) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256; const cg = c.getContext('2d'), img = cg.createImageData(512, 256);
      for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 512; x++, i += 4) {
        const a = n.fbm(x / 80, y / 60, 5), b = n.fbm(x / 60 + 20, y / 50 + 9, 5), band = Math.exp(-(((y - 110 - (x - 256) * 0.22) / 70) ** 2)), p = Math.max(0, a - 0.38) * 3 * band, q = Math.max(0, b - 0.45) * 3 * band;
        img.data[i] = 14 + p * 190 + q * 60; img.data[i + 1] = 9 + p * 60 + q * 130; img.data[i + 2] = 44 + p * 200 + q * 230; img.data[i + 3] = 255;
      }
      cg.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${200 + r() * 55 | 0},${210 + r() * 45 | 0},255,${0.2 + r() * 0.8})`; const s = r() ** 5 * 3.6 + 0.8; g.beginPath(); g.arc(r() * w, r() * h, s / 1.6, 0, 7); g.fill(); }
    }, { mips: false });
    sky(group, tex, 0.5);
    // Ringed gas giant.
    const bands = paint(1024, 512, (g, w, h) => {
      const img = g.createImageData(w, h), cs = ['#ffd9a0', '#f08a7a', '#fff0d0', '#c85a8a', '#ffb880', '#8a4aa0'].map((c) => new THREE.Color(c).convertLinearToSRGB());
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const u = x / w * 64, v = y / h, f = ((v * 11 + (n.fbm(u / 4, v * 14, 4) - 0.5) * 1.5) % 6 + 6) % 6, k = Math.floor(f), t = (f - k) ** 2 * (3 - 2 * (f - k)), a = cs[k], b = cs[(k + 1) % 6]; img.data[i] = (a.r + (b.r - a.r) * t) * 255; img.data[i + 1] = (a.g + (b.g - a.g) * t) * 255; img.data[i + 2] = (a.b + (b.b - a.b) * t) * 255; img.data[i + 3] = 255; }
      g.putImageData(img, 0, 0);
    }, { repeat: [1, 1] });
    const planet = new THREE.Mesh(new THREE.SphereGeometry(30, 56, 36), new THREE.MeshStandardMaterial({ map: bands, roughness: 1, fog: false, envMapIntensity: 0.25 }));
    planet.position.set(34, 26, -130); planet.rotation.z = 0.35; group.add(planet);
    const ringTex = paint(512, 8, (g, w) => { for (let x = 0; x < w; x++) { const a = Math.max(0, n(x / 11, 3) * 0.95 - (Math.abs(x - 300) < 12 ? 1 : 0)) * Math.min(1, x / 30, (w - x) / 30); g.fillStyle = `rgba(${255},${210 - x / 6 | 0},${190 + x / 12 | 0},${a})`; g.fillRect(x, 0, 1, 8); } });
    const rg = new THREE.RingGeometry(38, 62, 96, 1), uv = rg.attributes.uv, rp = rg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (Math.hypot(rp.getX(i), rp.getY(i)) - 38) / 24, 0.5);
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false })); ring.position.copy(planet.position); ring.rotation.set(-1.25, 0.34, 0); group.add(ring);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 28, 20), solid({ rough: 1, grainAmount: 1.1, grainScale: 0.16 })); tint(moon.geometry, '#c8c0f0'); moon.position.set(-34, 27, -90); group.add(moon);
    // A spinning wheel station.
    const parts = [tint(new THREE.TorusGeometry(8, 0.9, 12, 60), '#e8e6fa'), tint(new THREE.TorusGeometry(8, 0.94, 8, 60, 0.5), '#ff8a4a'), tint(new THREE.SphereGeometry(2, 20, 14), '#d4d0f0')], lamps = [];
    for (let i = 0; i < 6; i++) { const b = new THREE.CylinderGeometry(0.3, 0.3, 8, 8); b.translate(0, 4, 0); b.rotateZ(i * Math.PI / 3); parts.push(tint(b, '#a8a2d8')); }
    for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; lamps.push(tint(at(new THREE.SphereGeometry(0.2, 6, 5), Math.cos(a) * 8, Math.sin(a) * 8, 0.85), '#ffe08a')); }
    const wheel = new THREE.Group(); wheel.add(new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 })), new THREE.Mesh(merge(lamps), lit()));
    const tilt = new THREE.Group(); tilt.add(wheel); tilt.position.set(-19, 11, -44); tilt.rotation.set(0.35, 0.75, 0); group.add(tilt);
    // Solar wings and drifting rocks.
    const panels = []; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) panels.push(box(2.5, 5, 0.1, '#3a3f8a', s * (5 + i * 2.7), j * 5.3, 0, 0.03), box(2.6, 0.12, 0.16, '#d4d0f0', s * (5 + i * 2.7), j * 5.3 + 5.02)); panels.push(box(23, 0.3, 0.3, '#d4d0f0', 0, 5.1, -0.1)); const hub = new THREE.CylinderGeometry(1.2, 1.2, 8, 18); panels.push(tint(at(hub, 0, 5, 0), '#e8e6fa'), box(2.6, 0.5, 2.6, '#ff8a4a', 0, 7));
    const sat = new THREE.Mesh(merge(panels), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4 })); sat.position.set(17, 0, -58); sat.rotation.set(0.2, -0.5, 0.22); sat.scale.setScalar(0.75); group.add(sat);
    const stones = Array.from({ length: 12 }, (_, i) => { const g = new THREE.IcosahedronGeometry(0.7 + r() * 1.6, 1), p = g.attributes.position, m = makeNoise(i + 3, 16); for (let k = 0; k < p.count; k++) { const f = 0.75 + m(p.getX(k) * 1.4 + 8, p.getY(k) * 1.4 + p.getZ(k) + 8) * 0.6; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f, p.getZ(k) * f); } g.computeVertexNormals(); const s = new THREE.Mesh(tint(g, '#8a7ab0'), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); s.position.set(r() * 80 - 40, r() * 34 - 6, -16 - r() * 40); s.userData = { v: 0.3 + r() * 0.8, w: r() * 0.6 }; group.add(s); return s; });
    return (t, dt, fx) => {
      planet.rotation.y = t * 0.012; wheel.rotation.z = t * 0.12; sat.rotation.z = 0.22 + Math.sin(t * 0.15) * 0.06;
      for (const s of stones) { s.position.x += s.userData.v * dt; if (s.position.x > 48) s.position.x = -48; s.rotation.set(t * s.userData.w, t * 0.2, 0); }
      fx.glow(-34, 27, -84, '#b8b0ff', 16, 0.2);
    };
  },
};

const THEMES = { 'neon-city': neon, 'lava-core': lava, 'frost-station': frost, 'toxic-jungle': jungle, 'orbit-station': orbit };

/** Build one arena. Returns { group, light, movers: [[mesh, block index]], air(t, dt, fx, low) }. */
export function buildArena(map) {
  const T = THEMES[map.id], group = new THREE.Group(), r = rng(map.id.length * 31 + 7);
  const mat = T.material(), glowMat = lit(), body = [], glow = [], movers = [];
  map.blocks.forEach((b, i) => {
    const w = b.w * U, h = b.h * U, floor = b.solid && b.w >= 1900;
    const parts = b.oneWay ? T.deck(w, h, r, b) : T.block(floor ? 64 : w, h, r, { ...b, floor });
    if (b.move) {
      const g = new THREE.Group();
      const m = new THREE.Mesh(merge(parts.body), mat); m.castShadow = m.receiveShadow = true; g.add(m);
      if (parts.glow.length) g.add(new THREE.Mesh(merge(parts.glow), glowMat));
      group.add(g); movers.push([g, i]);
    } else {
      const x = floor ? 0 : X(b.x + b.w / 2), y = Y(b.y);
      for (const g of parts.body) body.push(g.translate(x, y, 0));
      for (const g of parts.glow) glow.push(g.translate(x, y, 0));
    }
  });
  const m = new THREE.Mesh(merge(body), mat); m.castShadow = m.receiveShadow = true; group.add(m);
  if (glow.length) group.add(new THREE.Mesh(merge(glow), glowMat));
  const air = T.scene(group);
  return { group, light: T.light, movers, air };
}

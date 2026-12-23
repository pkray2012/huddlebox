// Procedural cars for the racing games. A body is lofted from a few numbers per
// station along its length, so one function makes the coupe, sedan, van and police car.
// Cars face -z, sit on y = 0 and are measured in metres.

import { THREE, tint, merge, slab, Crowd } from './gfx.js';

const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);

/** Value of a [[z, v], ...] curve at z, eased between points. */
function curve(pts, z) {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) {
    const [z0, v0] = pts[i - 1], [z1, v1] = pts[i];
    return lerp(v0, v1, smooth((z - z0) / (z1 - z0)));
  }
  return pts[pts.length - 1][1];
}

/** Skin a list of rings (each an array of [x, y, z]) into a smooth surface. */
function skin(rings, capEnds = true) {
  const m = rings[0].length, pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j, b = a + 1, c = a + m, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  if (capEnds) for (const [i, flip] of [[0, false], [rings.length - 1, true]]) {
    const base = pos.length / 3, r = rings[i];
    for (const p of r) pos.push(...p);
    const mid = pos.length / 3;
    pos.push(0, r[0][1], r[0][2]);   // fan from the bottom edge, so the end panel is flat
    for (let j = 0; j < m - 1; j++) flip ? idx.push(mid, base + j + 1, base + j) : idx.push(mid, base + j, base + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const MODELS = {
  // z runs from the nose (negative) to the tail (positive).
  coupe: {
    len: 4.5, wheel: 0.35, axles: [-1.38, 1.36],
    deck: [[-2.25, 0.5], [-2.0, 0.66], [-0.9, 0.84], [0.2, 0.9], [1.3, 0.96], [2.0, 0.98], [2.25, 0.84]],
    half: [[-2.25, 0.72], [-1.9, 0.9], [-1.3, 0.98], [0, 0.93], [1.3, 1.02], [2.0, 0.96], [2.25, 0.86]],
    cabin: { from: -0.75, to: 1.75, roof: [[-0.75, 0.82], [0.15, 1.24], [0.55, 1.27], [1.75, 0.95]], half: 0.78, inset: 0.22 },
    wing: true, spoiler: 1.2,
  },
  sedan: {
    len: 4.6, wheel: 0.33, axles: [-1.42, 1.4],
    deck: [[-2.3, 0.62], [-2.05, 0.8], [-1.0, 0.95], [0.2, 0.98], [1.5, 1.02], [2.2, 1.0], [2.3, 0.85]],
    half: [[-2.3, 0.76], [-2.0, 0.88], [0, 0.92], [2.0, 0.9], [2.3, 0.8]],
    cabin: { from: -1.0, to: 1.75, roof: [[-1.0, 0.92], [-0.2, 1.4], [0.8, 1.42], [1.75, 1.0]], half: 0.8, inset: 0.18 },
  },
  van: {
    len: 4.9, wheel: 0.36, axles: [-1.55, 1.5],
    deck: [[-2.45, 0.7], [-2.2, 0.95], [-1.6, 1.08], [2.3, 1.12], [2.45, 1.0]],
    half: [[-2.45, 0.82], [-2.1, 0.94], [2.2, 0.95], [2.45, 0.9]],
    cabin: { from: -1.75, to: 2.4, roof: [[-1.75, 1.05], [-0.9, 1.82], [2.0, 1.86], [2.4, 1.1]], half: 0.88, inset: 0.1 },
  },
};

function bodyGeo(M) {
  const rings = [], N = 44, S = 20;
  for (let i = 0; i <= N; i++) {
    const z = lerp(-M.len / 2, M.len / 2, i / N);
    const w = curve(M.half, z), h = curve(M.deck, z);
    // Wheel arches: lift the sill over each axle.
    let sill = 0.24 + 0.1 * Math.pow(Math.abs(z) / (M.len / 2), 8);
    for (const a of M.axles) { const r = M.wheel + 0.1, d = Math.abs(z - a); if (d < r) sill = Math.max(sill, M.wheel + Math.sqrt(r * r - d * d)); }
    const ring = [];
    for (let j = 0; j <= S; j++) {
      const u = (j / S) * 2 - 1, s = Math.sign(u) || 1, k = Math.abs(u);
      let x, y;
      if (k > 0.55) { // side: sill up to the shoulder, bulging in the middle
        const q = (1 - k) / 0.45;
        y = lerp(sill, Math.max(sill + 0.02, h - 0.1), q);
        x = w * (0.955 + 0.045 * Math.sin(Math.min(1, (y - 0.15) / 0.75) * Math.PI));
      } else {        // top: shoulder in to the centre, slightly crowned
        const q = k / 0.55;
        x = w * 0.965 * Math.sin(q * Math.PI / 2) ** 0.85;
        y = h - 0.1 * q ** 6 + 0.035 * (1 - q * q);
      }
      ring.push([s * x, y, z]);
    }
    rings.push(ring);
  }
  return skin(rings);
}

function cabinGeo(M, grow = 0, from = M.cabin.from, to = M.cabin.to, top = 0) {
  const C = M.cabin, rings = [], N = 22, S = 16;
  for (let i = 0; i <= N; i++) {
    const z = lerp(from, to, i / N);
    const roof = curve(C.roof, z) + grow, base = top ? roof - top : curve(M.deck, z) - 0.12;
    const wb = Math.min(C.half + grow, curve(M.half, z) - 0.06), lean = C.inset * Math.max(0, (roof - 0.85) / 0.5);
    const ring = [];
    for (let j = 0; j <= S; j++) {
      const u = (j / S) * 2 - 1, k = Math.abs(u), s = Math.sign(u) || 1;
      const full = curve(M.deck, z) - 0.12;
      let x, y;
      if (k > 0.5) { const q = (1 - k) / 0.5; y = lerp(base, roof - 0.07, q); const t = (y - full) / Math.max(0.05, roof - 0.07 - full); x = wb - lean * t; }
      else { const q = k / 0.5; x = (wb - lean) * Math.sin(q * Math.PI / 2) ** 0.8; y = roof - 0.07 * q ** 4 + 0.02 * (1 - q * q); }
      ring.push([s * x, y, z]);
    }
    rings.push(ring);
  }
  return skin(rings);
}

function wheel(x, z, r, w) {
  const side = Math.sign(x), parts = [];
  const tyre = new THREE.CylinderGeometry(r, r, w, 20); tyre.rotateZ(Math.PI / 2); parts.push(tint(tyre, '#0b0b0e'));
  const rim = new THREE.CylinderGeometry(r * 0.68, r * 0.62, 0.03, 20); rim.rotateZ(-side * Math.PI / 2); rim.translate(side * (w / 2 + 0.005), 0, 0); parts.push(tint(rim, '#2b2d35'));
  for (let i = 0; i < 5; i++) {
    const s = new THREE.BoxGeometry(0.03, r * 1.22, 0.055); s.rotateX((i / 5) * Math.PI); s.translate(side * (w / 2 + 0.02), 0, 0);
    parts.push(tint(s, '#c9ced8'));
  }
  const g = merge(parts); g.translate(x, r, z);
  return g;
}

/** Three merged meshes per car: painted panels, trim (glass, wheels), and lights. */
function build(name, { police = false } = {}) {
  const M = MODELS[name], C = M.cabin, e = M.len / 2;
  const paint = [bodyGeo(M)];
  const roofFrom = lerp(C.from, C.to, name === 'van' ? 0.24 : 0.37), roofTo = lerp(C.from, C.to, name === 'van' ? 0.93 : 0.66);
  paint.push(cabinGeo(M, 0.012, roofFrom, roofTo, 0.09));
  if (M.spoiler) {
    const w = slab(1.7, 0.05, 0.34, 0.02); w.translate(0, M.spoiler, 2.02); paint.push(w);
    for (const x of [-0.55, 0.55]) { const p = slab(0.05, 0.28, 0.16, 0.02); p.translate(x, 0.94, 2.02); paint.push(p); }
  }
  for (const s of [-1, 1]) { const m = slab(0.22, 0.12, 0.13, 0.05); m.translate(s * (C.half + 0.17), 0.98, C.from + 0.55); paint.push(m); }

  const trim = [tint(cabinGeo(M), '#05070c')];
  const under = slab(1.56, 0.42, M.len - 0.3, 0.1); under.translate(0, 0.16, 0); trim.push(tint(under, '#08080b'));
  for (const z of M.axles) for (const s of [-1, 1]) trim.push(wheel(s * (curve(M.half, z) - 0.13), z, M.wheel, 0.24));
  const grille = slab(1.15, 0.16, 0.08, 0.03); grille.translate(0, 0.3, -e - 0.005); trim.push(tint(grille, '#050507'));
  const diff = slab(1.3, 0.2, 0.1, 0.04); diff.translate(0, 0.28, e - 0.02); trim.push(tint(diff, '#0a0a0d'));
  for (const s of [-0.48, 0.48]) { const p = new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12); p.rotateX(Math.PI / 2); p.translate(s, 0.33, e + 0.05); trim.push(tint(p, '#8b909c')); }
  const plate = slab(0.5, 0.13, 0.02, 0.01); plate.translate(0, 0.5, e + 0.012); trim.push(tint(plate, '#d8dce4'));

  const lights = [];
  const y1 = curve(M.deck, -e + 0.12) - 0.13, y2 = curve(M.deck, e) - 0.14;
  for (const s of [-1, 1]) { const h = slab(0.36, 0.07, 0.12, 0.03); h.rotateY(s * 0.38); h.translate(s * 0.6, y1, -e + 0.045); lights.push(tint(h, '#fff6e0')); }
  if (name === 'coupe') { const bar = slab(1.5, 0.05, 0.05, 0.02); bar.translate(0, y2, e + 0.005); lights.push(tint(bar, '#ff1b2e')); }
  for (const s of [-1, 1]) { const t = slab(name === 'van' ? 0.14 : 0.4, name === 'van' ? 0.34 : 0.09, 0.06, 0.02); t.translate(s * (name === 'van' ? 0.76 : 0.55), y2 - 0.02, e + 0.005); lights.push(tint(t, '#ff1b2e')); }
  if (police) {
    const base = slab(1.0, 0.05, 0.26, 0.02); base.translate(0, 1.42, 0.3); trim.push(tint(base, '#0c0d12'));
  }
  return { paint: merge(paint), trim: merge(trim), lights: merge(lights), length: M.len };
}

function truck() {
  const box = slab(2.3, 2.5, 6.3, 0.08); box.translate(0, 0.85, 1.35);
  const cab = slab(2.2, 1.9, 1.9, 0.28); cab.translate(0, 0.55, -2.95);
  const trim = [];
  const glass = slab(1.95, 0.72, 0.3, 0.1); glass.translate(0, 1.5, -3.8); trim.push(tint(glass, '#05070c'));
  const bed = slab(1.9, 0.4, 8.2, 0.05); bed.translate(0, 0.45, 0.2); trim.push(tint(bed, '#0a0a0d'));
  for (const z of [-2.9, 2.2, 3.3]) for (const s of [-1, 1]) trim.push(wheel(s * 0.98, z, 0.45, 0.3));
  for (let i = 0; i < 3; i++) { const st = slab(2.34, 0.05, 6.32, 0.01); st.translate(0, 1.1 + i * 0.95, 1.35); trim.push(tint(st, '#6e747f')); }
  const door = slab(0.05, 2.2, 0.03, 0.01); door.translate(0, 1.0, 4.52); trim.push(tint(door, '#30333b'));
  const lights = [];
  for (const s of [-1, 1]) {
    const t = slab(0.3, 0.14, 0.06, 0.02); t.translate(s * 0.9, 0.72, 4.5); lights.push(tint(t, '#ff1b2e'));
    const h = slab(0.36, 0.16, 0.08, 0.03); h.translate(s * 0.78, 0.85, -3.9); lights.push(tint(h, '#fff6e0'));
  }
  for (let i = -2; i <= 2; i++) { const m = slab(0.16, 0.05, 0.05, 0.02); m.translate(i * 0.45, 3.28, 4.5); lights.push(tint(m, '#ff8a1b')); }
  return { paint: merge([box, cab]), trim: merge(trim), lights: merge(lights), length: 8.8 };
}

/** All cars of one kind, drawn in three calls however many there are. */
export class Fleet {
  constructor(scene, kind, max, { flake = 0.35 } = {}) {
    const g = kind === 'truck' ? truck() : build(kind === 'police' ? 'sedan' : kind, { police: kind === 'police' });
    this.length = g.length;
    this.parts = [
      new Crowd(scene, g.paint, new THREE.MeshStandardMaterial({ metalness: flake, roughness: 0.24, envMapIntensity: 1.25 }), max, { shadow: true, colors: true }),
      new Crowd(scene, g.trim, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.18 }), max, { shadow: true }),
      new Crowd(scene, g.lights, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), max),
    ];
    for (const p of this.parts.slice(0, 2)) p.mesh.material.userData.shine = true;
  }
  put(matrix, color) { this.parts.forEach((p, i) => p.put(matrix, i === 0 ? color : null)); }
  flush() { this.parts.forEach((p) => p.flush()); }
}

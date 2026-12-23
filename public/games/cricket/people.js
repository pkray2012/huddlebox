// The cricketers: little jointed figures drawn many at a time. A pose says where the hips,
// hands and feet are; elbows and knees follow from that. A figure looks along its own +z,
// its left hand is at +x, and 1 unit is a metre.

import { THREE, Crowd, slab, tint, merge } from '../kit/gfx.js';
import { SUN } from './view.js';

const { Vector3, Quaternion, Matrix4, Euler } = THREE;
const UP = new Vector3(0, 1, 0);
const THIGH = 0.44, SHIN = 0.42, ARM = 0.3, FORE = 0.29;

// ---- Shapes ---------------------------------------------------------------------------------

/** A limb from the origin up to `len`, thicker at the start. */
function limb(r0, r1, len, seg = 10) {
  const p = [new THREE.Vector2(0, -r0)];
  for (let i = 1; i <= 2; i++) { const a = -Math.PI / 2 + (i / 2) * Math.PI / 2; p.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0)); }
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; p.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r1), len + Math.sin(a) * r1)); }
  return new THREE.LatheGeometry(p, seg);
}
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) => { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
const dome = (r, y, cut = 0.5, seg = 18) => { const g = new THREE.SphereGeometry(r, seg, 7, 0, Math.PI * 2, 0, Math.PI * cut); g.translate(0, y, 0); return g; };
const bar = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const W = '#ffffff';

function torso() {
  const pts = [[0, -0.03], [0.13, -0.02], [0.155, 0.06], [0.15, 0.16], [0.175, 0.3], [0.2, 0.4], [0.17, 0.475], [0.08, 0.515], [0, 0.52]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(12), 18);
  g.scale(1.02, 1, 0.74);
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const side = Math.abs(p.getX(i)) > 0.125 && p.getY(i) < 0.36 ? 0.45 : 1; c.fill(side, i * 3, i * 3 + 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return merge([g]);
}
/** White piping, and a big number on the back. */
function trim() {
  const collar = new THREE.TorusGeometry(0.078, 0.014, 6, 16); collar.rotateX(Math.PI / 2); collar.scale(1.05, 1, 0.8); collar.translate(0, 0.5, 0);
  // A 7, lying on the curve of the back.
  const stroke = (x0, y0, z0, x1, y1, z1) => { const a = new Vector3(x0, y0, z0), d = new Vector3(x1, y1, z1).sub(a), g = new THREE.CylinderGeometry(0.014, 0.014, d.length(), 6); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(x0, y0, z0); return g; };
  const n = [stroke(-0.055, 0.4, -0.143, 0.055, 0.4, -0.143), stroke(-0.05, 0.4, -0.143, 0.012, 0.21, -0.114)];
  const chest = bar(0.2, 0.03, 0.02, 0, 0.36, 0.13);
  return merge([collar, ...n, chest].map((g) => tint(g, W)));
}
const head = () => merge([
  tint(ball(0.142, 0, 0.13, 0, 0.94, 1.08, 1, 16), W), tint(ball(0.028, 0, 0.115, 0.142), '#f2dcd0'),
  tint(ball(0.03, 0.135, 0.12, 0, 0.5, 1, 1), W), tint(ball(0.03, -0.135, 0.12, 0, 0.5, 1, 1), W), tint(limb(0.055, 0.055, 0.1), W),
  ...[-1, 1].flatMap((s) => [tint(ball(0.02, s * 0.05, 0.15, 0.127, 1, 1.25, 0.5), '#120a10'), tint(bar(0.05, 0.014, 0.02, s * 0.05, 0.2, 0.124), '#2a1a18')]),
  tint(bar(0.06, 0.012, 0.012, 0, 0.066, 0.13), '#7a3a34'),
]);
const hair = () => { const h = dome(0.152, 0.14, 0.52); h.rotateX(-0.35); return tint(h, W); };
function cap() { const b = new THREE.CylinderGeometry(0.13, 0.13, 0.014, 20, 1, false, -Math.PI / 2, Math.PI); b.scale(0.95, 1, 1.25); b.translate(0, 0.185, 0.07); return merge([tint(dome(0.158, 0.175, 0.5), W), tint(b, '#b8b8b8'), tint(ball(0.016, 0, 0.335, 0), W)]); }
function hat() { const b = new THREE.CylinderGeometry(0.25, 0.27, 0.016, 28); b.translate(0, 0.19, 0); return merge([tint(dome(0.155, 0.18, 0.5), W), tint(b, W), tint(new THREE.CylinderGeometry(0.158, 0.158, 0.035, 24).translate(0, 0.21, 0), '#20264a')]); }
function helmet() {
  const parts = [tint(ball(0.172, 0, 0.165, -0.012, 0.96, 0.98, 1.04, 18), W)], b = new THREE.CylinderGeometry(0.15, 0.15, 0.016, 20, 1, false, -Math.PI / 2, Math.PI); b.scale(0.95, 1, 1.15); b.translate(0, 0.21, 0.075);
  parts.push(tint(b, '#9a9a9a'), tint(ball(0.18, 0, 0.167, -0.012, 0.22, 0.99, 1.03, 14), '#c4c4c4'));
  return merge(parts);
}
function grille() {
  const list = [];
  for (let i = 0; i < 4; i++) { const t = new THREE.TorusGeometry(0.158, 0.0075, 4, 12, Math.PI * 0.86); t.rotateX(Math.PI / 2); t.rotateY(-Math.PI * 0.07); t.scale(1, 1, 1.12); t.rotateY(Math.PI); t.scale(1, 1, -1); t.rotateY(Math.PI); t.translate(0, 0.165 - i * 0.042, 0.015); list.push(tint(t, '#c9d0de')); }
  for (const x of [-0.05, 0.05]) list.push(tint(bar(0.012, 0.14, 0.012, x, 0.172, 0.182), '#c9d0de'));
  return merge(list);
}
function pad() {
  const list = [];
  for (let i = -2; i <= 2; i++) { const a = i * 0.42, g = limb(0.03, 0.03, 0.4, 6); g.translate(Math.sin(a) * 0.082, 0.0, Math.cos(a) * 0.082); list.push(tint(g, i % 2 ? '#e3e6ee' : W)); }
  for (const y of [0.33, 0.39, 0.45]) list.push(tint(ball(0.05, 0, y, 0.075, 2, 0.75, 0.8, 9), W));
  for (const y of [0.1, 0.24]) { const s = new THREE.TorusGeometry(0.088, 0.012, 5, 12); s.rotateX(Math.PI / 2); s.translate(0, y, 0); list.push(tint(s, '#39406a')); }
  return merge(list);
}
const shoe = () => { const a = slab(0.105, 0.075, 0.27, 0.035, 2); a.translate(0, -0.055, 0.055); const s = slab(0.112, 0.026, 0.285, 0.012, 1); s.translate(0, -0.075, 0.055); return merge([tint(a, W), tint(s, '#ff7a3d')]); };
/** The bat hangs from the hands along +y, its face toward +z. */
function bat() {
  const b = slab(0.115, 0.56, 0.036, 0.016, 3); b.translate(0, 0.17, 0.004);
  const spine = slab(0.05, 0.42, 0.05, 0.02, 3); spine.translate(0, 0.28, -0.014);
  const grip = new THREE.CylinderGeometry(0.02, 0.019, 0.34, 12); grip.translate(0, 0.02, 0);
  const bands = [-0.1, -0.04, 0.02, 0.08].map((y) => { const t = new THREE.TorusGeometry(0.0205, 0.0035, 6, 14); t.rotateX(Math.PI / 2); t.translate(0, y, 0); return tint(t, '#ffd23f'); });
  const label = [bar(0.09, 0.15, 0.004, 0, 0.4, 0.0235), bar(0.06, 0.1, 0.004, 0, 0.42, -0.0405)];
  return merge([tint(b, '#f0cf96'), tint(spine, '#e2ba7c'), tint(grip, '#1b2a6b'), ...bands, tint(label[0], '#ff4a2a'), tint(label[1], '#ff4a2a'), tint(bar(0.118, 0.05, 0.039, 0, 0.225, 0.004), '#ffffff')]);
}

// ---- Drawing --------------------------------------------------------------------------------------

const PARTS = {
  torso: [torso, 0.75], trim: [trim, 0.7], hips: [() => tint(ball(0.15, 0, 0, 0, 1.02, 0.85, 0.82), W), 0.75],
  upper: [() => tint(limb(0.068, 0.056, ARM), W), 0.75], fore: [() => tint(limb(0.046, 0.036, FORE), W), 0.6], hand: [() => tint(ball(0.05, 0, 0.03, 0, 1, 1.2, 0.9), W), 0.6],
  glove: [() => merge([tint(ball(0.068, 0, 0.03, 0, 1, 1.15, 1), W), tint(new THREE.CylinderGeometry(0.058, 0.05, 0.07, 12).translate(0, -0.05, 0), '#39406a')]), 0.7],
  thigh: [() => tint(limb(0.092, 0.07, THIGH), W), 0.8], shin: [() => tint(limb(0.068, 0.046, SHIN), W), 0.8], shoe: [shoe, 0.45], pad: [pad, 0.55],
  head: [head, 0.55], hair: [hair, 0.8], cap: [cap, 0.7], hat: [hat, 0.8], helmet: [helmet, 0.22], grille: [grille, 0.35], bat: [bat, 0.4],
};
// Shadows are cast by rough stand-ins: only the outline shows.
const CASTS = {
  torso: () => { const g = new THREE.SphereGeometry(0.2, 10, 6); g.scale(1, 1.35, 0.74); g.translate(0, 0.25, 0); return g; }, hips: () => ball(0.15, 0, 0, 0, 1.02, 0.85, 0.82, 8),
  upper: () => limb(0.068, 0.056, ARM, 5), fore: () => limb(0.046, 0.036, FORE, 5), thigh: () => limb(0.092, 0.07, THIGH, 5), shin: () => limb(0.068, 0.046, SHIN, 5), pad: () => limb(0.1, 0.1, 0.42, 6),
  shoe: () => bar(0.11, 0.08, 0.27, 0, -0.045, 0.055), head: () => ball(0.16, 0, 0.15, 0, 1, 1.05, 1, 10), hat: () => new THREE.CylinderGeometry(0.26, 0.26, 0.02, 12).translate(0, 0.19, 0), bat: () => bar(0.115, 0.85, 0.04, 0, 0.3, 0),
};

/** Flattens anything onto the grass, away from the light. */
export const FLATTEN = new Matrix4().set(1, -SUN[0] / SUN[1], 0, 0, 0, 0, 0, 0.02, 0, -SUN[2] / SUN[1], 1, 0, 0, 0, 0, 1);
/** Shadows that don't get darker where they overlap: the darkest one wins. */
export const shadowMaterial = () => new THREE.MeshBasicMaterial({
  color: 0x000000, opacity: 0.46, transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});

const v = Array.from({ length: 14 }, () => new Vector3()), q = Array.from({ length: 5 }, () => new Quaternion()), e = new Euler(), one = new Vector3(1, 1, 1);
const m = new Matrix4(), base = new Matrix4(), flat = new Matrix4(), bx = new Vector3(), by = new Vector3(), bz = new Vector3();

export class People {
  constructor(scene, max = 16) {
    this.crowds = {}; this.casts = {};
    const shade = shadowMaterial();
    for (const [name, [make, roughness]] of Object.entries(PARTS)) {
      const geo = make(), n = max * (['upper', 'fore', 'hand', 'glove', 'thigh', 'shin', 'shoe', 'pad'].includes(name) ? 2 : 1);
      this.crowds[name] = new Crowd(scene, geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness, envMapIntensity: 0.9 }), n, { colors: true });
      if (CASTS[name]) { this.casts[name] = new Crowd(scene, CASTS[name](), shade, n); this.casts[name].mesh.renderOrder = -5; }
    }
  }

  #put(name, color, matrix) {
    m.multiplyMatrices(base, matrix);
    this.crowds[name].put(m, color);
    const c = this.casts[name];
    if (c) c.put(flat.multiplyMatrices(FLATTEN, m));
  }
  /** A limb part from a toward b, turned so its front looks along `front`. */
  #along(name, color, a, b, front) {
    by.subVectors(b, a).normalize();
    bx.crossVectors(by, front); if (bx.lengthSq() < 1e-5) bx.set(1, 0, 0);
    bx.normalize(); bz.crossVectors(bx, by);
    this.#put(name, color, limbM.makeBasis(bx, by, bz).setPosition(a));
  }

  /**
   * who: { x, z, yaw, scale, shirt, pants, skin, hair, wear: 'cap' | 'hat' | 'helmet', hatColor, pads, gloves, bat }
   * pose: { hip, lean, twist, side, turn, look, nod, lh, rh, lf, rf, batDir }
   */
  draw(who, pose) {
    const s = who.scale || 1;
    base.compose(v[0].set(who.x, who.y || 0, who.z), q[0].setFromAxisAngle(UP, who.yaw || 0), one.setScalar(s));
    const hip = v[1].set(...pose.hip);
    const qt = q[1].setFromEuler(e.set(pose.lean || 0, pose.twist || 0, pose.side || 0, 'YXZ')), qh = q[2].setFromEuler(e.set((pose.lean || 0) * 0.3, pose.turn || 0, 0, 'YXZ'));
    const fwd = v[2].set(0, 0, 1).applyQuaternion(qt), hipFwd = v[3].set(0, 0, 1).applyQuaternion(qh);
    one.setScalar(1);
    this.#put('torso', who.shirt, limbM.compose(hip, qt, one)); this.#put('trim', who.trim || W, limbM);
    this.#put('hips', who.pants, limbM.compose(hip, qh, one));
    for (const side of [1, -1]) {
      const L = side > 0, shoulder = v[4].set(side * 0.2, 0.42, 0).applyQuaternion(qt).add(hip), hand = v[5].set(...(L ? pose.lh : pose.rh));
      const elbow = bend(shoulder, hand, ARM, FORE, v[6].set(side * 0.55, -0.5, -0.8).applyQuaternion(qt), v[7]);
      this.#along('upper', who.shirt, shoulder, elbow, fwd); this.#along('fore', who.sleeves || who.skin, elbow, hand, fwd);
      this.#along(who.gloves ? 'glove' : 'hand', who.gloves || who.skin, hand, v[8].copy(hand).multiplyScalar(2).sub(elbow), fwd);
      const joint = v[9].set(side * 0.095, -0.03, 0).applyQuaternion(qh).add(hip), foot = v[10].set(...(L ? pose.lf : pose.rf));
      const out = L ? pose.lt ?? 0.15 : pose.rt ?? -0.15, toe = v[11].set(Math.sin(out), 0, Math.cos(out));
      const knee = bend(joint, foot, THIGH, SHIN, v[12].copy(hipFwd).multiplyScalar(0.7).add(toe), v[13]);
      this.#along('thigh', who.pants, joint, knee, toe); this.#along('shin', who.pants, knee, foot, toe);
      if (who.pads) this.#along('pad', W, v[8].copy(foot).lerp(knee, 0.04), knee, toe);
      this.#put('shoe', W, limbM.compose(foot, q[3].setFromEuler(e.set(L ? pose.lp || 0 : pose.rp || 0, out, 0, 'YXZ')), one));
    }
    const neck = v[4].set(0, 0.5, 0).applyQuaternion(qt).add(hip);
    q[3].setFromEuler(e.set(pose.nod || 0, pose.look || 0, 0, 'YXZ'));
    limbM.compose(neck, q[3], one.setScalar(1.12));
    this.#put('head', who.skin, limbM);
    if (who.wear === 'helmet') { this.#put('helmet', who.hatColor, limbM); this.#put('grille', W, limbM); }
    else { this.#put('hair', who.hair || '#1a1210', limbM); this.#put(who.wear === 'hat' ? 'hat' : 'cap', who.hatColor, limbM); }
    if (who.bat && pose.batDir) {
      const a = v[5].set(...pose.lh).lerp(v[6].set(...pose.rh), 0.5), d = v[7].set(...pose.batDir).normalize();
      this.#along('bat', W, a, v[8].copy(a).add(d), v[9].set(...(pose.batFace || [1, 0, 0])));
    }
  }
  flush() { for (const c of Object.values(this.crowds)) c.flush(); for (const c of Object.values(this.casts)) c.flush(); }
}
const limbM = new Matrix4(), t1 = new Vector3(), t2 = new Vector3();

/** Two bones from a to b with the joint pushed toward `pole`. Pulls b in when it is out of reach. */
function bend(a, b, l1, l2, pole, out) {
  t1.subVectors(b, a);
  let d = t1.length();
  const most = l1 + l2 - 0.004;
  if (d > most) { b.copy(a).addScaledVector(t1, most / d); d = most; }
  t1.normalize();
  const k = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1)));
  t2.copy(pole).addScaledVector(t1, -pole.dot(t1)).normalize();
  return out.copy(a).addScaledVector(t1, l1 * k).addScaledVector(t2, l1 * Math.sqrt(1 - k * k));
}

// ---- Poses --------------------------------------------------------------------------------------------

const mix = (a, b, k) => a + (b - a) * k;
const FULL = { lean: 0, twist: 0, side: 0, turn: 0, look: 0, nod: 0, lt: 0.15, rt: -0.15, lp: 0, rp: 0 };
/** Blend two poses. */
export function blend(a, b, k) {
  const o = {};
  for (const key of ['hip', 'lh', 'rh', 'lf', 'rf']) o[key] = a[key].map((x, i) => mix(x, b[key][i], k));
  for (const key in FULL) o[key] = mix(a[key] ?? FULL[key], b[key] ?? FULL[key], k);
  if (a.batDir || b.batDir) { const p = a.batDir || b.batDir, r = b.batDir || a.batDir; o.batDir = p.map((x, i) => mix(x, r[i], k)); }
  o.batFace = (k < 0.5 ? a : b).batFace;
  return o;
}
/** Walk through [time, pose] pairs, easing between them. */
export function keys(list, t) {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (t < list[i][0]) { const k = (t - list[i - 1][0]) / (list[i][0] - list[i - 1][0]); return blend(list[i - 1][1], list[i][1], k * k * (3 - 2 * k)); }
  return list[list.length - 1][1];
}

const FEET = { lf: [0.13, 0.08, 0], rf: [-0.13, 0.08, 0] };
export const POSE = {
  stand: (t = 0) => ({ hip: [0, 0.9 + Math.sin(t * 2) * 0.004, 0], lh: [0.27, 0.82, 0.08], rh: [-0.27, 0.82, 0.08], ...FEET }),
  hips: (t = 0) => ({ hip: [0, 0.9, 0], lh: [0.19, 0.98, 0.04], rh: [-0.19, 0.98, 0.04], ...FEET, look: Math.sin(t * 0.7) * 0.4 }),
  /** A fielder walking in, hands low. */
  ready: (t = 0) => ({ hip: [0, 0.7 + Math.sin(t * 2.4) * 0.012, -0.12], lean: 0.75, nod: 0.05, lh: [0.17, 0.56, 0.34], rh: [-0.17, 0.56, 0.34], lf: [0.24, 0.08, 0], rf: [-0.24, 0.08, 0], lt: 0.4, rt: -0.4 }),
  run: (p, lean = 0.24) => {
    const s = Math.sin(p), c = Math.cos(p), leg = (a, b) => [0.08 + Math.max(0, b) * 0.42, a * 0.42];
    const [ly, lz] = leg(s, c), [ry, rz] = leg(-s, -c);
    return { hip: [0, 0.86 + Math.abs(c) * 0.05, 0], lean, twist: s * 0.22, lf: [0.09, ly, lz - 0.05], rf: [-0.09, ry, rz - 0.05], lp: Math.max(0, c) * 0.7, rp: Math.max(0, -c) * 0.7, lh: [0.2, 1.08 - s * 0.14, 0.2 - s * 0.32], rh: [-0.2, 1.08 + s * 0.14, 0.2 + s * 0.32], lt: 0, rt: 0 };
  },
  cheer: (t) => { const j = Math.abs(Math.sin(t * 6)) * 0.22; return { hip: [0, 0.88 + j, 0], lean: -0.1, nod: -0.2, lh: [0.3, 1.86 + j, 0.05], rh: [-0.3, 1.86 + j, 0.05], lf: [0.17, 0.08 + j, 0], rf: [-0.17, 0.08 + j, j > 0.1 ? -0.12 : 0] }; },
  sad: () => ({ hip: [0, 0.88, 0], lean: 0.22, nod: 0.6, lh: [0.24, 0.78, 0.14], rh: [-0.24, 0.78, 0.14], ...FEET }),
  /** Hands up for a catch at height y. */
  catch: (y) => ({ hip: [0, y < 0.6 ? 0.5 : 0.85, -0.05], lean: y < 0.6 ? 0.7 : 0.05, nod: y > 1.3 ? -0.5 : 0.1, lh: [0.07, Math.max(0.12, Math.min(1.95, y)), 0.32], rh: [-0.07, Math.max(0.12, Math.min(1.95, y)), 0.32], lf: [0.2, 0.08, 0.1], rf: [-0.2, 0.08, -0.1] }),
  dive: () => ({ hip: [0, 0.24, 0], lean: 1.35, nod: -0.6, lh: [0.12, 0.2, 0.98], rh: [-0.12, 0.26, 0.98], lf: [0.12, 0.16, -0.75], rf: [-0.12, 0.24, -0.72], lp: 1.3, rp: 1.3 }),
  /** Umpire's signals. */
  six: () => ({ hip: [0, 0.9, 0], lh: [0.24, 1.95, 0], rh: [-0.24, 1.95, 0], ...FEET }),
  four: (t) => ({ hip: [0, 0.9, 0], lh: [0.27, 0.82, 0.08], rh: [-0.1 + Math.sin(t * 7) * 0.3, 1.15, 0.42], ...FEET }),
  out: () => ({ hip: [0, 0.9, 0], lh: [0.27, 0.82, 0.08], rh: [-0.2, 1.93, 0.14], ...FEET }),
  wide: () => ({ hip: [0, 0.9, 0], lh: [0.78, 1.32, 0], rh: [-0.78, 1.32, 0], ...FEET }),
};
const throwKeys = [
  [0, { hip: [0, 0.6, 0], lean: 0.9, lh: [0.1, 0.2, 0.4], rh: [-0.08, 0.15, 0.4], lf: [0.16, 0.08, 0.2], rf: [-0.16, 0.08, -0.15] }],
  [0.24, { hip: [0, 0.88, -0.05], lean: -0.1, twist: -0.9, lh: [0.25, 1.35, 0.45], rh: [-0.35, 1.55, -0.35], lf: [0.12, 0.2, 0.35], rf: [-0.14, 0.08, -0.25] }],
  [0.38, { hip: [0, 0.86, 0.1], lean: 0.25, twist: 0.4, lh: [0.25, 1.0, 0], rh: [-0.1, 1.7, 0.5], lf: [0.12, 0.08, 0.4], rf: [-0.12, 0.12, -0.35] }],
  [0.6, { hip: [0, 0.85, 0.12], lean: 0.45, twist: 0.8, lh: [0.25, 0.95, -0.1], rh: [0.15, 0.85, 0.4], lf: [0.12, 0.08, 0.4], rf: [-0.12, 0.2, -0.2] }],
  [1.0, POSE.stand()],
];
export const throwing = (t) => keys(throwKeys, t);

/** The bowler's last stride. The ball leaves the right hand at t = 0. */
const bowlKeys = [
  [-0.36, POSE.run(0.6)],
  [-0.24, { hip: [0, 1.0, 0], lean: -0.12, twist: -0.8, lh: [0.12, 1.85, 0.25], rh: [-0.16, 1.15, 0.2], lf: [0.1, 0.5, 0.25], rf: [-0.1, 0.32, -0.15], lp: 0.3, rp: 0.5 }],
  [-0.1, { hip: [0, 0.88, 0], lean: -0.22, twist: -1.0, lh: [0.2, 1.6, 0.5], rh: [-0.35, 0.85, -0.5], lf: [0.1, 0.3, 0.55], rf: [-0.1, 0.08, -0.3], lp: -0.4 }],
  [0, { hip: [0, 0.9, 0.12], lean: 0.12, twist: 0.1, side: 0.18, lh: [0.25, 1.05, 0.2], rh: [-0.1, 2.0, 0.2], lf: [0.05, 0.08, 0.5], rf: [-0.1, 0.2, -0.35], rp: 0.7 }],
  [0.14, { hip: [0, 0.84, 0.2], lean: 0.75, twist: 0.7, lh: [0.3, 1.0, -0.35], rh: [0.15, 0.75, 0.6], lf: [0.05, 0.08, 0.3], rf: [-0.1, 0.5, -0.2], rp: 1.1 }],
  [0.42, { hip: [0, 0.82, 0.1], lean: 0.5, twist: 0.2, lh: [0.24, 0.9, 0.2], rh: [-0.05, 0.75, 0.35], lf: [0.12, 0.12, -0.2], rf: [-0.1, 0.08, 0.4] }],
  [0.8, { ...POSE.ready(), hip: [0, 0.78, -0.05], lean: 0.45 }],
];
export const bowling = (t) => keys(bowlKeys, t);
export const BOWL_STRIDE = 0.36;

// The batter stands side-on: +x points at the bowler, +z at the off side.
const TWO = (x, y, z) => ({ lh: [x + 0.02, y + 0.05, z], rh: [x - 0.02, y - 0.06, z] });
const stance = (t = 0) => ({ hip: [0, 0.8 + Math.sin(t * 2.2) * 0.008, -0.08], lean: 0.42, look: 1.35, nod: 0.1, ...TWO(-0.1, 0.72, 0.34), lf: [0.22, 0.08, 0], rf: [-0.22, 0.08, 0], lt: 0.35, rt: 0, batDir: [-0.12, -0.9, 0.18 + Math.max(0, Math.sin(t * 5)) * 0.05] });
const lift = { hip: [-0.05, 0.84, -0.06], lean: 0.25, twist: -0.35, look: 1.35, ...TWO(-0.24, 1.14, 0.2), lf: [0.26, 0.14, 0], rf: [-0.22, 0.08, 0], lt: 0.5, rt: 0, batDir: [-0.55, 0.8, 0.02] };
const SHOTS = {
  drive: [{ hip: [0.2, 0.76, -0.02], lean: 0.42, twist: 0.35, look: 1.2, nod: 0.35, ...TWO(0.36, 0.86, 0.36), lf: [0.6, 0.08, 0.08], rf: [-0.25, 0.1, 0], lt: 0.9, rp: 0.5, batDir: [0.02, -0.95, 0.12] },
    { hip: [0.22, 0.84, 0], lean: 0.05, twist: 0.8, look: 1.2, ...TWO(0.42, 1.5, 0.12), lf: [0.6, 0.08, 0.08], rf: [-0.2, 0.16, 0], lt: 0.9, rp: 0.8, batDir: [-0.35, 0.75, -0.35] }],
  loft: [{ hip: [0.12, 0.78, -0.04], lean: 0.2, twist: 0.45, look: 1.25, nod: 0, ...TWO(0.36, 0.95, 0.34), lf: [0.5, 0.08, -0.05], rf: [-0.25, 0.08, 0], lt: 1.0, rp: 0.4, batDir: [0.2, -0.9, 0.15] },
    { hip: [0.12, 0.88, -0.02], lean: -0.15, twist: 1.2, look: 1.4, nod: -0.4, ...TWO(0.22, 1.72, -0.2), lf: [0.5, 0.08, -0.05], rf: [-0.18, 0.18, 0], lt: 1.0, rp: 0.9, batDir: [-0.6, 0.25, -0.7] }],
  pull: [{ hip: [-0.08, 0.84, -0.02], lean: 0.12, twist: 0.7, look: 1.1, ...TWO(0.24, 1.08, 0.36), lf: [0.3, 0.12, -0.18], rf: [-0.25, 0.08, 0.05], lt: 1.2, batDir: [0.55, -0.08, 0.8] },
    { hip: [-0.06, 0.88, -0.04], lean: 0, twist: 1.7, look: 1.5, ...TWO(0.1, 1.45, -0.32), lf: [0.3, 0.1, -0.2], rf: [-0.2, 0.12, 0.05], lt: 1.7, rp: 0.5, batDir: [-0.5, 0.45, -0.7] }],
  cut: [{ hip: [-0.12, 0.78, 0.05], lean: 0.4, twist: -0.1, look: 0.7, nod: 0.2, ...TWO(-0.02, 0.98, 0.5), lf: [0.15, 0.08, 0], rf: [-0.35, 0.08, 0.25], batDir: [0.15, -0.12, 0.98] },
    { hip: [-0.1, 0.82, 0.05], lean: 0.2, twist: 0.4, look: 0.5, ...TWO(0.25, 1.32, 0.35), lf: [0.15, 0.08, 0], rf: [-0.35, 0.08, 0.25], batDir: [0.6, 0.6, 0.45], batFace: [0, 0, 1] }],
  block: [{ hip: [0.14, 0.76, 0], lean: 0.45, twist: 0.2, look: 1.2, nod: 0.45, ...TWO(0.36, 0.88, 0.32), lf: [0.5, 0.08, 0.06], rf: [-0.22, 0.1, 0], lt: 0.8, rp: 0.4, batDir: [-0.16, -0.95, 0.04] }],
};
SHOTS.block.push(SHOTS.block[0]);
export const shotPose = (angle, loft, block) => (block ? 'block' : angle > 62 ? 'cut' : angle < -52 ? 'pull' : loft ? 'loft' : 'drive');
/** Seconds from the start of the swing until the bat meets the ball. */
export const SWING = 0.17;
/** t: seconds since the bat met the ball (negative before), or null while waiting. `up` 0..1: bat lifted as the ball comes. */
export function batting(t, kind, up, clock) {
  if (t === null) return blend(stance(clock), lift, up);
  const [hit, end] = SHOTS[kind];
  return keys([[-SWING, lift], [0, hit], [0.24, end], [0.75, end], [1.2, stance(0)]], t);
}

// Teen Patti in 3D: an emerald felt table with a padded rail in a dim card room,
// real cards that slide, flip and lean toward the players, and stacks of clay chips.

import { THREE, Stage3D, Fx, Crowd, paint, paintWood, tint, merge, slab, contactShadow, rng } from '../kit/gfx.js';
import { cardImage, backImage, drawSuit, CHIP_COLORS, GOLD } from './cards.js';

export const RX = 6.5, RZ = 4.1;              // felt radii, 1 unit = about 100 px on screen
const CARD_W = 1.16, CARD_H = 1.62;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => 1 - (1 - k) ** 3;

/** Where things sit for a player at angle `a` around the table (0 = right, 90 degrees = nearest). */
export const spot = {
  seat: (a) => ({ x: Math.cos(a) * (RX + 0.5), z: Math.sin(a) * (RZ + 0.5) }),
  cards: (a, j) => ({ x: Math.cos(a) * (RX - 2.15) + (j - 1) * 0.6, z: Math.sin(a) * (RZ - 1.42) + Math.abs(j - 1) * 0.07, r: -(j - 1) * 0.13 }),
  bank: (a) => ({ x: Math.cos(a) * (RX - 0.75) + (Math.abs(Math.cos(a)) < 0.4 ? 1.75 : 0), z: Math.sin(a) * (RZ - 0.72) + (Math.abs(Math.cos(a)) < 0.4 ? 0 : (Math.sin(a) < 0 ? -0.55 : 0.55)) }),
};

class Oval extends THREE.Curve {
  constructor(rx, rz, y) { super(); Object.assign(this, { rx, rz, y }); }
  getPoint(t, v = new THREE.Vector3()) { const a = t * Math.PI * 2; return v.set(Math.cos(a) * this.rx, this.y, Math.sin(a) * this.rz); }
}
const ring = (rx, rz, y, r, flat = 1) => { const g = new THREE.TubeGeometry(new Oval(rx, rz, 0), 140, r, 14, true); g.scale(1, flat, 1); g.translate(0, y, 0); g.computeVertexNormals(); return g; };

const PILE = Array.from({ length: 42 }, (_, i) => { const s = i % 7, a = ((s - 1) / 6) * 6.283 + 0.4, r = rng(i + 3); return { x: (s ? Math.cos(a) * 0.72 : 0) + (r() - 0.5) * 0.05, z: (s ? Math.sin(a) * 0.62 : 0) + (r() - 0.5) * 0.05, h: Math.floor(i / 7), c: CHIP_COLORS[(s + (i % 5 === 0 ? 1 : 0)) % 6], r: r() * 3 }; });

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: 26, far: 120, exposure: 1.08 });
    const scene = s.scene;
    s.environment({
      top: '#5a3040', side: '#6a2a30', floor: '#1a0a10', intensity: 0.75,
      lamps: [['#ffe8c0', 9, -0.5, 0.85, 0.2, 0.5], ['#ffd090', 8, 0.6, 0.8, 0.1, 0.45], ['#ff9a80', 3, 0, 0.3, -1, 0.9]],
    });
    s.keyLight('#ffe4b8', 3, [-4, 15, 5], 10);
    scene.add(new THREE.HemisphereLight('#ffe6d0', '#4a1a24', 0.7));
    scene.background = new THREE.Color('#14060c');
    this.#room(); this.#table();

    // Cards: one instanced back, and a face for each card that is turned over.
    const plane = () => new THREE.PlaneGeometry(CARD_W * 1.13, CARD_H * 1.095).rotateX(-Math.PI / 2);
    const tex = (img) => { const t = new THREE.CanvasTexture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    this.tex = tex; this.faces = new Map();
    const backMat = new THREE.MeshStandardMaterial({ map: tex(backImage(184, 256)), roughness: 0.42, alphaTest: 0.5 });
    this.backs = new Crowd(scene, plane(), backMat, 40, { shadow: true });
    this.faceGeo = plane();
    this.pool = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(this.faceGeo, new THREE.MeshStandardMaterial({ roughness: 0.42, alphaTest: 0.5, transparent: false })); m.matrixAutoUpdate = false; m.visible = false; m.castShadow = true; scene.add(m); return m; });

    // Clay chips.
    const edge = [], body = new THREE.CylinderGeometry(0.3, 0.3, 0.085, 28);
    for (let i = 0; i < 6; i++) { const b = new THREE.CylinderGeometry(0.304, 0.304, 0.087, 5, 1, false, (i / 6) * 6.283, 0.36); edge.push(b); }
    const inlay = new THREE.CylinderGeometry(0.17, 0.17, 0.089, 24); edge.push(inlay);
    const chipMat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.45, ...o });
    this.chips = new Crowd(scene, merge([body]), chipMat({}), 420, { shadow: true, colors: true });
    this.trims = new Crowd(scene, merge(edge), chipMat({ color: '#fff6e4' }), 420);
    this.button = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.09, 32), [new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.3 }), new THREE.MeshStandardMaterial({ roughness: 0.3, map: paint(128, 128, (g) => { g.fillStyle = '#fff3d6'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#c8902a'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke(); g.fillStyle = '#5a1020'; g.font = '800 76px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.translate(64, 64); g.rotate(Math.PI); g.fillText('D', 0, 7); }) }), new THREE.MeshStandardMaterial({ color: '#fff3d6' })]);
    this.button.rotation.y = -Math.PI / 2; this.button.castShadow = true; this.button.visible = false; scene.add(this.button);

    const blob = contactShadow(1, 1, 0.5); blob.geometry.rotateX(-Math.PI / 2);
    this.blobs = new Crowd(scene, blob.geometry, blob.material, 60);
    this.fx = new Fx(scene, 500); this.fx.mat.depthTest = false;   // glows lie on the felt, so don't cut them off at it
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(1, 1, 1);
    const cam = s.camera; cam.position.set(0, 18.4, 15.2); cam.lookAt(0, 0, 0.35); cam.updateMatrixWorld();
    s.renderer.compile(scene, cam);
  }

  #room() {
    const scene = this.stage.scene, r = rng(6);
    const carpet = paint(1024, 1024, (g, w) => {
      g.fillStyle = '#3c0c1c'; g.fillRect(0, 0, w, w);
      // Damask: mirrored curls and suits in a half-drop repeat.
      const motif = (x, y, k) => {
        g.save(); g.translate(x, y); g.strokeStyle = 'rgba(232,170,80,.34)'; g.fillStyle = 'rgba(200,60,80,.35)'; g.lineWidth = 4;
        for (const m of [1, -1]) for (const n of [1, -1]) { g.save(); g.scale(m, n); g.beginPath(); g.moveTo(0, -96); g.bezierCurveTo(60, -80, 74, -34, 34, -20); g.bezierCurveTo(8, -14, 10, -46, 32, -42); g.moveTo(0, -60); g.bezierCurveTo(26, -56, 26, -34, 0, -26); g.stroke(); g.beginPath(); g.ellipse(64, -76, 9, 22, 0.8, 0, 7); g.fill(); g.restore(); }
        drawSuit(g, k, 0, 0, 34, 'rgba(240,184,90,.5)'); g.restore();
      };
      for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) motif(i * 256 + (j % 2 ? 128 : 0), j * 256, (i % 4 + j) % 4);
      for (let i = 0; i < 26000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,200,200,.035)' : 'rgba(0,0,0,.08)'; g.fillRect(r() * w, r() * w, 2, 4); }
    }, { repeat: [5, 4] });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: carpet, roughness: 0.95 }));
    floor.position.y = -3; floor.receiveShadow = true; scene.add(floor);
    // The room falls into darkness away from the lamp.
    const fade = paint(512, 512, (g) => { const d = g.createRadialGradient(256, 256, 90, 256, 256, 256); d.addColorStop(0, 'rgba(12,2,8,0)'); d.addColorStop(0.75, 'rgba(12,2,8,.72)'); d.addColorStop(1, 'rgba(12,2,8,.92)'); g.fillStyle = d; g.fillRect(0, 0, 512, 512); });
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(44, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fade, transparent: true, depthWrite: false })); dark.position.y = -2.95; scene.add(dark);
    const under = contactShadow(21, 15, 0.85); under.position.y = -2.9; scene.add(under);
    // Velvet chairs tucked in around the table.
    const chair = [];
    const seat = slab(1.9, 0.5, 1.7, 0.22); seat.translate(0, -1.5, 0); chair.push(tint(seat, '#7c1430'));
    const back = slab(2, 2, 0.42, 0.2); back.translate(0, -1.3, 0.95); chair.push(tint(back, '#6c1029'));
    for (const x of [-0.98, 0.98]) { const arm = slab(0.26, 0.7, 1.7, 0.12); arm.translate(x, -1.5, 0.1); chair.push(tint(arm, '#a06a1c')); }
    this.chairs = new Crowd(scene, merge(chair), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 8, { shadow: false });
  }

  #table() {
    const scene = this.stage.scene;
    const felt = paint(2048, 1296, (g, w, h) => {
      const cx = w / 2, cy = h / 2, sx = cx / RX, sy = cy / RZ;
      const base = g.createRadialGradient(cx, cy, 60, cx, cy, cx); base.addColorStop(0, '#1fa06a'); base.addColorStop(0.55, '#12784e'); base.addColorStop(1, '#0a4a32');
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      const r = rng(4); for (let i = 0; i < 60000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; g.fillRect(r() * w, r() * h, 2.2, 2.2); }
      const oval = (k, lw, c, dash = []) => { g.beginPath(); g.ellipse(cx, cy, cx - k * sx, cy - k * sy, 0, 0, 7); g.lineWidth = lw; g.strokeStyle = c; g.setLineDash(dash); g.stroke(); g.setLineDash([]); };
      oval(0.32, 9, 'rgba(255,206,110,.75)'); oval(0.42, 3, 'rgba(255,206,110,.5)');
      oval(2.62, 4, 'rgba(255,214,130,.45)', [4, 16]);
      // Crest in the middle.
      g.save(); g.translate(cx, cy - 26); g.globalAlpha = 0.5;
      g.font = '800 118px "Baloo 2", sans-serif'; g.textAlign = 'center'; g.fillStyle = '#0a4a32'; g.fillText('TEEN  PATTI', 0, -168 + 34);
      [0, 1, 2, 3].forEach((s, i) => drawSuit(g, s, (i - 1.5) * 92, 268, 54, '#0a4a32')); g.restore();
    });
    const shape = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2).scale(RX, 1, RZ), new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 }));
    shape.receiveShadow = true; scene.add(shape);
    const wood = paint(1024, 128, (g, w, h) => paintWood(g, w, h, { colors: ['#2c1008', '#6a2e16', '#8c4a24'], seed: 5, rings: 3 }), { repeat: [6, 1] });
    const wall = new THREE.Mesh(new THREE.TubeGeometry(new Oval(RX + 0.62, RZ + 0.62, 0), 140, 0.62, 16, true).scale(1, 0.9, 1).translate(0, -0.3, 0), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.28 }));
    const pad = new THREE.Mesh(ring(RX + 0.36, RZ + 0.36, 0.06, 0.42, 0.72), new THREE.MeshStandardMaterial({ color: '#4c1020', roughness: 0.42 }));
    const goldMat = new THREE.MeshStandardMaterial({ color: '#f0b850', metalness: 1, roughness: 0.22, envMapIntensity: 1.5 });
    const trim = new THREE.Mesh(merge([ring(RX + 0.02, RZ + 0.02, 0.07, 0.06), ring(RX + 0.8, RZ + 0.8, 0.17, 0.05), ring(RX + 1.14, RZ + 1.14, -0.12, 0.05)]), goldMat);
    for (const m of [wall, pad, trim]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
    // Brass studs around the rail.
    const studs = []; for (let i = 0; i < 72; i++) { const a = (i / 72) * 6.283, b = new THREE.SphereGeometry(0.045, 8, 6); b.translate(Math.cos(a) * (RX + 0.98), 0.09, Math.sin(a) * (RZ + 0.98)); studs.push(b); }
    scene.add(new THREE.Mesh(merge(studs), goldMat));
  }

  /** Screen position (1920x1080) of a point on the table. */
  at(x, y, z) { return this.stage.project(this.v.set(x, y, z)); }

  celebrate(a, color) {
    const p = spot.seat(a);
    this.fx.burst(p.x, 0.6, p.z, GOLD, 46, { speed: 9, size: 0.34, life: 1.1, gravity: 7 });
    this.fx.burst(p.x, 0.6, p.z, color, 24, { speed: 7, size: 0.4, life: 0.9 });
    this.fx.ring(p.x, 0.5, p.z, GOLD, 3, 0.6);
  }

  #chip(x, y, z, color, rot = 0, tiltX = 0) {
    this.e.set(tiltX, rot, 0);
    this.m.compose(this.v.set(x, y + 0.045, z), this.q.setFromEuler(this.e), this.sc.set(1, 1, 1));
    this.chips.put(this.m, color); this.trims.put(this.m);
  }

  /** Lay a card at (x, y, z), turned `spin` around the vertical, flipped by `flip` (0 = back, 1 = face) and leaning toward the camera by `lean`. */
  #card(x, y, z, spin, flip = 0, face = null, lean = 0, scale = 1) {
    const up = Math.sin(flip * Math.PI) * CARD_W * 0.5;
    const showing = flip >= 0.5 && face;
    this.e.set(lean, spin, Math.PI * (showing ? 1 - flip : -flip), 'XYZ');
    this.m.compose(this.v.set(x, y + 0.03 + up, z), this.q.setFromEuler(this.e), this.sc.setScalar(scale));
    if (!showing) { this.backs.put(this.m, null); } else {
      const f = this.pool[this.used++]; if (!f) return;
      const key = `${face.r}${face.s}`; if (!this.faces.has(key)) this.faces.set(key, this.tex(cardImage(face, 184, 256)));
      const t = this.faces.get(key); if (f.material.map !== t) { const first = !f.material.map; f.material.map = t; if (first) f.material.needsUpdate = true; }
      f.matrix.copy(this.m); f.visible = true;
    }
  }

  /**
   * @param {object} o
   * @param {object[]} o.seats  { a, dealt, packed, seen, bank, reveal: { cards, t } | null, winner, turn, color, dealer }
   * @param {number} o.pile     how many chips are in the pot
   * @param {object[]} o.flying { kind, x0, z0, x1, z1, r, k, color }
   */
  draw({ seats = [], pile = 0, flying = [], now = 0 }, dt) {
    const { fx } = this; this.used = 0;
    for (const f of this.pool) f.visible = false;
    this.button.visible = false;
    for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + (i / 8) * 6.283; this.e.set(0, Math.PI / 2 - Math.atan2(Math.sin(a) * RX, Math.cos(a) * RZ * 1.5), 0); this.m.compose(this.v.set(Math.cos(a) * (RX + 2.1), 0, Math.sin(a) * (RZ + 1.9)), this.q.setFromEuler(this.e), this.sc.set(1, 1, 1)); this.chairs.put(this.m); }

    for (const s of seats) {
      const R = s.reveal;
      for (let j = 0; j < s.dealt; j++) {
        const c = spot.cards(s.a, j), k = R ? ease(clamp((R.t - j * 0.14) / 0.45, 0, 1)) : 0;
        const spread = R ? 1 + ease(clamp(R.t / 0.5, 0, 1)) * 0.6 : 1, cx = spot.cards(s.a, 1).x;
        this.#card(cx + (c.x - cx) * spread, (s.packed && !R ? 0 : j * 0.012) + (R ? (0.42 + j * 0.05) * k : 0), c.z - Math.abs(j - 1) * 0.07 * k, c.r * (1 - k) + (s.packed && !R ? (j - 1) * 0.5 : 0), k, R?.cards[j], k * 0.62, 1 + k * 0.12);
        this.blobs.put(this.m.makeScale(CARD_W * 1.5, 1, CARD_H * 1.35).setPosition(cx + (c.x - cx) * spread, 0.012, c.z + 0.06));
      }
      const b = spot.bank(s.a);
      for (let i = 0; i < s.bank; i++) { const st = Math.floor(i / 6); this.#chip(b.x + (st - 0.5) * 0.64, (i % 6) * 0.088, b.z + (st % 2) * 0.12, CHIP_COLORS[(st + s.slot) % 6], i * 1.3); }
      if (s.dealer) { this.button.visible = true; const d = spot.cards(s.a, 1); this.button.position.set(d.x - 1.62, 0.05, d.z + 0.3); }
      if (s.turn) { const c = spot.cards(s.a, 1); fx.glow(c.x, 0.1, c.z, s.color, 5.2 + Math.sin(now * 5) * 0.5, 0.42); }
      if (s.winner) { const c = spot.cards(s.a, 1); fx.glow(c.x, 0.3, c.z, GOLD, 5.6 + Math.sin(now * 6) * 0.5, s.reveal ? 0.2 : 0.5); if (Math.random() < dt * 14) fx.puff(c.x + (Math.random() - 0.5) * 3, 0.3, c.z + (Math.random() - 0.5) * 1.6, 0, 1.5, 0, GOLD, 0.24, 1); }
    }
    for (const c of PILE.slice(0, pile)) this.#chip(c.x, c.h * 0.088, c.z - 0.1, c.c, c.r);
    if (pile) this.blobs.put(this.m.makeScale(3, 1, 2.6).setPosition(0, 0.012, -0.05));
    for (const f of flying) {
      const k = ease(clamp(f.k, 0, 1)), x = f.x0 + (f.x1 - f.x0) * k, z = f.z0 + (f.z1 - f.z0) * k, y = Math.sin(k * Math.PI) * (f.kind === 'chip' ? 1.3 : 0.7) + 0.2;
      if (f.kind === 'chip') this.#chip(x, y, z, f.color, k * 8, Math.sin(k * 9) * 0.5); else this.#card(x, y, z, f.r + (1 - k) * 5);
    }
    // Dust in the lamp light.
    fx.glow(0, 6, -7, '#ffcf8a', 5, 0.05);

    for (const c of [this.backs, this.chips, this.trims, this.blobs, this.chairs]) c.flush();
    fx.update(dt, this.stage);
    this.stage.render();
  }
}

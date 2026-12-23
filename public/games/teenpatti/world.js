// Teen Patti: an emerald felt table with a padded rail in a dim card room. The room and table
// are one very detailed picture, drawn ahead of time (tools/scenery/teenpatti). Live 3D on top:
// cards that slide, flip and lean toward the players, and stacks of clay chips.

import { THREE, Stage3D, Fx, Crowd, paint, merge, contactShadow, rng } from '../kit/gfx.js';
import { cardImage, backImage, CHIP_COLORS, GOLD } from './cards.js';

export const CAMERA = { from: [0, 18.4, 15.2], to: [0, 0, 0.35], fov: 26 };
export const SUN = [-4, 15, 5];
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

const PILE = Array.from({ length: 42 }, (_, i) => { const s = i % 7, a = ((s - 1) / 6) * 6.283 + 0.4, r = rng(i + 3); return { x: (s ? Math.cos(a) * 0.72 : 0) + (r() - 0.5) * 0.05, z: (s ? Math.sin(a) * 0.62 : 0) + (r() - 0.5) * 0.05, h: Math.floor(i / 7), c: CHIP_COLORS[(s + (i % 5 === 0 ? 1 : 0)) % 6], r: r() * 3 }; });

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: CAMERA.fov, far: 120, exposure: 1.08, backdrop: '/games/teenpatti/table.webp' });
    const scene = s.scene;
    s.environment({
      top: '#5a3040', side: '#6a2a30', floor: '#1a0a10', intensity: 0.75,
      lamps: [['#ffe8c0', 9, -0.5, 0.85, 0.2, 0.5], ['#ffd090', 8, 0.6, 0.8, 0.1, 0.45], ['#ff9a80', 3, 0, 0.3, -1, 0.9]],
    });
    s.keyLight('#ffe4b8', 3, SUN);
    scene.add(new THREE.HemisphereLight('#ffe6d0', '#4a1a24', 0.7));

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
    const cam = s.camera; cam.position.set(...CAMERA.from); cam.lookAt(...CAMERA.to); cam.updateMatrixWorld(); // where the picture was drawn from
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
      if (s.bank) this.blobs.put(this.m.makeScale(s.bank > 6 ? 1.75 : 1.1, 1, 1.15).setPosition(b.x + (s.bank > 6 ? 0.08 : -0.24), 0.012, b.z + 0.12));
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

    for (const c of [this.backs, this.chips, this.trims, this.blobs]) c.flush();
    fx.update(dt, this.stage);
    this.stage.render();
  }
}

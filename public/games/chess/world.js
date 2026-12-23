// Chess: turned ivory and ebony pieces on a marble and walnut board in a study at night.
// The board and table are one very detailed picture, drawn ahead of time (tools/scenery/chess);
// the pieces are live 3D on top. Draws the state it's given and nothing else.

import { THREE, Stage3D, Fx, Crowd, slab, merge, contactShadow } from '../kit/gfx.js';
import { Casts } from '../kit/board.js';

export const CAMERA = { from: [1.55, 12.1, 11.9], to: [1.55, -0.35, 0.42], fov: 32 };
export const SUN = [-6, 11, 4.5];

const S = 1;                                  // one square = 1 metre
const px = (s) => ({ x: (s & 7) - 3.5, z: (s >> 3) - 3.5 });
const HEIGHT = { p: 0.95, r: 1.05, n: 1.2, b: 1.35, q: 1.5, k: 1.6 };
const isWhite = (p) => p === p.toUpperCase();

/** Turn a profile [[radius, height], ...] on the lathe. Repeat a point to get a crisp edge. */
function turned(pts, seg = 40) {
  const curve = [];
  for (let i = 0; i < pts.length; i++) {
    const [r, y, soft] = pts[i];
    if (soft && i) { // round the way here from the last point
      const [r0, y0] = pts[i - 1];
      for (let k = 1; k <= 6; k++) { const t = k / 6, b = soft * Math.sin(t * Math.PI); curve.push(new THREE.Vector2(r0 + (r - r0) * t + b, y0 + (y - y0) * t)); }
    } else curve.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(curve, seg);
}

const FOOT = [[0, 0], [0.36, 0], [0.38, 0.05], [0.38, 0.1, 0.012], [0.31, 0.15], [0.33, 0.19, 0.015], [0.26, 0.24]];
const gold = [];   // filled with the metal band of each type

function pieceGeo(type) {
  const band = (r, y) => { const t = new THREE.TorusGeometry(r, 0.022, 8, 36); t.rotateX(Math.PI / 2); t.translate(0, y, 0); return t; };
  const sphere = (r, y, x = 0, z = 0) => { const g = new THREE.SphereGeometry(r, 24, 16); g.translate(x, y, z); return g; };
  switch (type) {
    case 'p': return [[turned([...FOOT, [0.13, 0.52, -0.05], [0.2, 0.56], [0.2, 0.59, 0.01], [0.1, 0.63]]), sphere(0.185, 0.76)], [band(0.325, 0.17)]];
    case 'r': {
      const parts = [turned([...FOOT, [0.2, 0.74, -0.035], [0.27, 0.8], [0.29, 0.84], [0.29, 0.94], [0.21, 0.94], [0.2, 0.86], [0, 0.86]])];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, g = new THREE.BoxGeometry(0.1, 0.12, 0.17); g.rotateY(-a); g.translate(Math.cos(a) * 0.245, 0.98, Math.sin(a) * 0.245); parts.push(g); }
      return [parts, [band(0.325, 0.17), band(0.235, 0.77)]];
    }
    case 'b': return [[turned([...FOOT, [0.12, 0.76, -0.055], [0.21, 0.81], [0.21, 0.84, 0.01], [0.12, 0.88], [0.19, 1.0, 0.03], [0.15, 1.13, 0.03], [0.03, 1.27, 0.02], [0, 1.27]]), sphere(0.055, 1.3)], [band(0.325, 0.17), band(0.2, 0.825)]];
    case 'q': {
      const parts = [turned([...FOOT, [0.13, 0.92, -0.065], [0.24, 0.98], [0.24, 1.01, 0.01], [0.14, 1.05], [0.25, 1.32, -0.03], [0.2, 1.33], [0.1, 1.38, 0.02], [0, 1.4]]), sphere(0.07, 1.45)];
      for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; parts.push(sphere(0.045, 1.35, Math.cos(a) * 0.225, Math.sin(a) * 0.225)); }
      return [parts, [band(0.325, 0.17), band(0.23, 0.995)]];
    }
    case 'k': {
      const up = slab(0.075, 0.27, 0.075, 0.02), across = slab(0.21, 0.075, 0.075, 0.02);
      up.translate(0, 1.47, 0); across.translate(0, 1.58, 0);
      return [[turned([...FOOT, [0.14, 1.0, -0.06], [0.25, 1.06], [0.25, 1.09, 0.01], [0.15, 1.13], [0.24, 1.38, -0.02], [0.22, 1.41], [0.08, 1.47, 0.04], [0, 1.48]]), up, across], [band(0.325, 0.17), band(0.24, 1.075)]];
    }
    case 'n': {
      // Horse head: a drawn silhouette, thick at the neck and slim at the muzzle.
      const s = new THREE.Shape();
      s.moveTo(-0.2, 0.2); s.bezierCurveTo(-0.3, 0.42, -0.3, 0.72, -0.16, 0.95); s.bezierCurveTo(-0.12, 1.04, -0.07, 1.08, -0.05, 1.2);
      s.lineTo(0.04, 1.09); s.bezierCurveTo(0.12, 1.06, 0.17, 1.0, 0.2, 0.93); s.bezierCurveTo(0.27, 0.84, 0.36, 0.78, 0.37, 0.7);
      s.bezierCurveTo(0.37, 0.62, 0.3, 0.58, 0.24, 0.61); s.bezierCurveTo(0.18, 0.65, 0.12, 0.66, 0.06, 0.65);
      s.bezierCurveTo(0.12, 0.54, 0.24, 0.42, 0.22, 0.2);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 5, curveSegments: 18, steps: 1 });
      g.translate(0, 0, -0.1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const slim = 1.25 - Math.max(0, y - 0.35) * 0.62 - Math.max(0, x - 0.1) * 1.1;
        p.setZ(i, p.getZ(i) * Math.max(0.4, slim));
      }
      g.computeVertexNormals();
      const eyes = [-1, 1].map((k) => { const e = new THREE.SphereGeometry(0.03, 10, 8); e.translate(0.13, 0.9, k * 0.105); return e; });
      // Mane: a row of ridges down the neck.
      const mane = []; for (let i = 0; i < 7; i++) { const m = new THREE.SphereGeometry(0.075, 10, 8); const k = i / 6; m.scale(1, 1.1, 0.6); m.translate(-0.13 - Math.sin(k * 2.4) * 0.13, 1.02 - k * 0.66, 0); mane.push(m); }
      return [[turned([...FOOT, [0.24, 0.27], [0, 0.29]]), g, ...mane], [band(0.325, 0.17), ...eyes]];
    }
  }
  return null;
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: CAMERA.fov, far: 90, exposure: 1.05, backdrop: '/games/chess/board.webp' });
    const scene = s.scene;
    s.environment({
      top: '#584a5c', side: '#6a4a38', floor: '#1b1010', intensity: 0.75,
      lamps: [['#ffe6c0', 24, SUN[0], SUN[1], SUN[2], 0.3], ['#ffd2a0', 6, 0.9, 0.5, -0.5, 0.5], ['#bcd0ff', 5, 0.1, 0.45, -1, 0.7]],
    });
    s.keyLight('#ffe2bd', 2.9, SUN);
    scene.add(new THREE.HemisphereLight('#ffe9d6', '#3a2218', 0.35));
    // The picture was drawn from exactly here, so this camera must not move.
    s.camera.position.set(...CAMERA.from);
    s.camera.lookAt(...CAMERA.to);

    const ivory = new THREE.MeshStandardMaterial({ color: '#f1e3c8', roughness: 0.3, metalness: 0.02 });
    const ebony = new THREE.MeshStandardMaterial({ color: '#241a1c', roughness: 0.2, metalness: 0.15, envMapIntensity: 1.7 });
    const brass = new THREE.MeshStandardMaterial({ color: '#e2ab4c', roughness: 0.22, metalness: 1, envMapIntensity: 1.5 });
    this.sets = {};
    for (const t of 'prnbqk') {
      const [body, metal] = pieceGeo(t), g = merge(body), m = merge(metal);
      for (const [side, mat] of [['w', ivory], ['b', ebony]]) {
        this.sets[side + t] = [new Crowd(scene, g, mat, 20, { shadow: true }), new Crowd(scene, m, brass, 20)];
        this.sets[side + t][0].mesh.receiveShadow = true;
      }
    }
    const sp = contactShadow(1); sp.geometry.rotateX(-Math.PI / 2);
    this.spots = new Crowd(scene, sp.geometry, sp.material, 70);
    this.casts = new Casts(scene, SUN, 70);
    this.fx = new Fx(scene, 400);

    const mark = (color, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })); m.position.y = 0.006; m.visible = false; scene.add(m); return m; };
    this.marks = [mark('#ffb52e', 0.42), mark('#ffb52e', 0.6)];
    this.check = mark('#ff2a2a', 0.6);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3();
    this.fall = 0;
  }

  captured(sq, white) {
    const { x, z } = px(sq);
    this.fx.burst(x, 0.5, z, white ? '#ffe9c0' : '#ff9a4a', 34, { speed: 4.2, size: 0.15, life: 0.8, gravity: 9 });
    this.fx.ring(x, 0.03, z, '#ffcf70', 1.1, 0.5);
  }

  #piece(p, x, y, z, { scale = 1, tilt = 0, turn = 0, ground = null } = {}) {
    const w = isWhite(p), set = this.sets[(w ? 'w' : 'b') + p.toLowerCase()];
    // Knights stand in profile, so the room can tell them apart; everything else is round.
    this.e.set(0, (p.toLowerCase() === 'n' ? (w ? 0.45 : Math.PI - 0.45) : 0) + turn, tilt);
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.sc.setScalar(scale));
    set[0].put(this.m); set[1].put(this.m);
    const up = ground == null ? 0 : y - ground, floor = y - up;
    this.spots.put(this.m.makeScale(1.1 * scale, 1, 1.1 * scale).setPosition(x + 0.03, floor + 0.004, z));
    if (!tilt) this.casts.put(x, z, floor, HEIGHT[p.toLowerCase()], { up, scale });
  }

  /**
   * view: { board, last, checkSq, anim: { piece, from, to, t }, taken: { w, b }, fallen: 'w' | 'b' | null }
   */
  draw(view, dt, now) {
    const { board, anim } = view;
    this.fall = view.fallen ? Math.min(1, this.fall + dt * 1.1) : 0;
    board.forEach((p, s) => {
      if (!p || (anim && s === anim.to)) return;
      const { x, z } = px(s);
      const down = this.fall && p.toLowerCase() === 'k' && (isWhite(p) ? 'w' : 'b') === view.fallen;
      const k = down ? 1 - Math.abs(Math.cos(Math.min(1, this.fall * 1.15) * Math.PI / 2)) : 0;
      this.#piece(p, x, k * 0.24, z, down ? { tilt: k * 1.42 } : {});
    });
    if (anim) {
      const a = px(anim.from), b = px(anim.to), k = anim.t * anim.t * (3 - 2 * anim.t);
      this.#piece(board[anim.to] || anim.piece, a.x + (b.x - a.x) * k, Math.sin(k * Math.PI) * 0.75, a.z + (b.z - a.z) * k, { ground: 0 });
    }
    // Captured pieces stand beside the board, next to whoever took them.
    for (const [side, dir] of [['w', 1], ['b', -1]]) view.taken[side].slice(0, 16).forEach((p, i) => {
      this.#piece(p, -5.45 - Math.floor(i / 8) * 0.75, -0.51, dir * (4.0 - (i % 8) * 0.52), { scale: 0.66 });
    });
    for (const k in this.sets) this.sets[k].forEach((c) => c.flush());
    this.spots.flush(); this.casts.flush();

    this.marks.forEach((m, i) => { const s = view.last?.[i]; m.visible = s != null; if (m.visible) { const p = px(s); m.position.x = p.x; m.position.z = p.z; } });
    this.check.visible = view.checkSq != null;
    if (view.checkSq != null) { const p = px(view.checkSq); this.check.position.x = p.x; this.check.position.z = p.z; this.check.material.opacity = 0.5 + Math.sin(now * 7) * 0.25; }

    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}

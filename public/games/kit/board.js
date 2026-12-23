// Pieces shared by the 3D board games: glossy pawns, a die that tumbles and
// lands on the right number, and the camera and light set-up for a table top.

import { THREE, Crowd, tint, merge, contactShadow, colorOf, paint } from './gfx.js';

/** Turned pawn with a ball head, one unit = one board square. */
export function pawnGeo() {
  const p = [[0, 0], [0.3, 0], [0.33, 0.04], [0.33, 0.09], [0.28, 0.14], [0.3, 0.18], [0.24, 0.23], [0.15, 0.36], [0.115, 0.5], [0.12, 0.56], [0.19, 0.59], [0.19, 0.63], [0.12, 0.66], [0, 0.66]];
  const curve = new THREE.SplineCurve(p.slice(1, -1).map(([x, y]) => new THREE.Vector2(x, y))).getPoints(44);
  const body = new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...curve, new THREE.Vector2(0, 0.66)], 32);
  const head = new THREE.SphereGeometry(0.205, 24, 18); head.translate(0, 0.82, 0);
  return merge([body, head]);
}

// Painted shadows for boards that are a pre-drawn picture: the sun's direction is fixed, so
// a soft picture of the shadow looks the same as a real one and costs nothing.
const castMaterial = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.5, depthWrite: false });
const soft = (w, h, blur, fn) => paint(w, h, (g) => {
  // The shape is drawn off the canvas and only its blurred shadow lands on it.
  g.shadowColor = '#06101c'; g.shadowBlur = blur; g.shadowOffsetX = w * 2; g.translate(-w * 2, 0); g.fillStyle = '#000';
  fn(g);
});
/** Shadow of a pawn, falling along +x. 1.5 x 1 squares, the pawn's foot at (0.5, 0.5). */
const pawnCast = (slope) => soft(384, 256, 12, (g) => {
  const u = 256, disc = (h, r) => { g.moveTo((0.5 + h * slope + r) * u, u / 2); g.arc((0.5 + h * slope) * u, u / 2, r * u, 0, 7); };
  g.beginPath(); disc(0.05, 0.33);
  for (let k = 0; k <= 1; k += 0.05) disc(0.1 + k * 0.5, 0.3 - k * 0.17);
  disc(0.82, 0.205); g.fill();
});

/** Painted shadows for turned chess-like pieces, `h` high and up to 0.38 wide, on a pre-drawn picture. */
export class Casts {
  constructor(scene, sun, max) {
    this.dx = -sun[0] / sun[1]; this.dz = -sun[2] / sun[1];
    const slope = Math.hypot(this.dx, this.dz), u = 224;
    const map = soft(384, 224, 12, (g) => {
      const disc = (h, r) => { g.moveTo((0.5 + h * slope + r) * u, u / 2); g.arc((0.5 + h * slope) * u, u / 2, r * u, 0, 7); };
      g.beginPath(); disc(0, 0.36); disc(0.1, 0.34);
      for (let k = 0; k <= 1; k += 0.05) disc(0.15 + k * 0.6, 0.28 - Math.sin(Math.min(1, k * 1.4) * 1.57) * 0.13);
      disc(0.78, 0.2); disc(0.9, 0.2); disc(1, 0.12); g.fill();
    });
    const g = new THREE.PlaneGeometry(384 / 224, 1); g.rotateX(-Math.PI / 2); g.translate(384 / 448 - 0.5, 0, 0);
    this.crowd = new Crowd(scene, g, castMaterial(map), max);
    this.turn = new THREE.Matrix4().makeRotationY(Math.atan2(-this.dz, this.dx));
    this.m = new THREE.Matrix4(); this.v = new THREE.Vector3();
  }
  put(x, z, ground, h, { up = 0, scale = 1 } = {}) {
    this.crowd.put(this.m.copy(this.turn).scale(this.v.set(scale * h, scale, scale)).setPosition(x + this.dx * up, ground + 0.005, z + this.dz * up));
  }
  flush() { this.crowd.flush(); }
}

/** All pawns on the board, drawn together. */
export class Pawns {
  /** `sun`: where the light in a pre-drawn picture comes from, so pieces cast a shadow that matches it. */
  constructor(scene, max = 20, { sun = null } = {}) {
    this.body = new Crowd(scene, pawnGeo(), new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.05, envMapIntensity: 1.2 }), max, { shadow: true, colors: true });
    const band = new THREE.TorusGeometry(0.31, 0.022, 8, 32); band.rotateX(Math.PI / 2); band.translate(0, 0.115, 0);
    this.band = new Crowd(scene, band, new THREE.MeshStandardMaterial({ color: '#ffd98a', metalness: 1, roughness: 0.2, envMapIntensity: 1.5 }), max);
    const c = contactShadow(1); c.geometry.rotateX(-Math.PI / 2);
    this.spot = new Crowd(scene, c.geometry, c.material, max);
    if (sun) {
      this.dx = -sun[0] / sun[1]; this.dz = -sun[2] / sun[1]; // how far a shadow moves per unit of height
      const g = new THREE.PlaneGeometry(1.5, 1); g.rotateX(-Math.PI / 2); g.translate(0.25, 0, 0);
      this.cast = new Crowd(scene, g, castMaterial(pawnCast(Math.hypot(this.dx, this.dz))), max);
      this.lie = new THREE.Matrix4().makeRotationY(Math.atan2(-this.dz, this.dx));
    }
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.e = new THREE.Euler();
  }
  put(x, y, z, color, { scale = 1, squash = 0, tilt = 0, ground = 0 } = {}) {
    this.e.set(0, 0, tilt);
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.s.set(scale * (1 + squash * 0.5), scale * (1 - squash), scale * (1 + squash * 0.5)));
    this.body.put(this.m, color); this.band.put(this.m);
    const k = Math.max(0.4, 1 - (y - ground) * 0.45) * scale;
    this.spot.put(this.m.makeScale(k, 1, k).setPosition(x + 0.04, ground + 0.012, z + 0.02));
    if (!this.cast) return;
    this.cast.put(this.m.copy(this.lie).scale(this.v.setScalar(scale)).setPosition(x + this.dx * (y - ground), ground + 0.014, z + this.dz * (y - ground)));
  }
  flush() { this.body.flush(); this.band.flush(); this.spot.flush(); this.cast?.flush(); }
}

// Which way each number faces before turning (opposite faces add up to 7).
const FACE = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] };
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };

function dieGeo() {
  const parts = [tint(new THREE.RoundedBoxGeometry(1, 1, 1, 5, 0.17), '#fffaf0')];
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = new THREE.Vector3();
  for (const [k, dir] of Object.entries(FACE)) {
    q.setFromUnitVectors(up, n.set(...dir));
    for (const [a, b] of PIPS[k]) {
      const p = new THREE.SphereGeometry(k === '1' ? 0.14 : 0.095, 14, 8); p.scale(1, 0.22, 1); p.translate(a * 0.25, 0.497, b * 0.25); p.applyQuaternion(q);
      parts.push(tint(p, k === '1' ? '#e0242e' : '#1a1526'));
    }
  }
  return merge(parts);
}

/** The die on the table. roll(n) tosses it; it lands showing n. */
export class Die {
  constructor(scene, { x, z, y = 0, size = 1.5, sun = null }) {
    this.mesh = new THREE.Mesh(dieGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, envMapIntensity: 0.9 }));
    this.mesh.castShadow = true;
    this.mesh.scale.setScalar(size);
    this.spot = contactShadow(1.5 * size);
    scene.add(this.mesh, this.spot);
    if (sun) {
      this.dx = -sun[0] / sun[1]; this.dz = -sun[2] / sun[1];
      const g = new THREE.PlaneGeometry(2.2 * size, 2.2 * size); g.rotateX(-Math.PI / 2);
      this.cast = new THREE.Mesh(g, castMaterial(soft(256, 256, 16, (c) => { // a cube's shadow: its foot swept along to its top
        const u = 256 / 2.2;
        c.beginPath(); for (let k = 0; k <= 1; k += 0.05) c.roundRect((1.1 + this.dx * (k - 0.5) - 0.48) * u, (1.1 + this.dz * (k - 0.5) - 0.48) * u, 0.96 * u, 0.96 * u, 0.16 * u);
        c.fill();
      })));
      scene.add(this.cast);
    }
    Object.assign(this, { x, y, z, size, t: 1, turn: 0.4 });
    this.to = new THREE.Quaternion(); this.axis = new THREE.Vector3(1, 0, 0); this.q = new THREE.Quaternion();
    this.#aim(6);
  }
  #aim(n) {
    const up = new THREE.Vector3(0, 1, 0);
    this.to.setFromUnitVectors(new THREE.Vector3(...FACE[n]), up);
    this.to.premultiply(this.q.setFromAxisAngle(up, this.turn));
  }
  roll(n) { this.t = 0; this.turn = (Math.random() - 0.5) * 1.2 + 0.3; this.#aim(n); this.axis.set(Math.random() - 0.5, Math.random() - 0.5, 1).normalize(); }
  draw(dt) {
    this.t = Math.min(1, this.t + dt / 0.62);
    const k = this.t, left = 1 - k;
    // Two bounces, spinning down as it settles.
    const h = k < 0.55 ? Math.sin((k / 0.55) * Math.PI) * 2.6 : k < 0.85 ? Math.sin(((k - 0.55) / 0.3) * Math.PI) * 0.6 : 0;
    this.mesh.quaternion.setFromAxisAngle(this.axis, left * left * 15).multiply(this.to);
    this.mesh.position.set(this.x + left * 1.6, this.y + this.size / 2 + h, this.z + left * 1.2);
    this.spot.position.set(this.x + left * 1.6, this.y + 0.02, this.z + left * 1.2);
    this.spot.material.opacity = 0.6 / (1 + h);
    if (!this.cast) return;
    const mid = h + this.size / 2;
    this.cast.position.set(this.spot.position.x + this.dx * mid, this.y + 0.025, this.spot.position.z + this.dz * mid);
  }
}
export { colorOf };

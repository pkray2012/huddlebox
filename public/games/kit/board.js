// Pieces shared by the 3D board games: glossy pawns, a die that tumbles and
// lands on the right number, and the camera and light set-up for a table top.

import { THREE, Crowd, tint, merge, contactShadow, colorOf } from './gfx.js';

/** Turned pawn with a ball head, one unit = one board square. */
export function pawnGeo() {
  const p = [[0, 0], [0.3, 0], [0.33, 0.04], [0.33, 0.09], [0.28, 0.14], [0.3, 0.18], [0.24, 0.23], [0.15, 0.36], [0.115, 0.5], [0.12, 0.56], [0.19, 0.59], [0.19, 0.63], [0.12, 0.66], [0, 0.66]];
  const curve = new THREE.SplineCurve(p.slice(1, -1).map(([x, y]) => new THREE.Vector2(x, y))).getPoints(44);
  const body = new THREE.LatheGeometry([new THREE.Vector2(0, 0), ...curve, new THREE.Vector2(0, 0.66)], 32);
  const head = new THREE.SphereGeometry(0.205, 24, 18); head.translate(0, 0.82, 0);
  return merge([body, head]);
}

/** All pawns on the board, drawn together. */
export class Pawns {
  constructor(scene, max = 20) {
    this.body = new Crowd(scene, pawnGeo(), new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.05, envMapIntensity: 1.2 }), max, { shadow: true, colors: true });
    const band = new THREE.TorusGeometry(0.31, 0.022, 8, 32); band.rotateX(Math.PI / 2); band.translate(0, 0.115, 0);
    this.band = new Crowd(scene, band, new THREE.MeshStandardMaterial({ color: '#ffd98a', metalness: 1, roughness: 0.2, envMapIntensity: 1.5 }), max);
    const c = contactShadow(1); c.geometry.rotateX(-Math.PI / 2);
    this.spot = new Crowd(scene, c.geometry, c.material, max);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.e = new THREE.Euler();
  }
  put(x, y, z, color, { scale = 1, squash = 0, tilt = 0, ground = 0 } = {}) {
    this.e.set(0, 0, tilt);
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.s.set(scale * (1 + squash * 0.5), scale * (1 - squash), scale * (1 + squash * 0.5)));
    this.body.put(this.m, color); this.band.put(this.m);
    const k = Math.max(0.4, 1 - (y - ground) * 0.45) * scale;
    this.spot.put(this.m.makeScale(k, 1, k).setPosition(x + 0.04, ground + 0.012, z + 0.02));
  }
  flush() { this.body.flush(); this.band.flush(); this.spot.flush(); }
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
  constructor(scene, { x, z, y = 0, size = 1.5 }) {
    this.mesh = new THREE.Mesh(dieGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, envMapIntensity: 0.9 }));
    this.mesh.castShadow = true;
    this.mesh.scale.setScalar(size);
    this.spot = contactShadow(1.5 * size);
    scene.add(this.mesh, this.spot);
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
  }
}
export { colorOf };

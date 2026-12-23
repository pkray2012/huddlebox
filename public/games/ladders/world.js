// Snakes & Ladders: a carved board in a jungle clearing. The board, snakes, ladders and
// jungle are one very detailed picture, drawn ahead of time (tools/scenery/ladders), so any
// TV shows them at full sharpness for free. Only what moves is drawn live, in 3D, on top:
// the pieces, the die and the sparks. One square is one unit.

import { THREE, Stage3D, Fx, Tags, merge, rng } from '../kit/gfx.js';
import { Pawns, Die } from '../kit/board.js';
import { SNAKES } from './board.js';

export const CAMERA = { from: [1.45, 16.4, 11.2], to: [1.45, -0.4, 0.25], fov: 32 };
export const SUN = [-7, 13, 5];

/** Centre of square n on the ground plane; 0 is the start stone beside square 1. */
export function squareAt(n) {
  if (n <= 0) return { x: -5.75, z: 4.5 };
  const row = Math.floor((n - 1) / 10), k = (n - 1) % 10;
  return { x: (row % 2 === 0 ? k : 9 - k) - 4.5, z: 4.5 - row };
}

/** Points along a snake from head to tail. */
export function snakePath(head, tail, n = 60) {
  const a = squareAt(head), b = squareAt(tail), dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  const amp = Math.min(0.5, len * 0.13), waves = Math.max(1.5, Math.round(len / 1.6) / 1 + 0.5);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, off = Math.sin(t * Math.PI * waves) * amp * Math.min(1, Math.sin(t * Math.PI) * 1.8);
    return { x: a.x + dx * t - (dz / len) * off, z: a.z + dz * t + (dx / len) * off };
  });
}

/** Thickness of a snake and the height of its middle, t from head (0) to tail (1). */
export function snakeShape(t) {
  return {
    r: 0.185 * (0.72 + 0.4 * Math.sin(Math.min(1, t * 2.4 + 0.12) * Math.PI * 0.62)) * Math.pow(1 - t, 0.42) + 0.012,
    y: 0.13 + 0.1 * (Math.sin(t * 22) * 0.5 + 0.5) + 0.22 * Math.exp(-t * 14),
  };
}

/** Rough shapes of the snakes. Never seen: they only hide the part of a piece that stands behind a snake in the picture. */
function snakeBlockers() {
  const parts = Object.entries(SNAKES).map(([head, tail]) => {
    const N = 48, ring = 8, P = snakePath(+head, tail, N), pos = [], idx = [];
    P.forEach((p, i) => {
      const q = P[Math.min(N, i + 1)], o = P[Math.max(0, i - 1)], l = Math.hypot(q.x - o.x, q.z - o.z), tx = (q.x - o.x) / l, tz = (q.z - o.z) / l, { r, y } = snakeShape(i / N);
      for (let j = 0; j <= ring; j++) {
        const a = (j / ring) * Math.PI * 2, side = Math.sin(a) * r;
        pos.push(p.x - tz * side, y + Math.cos(a) * r * 0.92, p.z + tx * side);
        if (i && j < ring) { const k = i * (ring + 1) + j; idx.push(k - ring - 1, k - ring, k, k, k - ring, k + 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  });
  const m = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ colorWrite: false }));
  m.renderOrder = -1;
  return m;
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: CAMERA.fov, far: 120, exposure: 1.05, backdrop: '/games/ladders/board.webp' });
    const scene = s.scene;
    // Light from the same side and of the same color as in the picture.
    s.environment({
      top: '#dfefff', side: '#7d9a8c', floor: '#23301f', intensity: 0.7,
      lamps: [['#fff4d8', 26, SUN[0], SUN[1], SUN[2], 0.26], ['#ffffff', 5, 0.9, 0.7, 0.4, 0.35], ['#ffffff', 4, 0, 0.6, -1, 0.5]],
    });
    s.keyLight('#fff0cf', 2.7, SUN);
    scene.add(new THREE.HemisphereLight('#e8f4ff', '#3a4a30', 0.25));
    // The picture was drawn from exactly here, so this camera must not move (CAMERA is also used by tools/scenery).
    s.camera.position.set(...CAMERA.from);
    s.camera.lookAt(...CAMERA.to);
    scene.add(snakeBlockers());
    this.pawns = new Pawns(scene, 8, { sun: SUN });
    this.die = new Die(scene, { x: -6.7, z: 1.9, y: -0.55, size: 1.15, sun: SUN });
    this.fx = new Fx(scene, 600);
    this.tags = new Tags(s, { px: 34 });
    const r = rng(8);
    this.motes = Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * 18, y: 0.6 + r() * 3, z: (r() - 0.5) * 14, p: r() * 6 }));
  }

  sparkle(x, z, color, big = false) { this.fx.burst(x, 0.5, z, color, big ? 80 : 30, { speed: big ? 7 : 4, size: big ? 0.24 : 0.18, life: big ? 1.4 : 0.8, gravity: 7 }); this.fx.ring(x, 0.05, z, color, big ? 3 : 1.2, 0.5); }

  /** tokens: [{ x, z, h, color, name, active, tilt }] */
  draw(tokens, dt, now, phase) {
    for (const t of tokens) {
      this.pawns.put(t.x, t.h, t.z, t.color, { scale: 0.86, tilt: t.tilt || 0 });
      if (t.active) { this.fx.glow(t.x, 0.25, t.z, t.color, 1.6 + Math.sin(now * 6) * 0.25, 0.6); }
      this.tags.at(t.name + t.color, t.name, t.color, t.x, t.h + 0.98, t.z, t.active ? 1 : 0);
    }
    for (const m of this.motes) this.fx.glow(m.x + Math.sin(now * 0.4 + m.p) * 0.8, m.y + Math.sin(now * 0.7 + m.p) * 0.3, m.z, '#eaff8a', 0.24, 0.35 + Math.sin(now * 2 + m.p) * 0.3);
    if (phase === 'end' && Math.random() < dt * 3) this.sparkle((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7, ['#ffd75e', '#ff5fa8', '#7dff8a'][Math.floor(Math.random() * 3)], true);
    this.pawns.flush(); this.tags.flush();
    this.die.draw(dt);
    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}

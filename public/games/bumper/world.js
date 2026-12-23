// Bumper Brawl: bumper cars with helmeted drivers on a platform floating above the clouds.
// The carnival below and the platform's floor are very detailed pictures, drawn ahead of time
// (tools/scenery/bumper); the cars, the platform and the sparks are live 3D.
// The edge crumbles away as the arena shrinks.

import { THREE, Stage3D, Fx, Tags, Crowd, slab, tint, merge, contactShadow, colorOf } from '../kit/gfx.js';
import { ARENA, RULES } from './sim.js';

const K = 1 / RULES.podR;                         // a car is one unit in radius
const R = ARENA.r * K;
const wx = (x) => (x - ARENA.cx) * K, wz = (y) => (y - ARENA.cy) * K;

export const CAMERA = { from: [0, 27.5, 29.5], to: [0, -0.6, 0.9], fov: 34 };
export const SUN = [-9, 20, 9];

/** Bumper car in three meshes: painted body, everything else, lights. Faces +x. */
function carGeo() {
  const paintParts = [], trim = [], lamps = [];
  // Rubber ring all round, slightly longer than wide.
  const ring = new THREE.TorusGeometry(0.82, 0.19, 12, 36); ring.rotateX(Math.PI / 2); ring.scale(1.08, 1, 0.94); ring.translate(0, 0.34, 0);
  trim.push(tint(ring, '#17151f'));
  const stripe = new THREE.TorusGeometry(0.985, 0.035, 8, 36); stripe.rotateX(Math.PI / 2); stripe.scale(1.08, 1, 0.94); stripe.translate(0, 0.36, 0); trim.push(tint(stripe, '#f3f0ff'));
  // Body tub: a squashed dome with a raised tail.
  const tub = new THREE.SphereGeometry(0.86, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); tub.scale(1.04, 0.62, 0.9); tub.translate(0, 0.34, 0); paintParts.push(tub);
  const tail = new THREE.SphereGeometry(0.5, 20, 14); tail.scale(0.62, 1.05, 1.2); tail.translate(-0.6, 0.78, 0); paintParts.push(tail);
  const nose = new THREE.SphereGeometry(0.4, 20, 14); nose.scale(1.1, 0.6, 1.1); nose.translate(0.52, 0.66, 0); paintParts.push(nose);
  const pit = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 24); pit.translate(-0.08, 0.86, 0); trim.push(tint(pit, '#120f1c'));
  const lip = new THREE.TorusGeometry(0.41, 0.05, 10, 28); lip.rotateX(Math.PI / 2); lip.translate(-0.08, 0.92, 0); trim.push(tint(lip, '#e8e4f8'));
  // Racing stripe.
  const band = slab(0.62, 0.03, 0.26, 0.015); band.rotateZ(-0.22); band.translate(0.62, 0.84, 0); trim.push(tint(band, '#ffffff'));
  // Driver: suit, helmet, visor, hands on the wheel.
  const body = new THREE.SphereGeometry(0.3, 18, 12); body.scale(0.9, 1.05, 1.05); body.translate(-0.12, 1.08, 0); trim.push(tint(body, '#f2f0fb'));
  const helmet = new THREE.SphereGeometry(0.34, 24, 18); helmet.translate(-0.08, 1.56, 0); paintParts.push(helmet);
  const visor = new THREE.SphereGeometry(0.345, 24, 12, -0.95, 1.9, 1.05, 0.82); visor.rotateY(0); visor.translate(-0.055, 1.56, 0); visor.rotateY(0); trim.push(tint(visor, '#0a0d1c'));
  const crest = slab(0.5, 0.05, 0.09, 0.02); crest.translate(-0.12, 1.87, 0); trim.push(tint(crest, '#ffffff'));
  const wheel = new THREE.TorusGeometry(0.17, 0.035, 8, 20); wheel.rotateY(Math.PI / 2); wheel.rotateZ(-0.5); wheel.translate(0.27, 1.05, 0); trim.push(tint(wheel, '#17151f'));
  for (const s of [-1, 1]) {
    const hand = new THREE.SphereGeometry(0.085, 10, 8); hand.translate(0.22, 1.1, s * 0.16); trim.push(tint(hand, '#17151f'));
    const h = new THREE.SphereGeometry(0.12, 14, 10); h.scale(0.5, 1, 1); h.translate(0.92, 0.62, s * 0.34); lamps.push(tint(h, '#fff3c8'));
    const t = new THREE.SphereGeometry(0.09, 12, 8); t.scale(0.5, 1, 1); t.translate(-0.88, 0.7, s * 0.32); lamps.push(tint(t, '#ff3a4a'));
    const pipe = new THREE.CylinderGeometry(0.075, 0.1, 0.3, 12); pipe.rotateZ(Math.PI / 2); pipe.translate(-0.98, 0.52, s * 0.3); trim.push(tint(pipe, '#b9bccb'));
  }
  return { paint: merge(paintParts), trim: merge(trim), lamps: merge(lamps) };
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: CAMERA.fov, far: 120, exposure: 1.08, backdrop: '/games/bumper/sky.webp' });
    const scene = s.scene;
    s.environment({
      top: '#6a7cff', side: '#ff9ac0', floor: '#3a2a6a', intensity: 0.95,
      lamps: [['#ffffff', 9, 0.3, 0.9, 0.4, 0.5], ['#ffd0a0', 7, -0.9, 0.35, -0.3, 0.6], ['#8ae0ff', 5, 0.9, 0.3, -0.5, 0.6]],
    });
    s.keyLight('#ffe9cf', 2.7, SUN);
    scene.add(new THREE.HemisphereLight('#c8c4ff', '#6a3a7a', 0.8));
    this.#platform();
    const g = carGeo();
    this.cars = [
      new Crowd(scene, g.paint, new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.15, envMapIntensity: 1.1 }), 8, { shadow: true, colors: true }),
      new Crowd(scene, g.trim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 }), 8, { shadow: true }),
      new Crowd(scene, g.lamps, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 8),
    ];
    const c = contactShadow(1); c.geometry.rotateX(-Math.PI / 2);
    this.blobs = new Crowd(scene, c.geometry, c.material, 8);
    this.chunks = new Crowd(scene, slab(1, 0.5, 1, 0.06, 1), new THREE.MeshLambertMaterial({ color: '#b9a4e8' }), 60, { shadow: false });
    this.debris = [];
    this.fx = new Fx(scene, 900);
    this.tags = new Tags(s, { px: 34 });
    this.gauge = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(1.28, 1.42, 40, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })); m.visible = false; scene.add(m); return m; });
    this.look = new Map();     // slot -> smoothed heading and squash
    this.shake = 0;
    this.r = R;
    this.camX = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3();
  }

  #platform() {
    const scene = this.stage.scene;
    this.floorTex = new THREE.TextureLoader().load('/games/bumper/floor.webp', () => this.floorReady());
    this.floorTex.colorSpace = THREE.SRGBColorSpace; this.floorTex.anisotropy = 8;
    this.ready = Promise.all([this.stage.ready, new Promise((done) => { this.floorReady = done; setTimeout(done, 15000); })]);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.floorTex, toneMapped: false }));
    this.side = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.94, 1, 72, 1, true), new THREE.MeshLambertMaterial({ color: '#8a6ad8' }));
    this.under = new THREE.Mesh(new THREE.ConeGeometry(0.94, 1, 48, 3, true).rotateX(Math.PI), new THREE.MeshLambertMaterial({ color: '#4a3390', flatShading: true }));
    this.rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.014, 8, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5fa8', toneMapped: false }));
    scene.add(this.floor, this.side, this.under, this.rim);
  }

  bump(x, y, big) {
    this.fx.burst(wx(x), 0.6, wz(y), '#fff2b8', big ? 26 : 9, { speed: big ? 9 : 5, size: 0.26, life: 0.45, gravity: 8 });
    if (big) { this.fx.ring(wx(x), 0.5, wz(y), '#ffffff', 2.4, 0.3, 'camera'); this.shake = Math.max(this.shake, 0.4); }
  }
  knockOut(x, y, color) {
    this.fx.burst(wx(x), 0.5, wz(y), color, 46, { speed: 11, size: 0.42, life: 1 });
    this.fx.ring(wx(x), 0.1, wz(y), color, 4, 0.5);
    this.shake = Math.max(this.shake, 0.6);
  }
  cheer(x, y, color) { for (let i = 0; i < 5; i++) this.fx.burst(wx(x) + (Math.random() - 0.5) * 8, 4 + Math.random() * 3, wz(y) + (Math.random() - 0.5) * 6, i % 2 ? '#ffd75e' : color, 30, { speed: 8, size: 0.36, life: 1.4, gravity: 6 }); }

  draw(sim, dt, now, phase) {
    const { fx, stage } = this, r = sim.radius * K;
    // Platform, sized to the live radius. The paint stays put while the edge eats into it.
    if (r < this.r - 0.001 && r > ARENA.minR * K) for (let i = 0; i < 2; i++) if (Math.random() < dt * 16) {
      const a = Math.random() * 6.283;
      this.debris.push({ x: Math.cos(a) * r, y: -0.4, z: Math.sin(a) * r, vx: Math.cos(a) * 1.6, vy: 0.6, vz: Math.sin(a) * 1.6, a, s: 0.4 + Math.random() * 0.8, t: 0, w: Math.random() * 6 - 3 });
      fx.puff(Math.cos(a) * r, 0.2, Math.sin(a) * r, Math.cos(a), 1, Math.sin(a), '#c8a8ff', 1.2, 0.7);
    }
    this.r = r;
    const k = r / R;
    this.floor.scale.set(r, 1, r);
    this.floorTex.repeat.set(k, k); this.floorTex.offset.set((1 - k) / 2, (1 - k) / 2);
    this.side.scale.set(r, 1.1, r); this.side.position.y = -0.56;
    this.under.scale.set(r, 3.6, r); this.under.position.y = -2.9;
    this.rim.scale.set(r, r, r);
    const danger = sim.live && sim.roundTime > RULES.shrinkAfter - 3 && sim.radius > ARENA.minR;
    this.rim.material.color.set(danger ? (Math.sin(now * 14) > 0 ? '#ff2a3a' : '#ffb02e') : '#ff5fa8');
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283 + now * 0.1; fx.glow(Math.cos(a) * r, 0, Math.sin(a) * r, danger ? '#ff4a3a' : i % 2 ? '#ffd23f' : '#ff7ac0', 1.1, 0.75); }
    this.debris = this.debris.filter((d) => {
      d.t += dt; d.vy -= 12 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      this.e.set(d.w * d.t, d.a, d.w * d.t); this.chunks.put(this.m.compose(this.v.set(d.x, d.y, d.z), this.q.setFromEuler(this.e), this.sc.setScalar(d.s)));
      return d.t < 2.5;
    });

    this.gauge.forEach((g) => { g.visible = false; });
    let gi = 0;
    for (const p of sim.pods.values()) {
      if (!p.alive && p.falling > 1.6) continue;
      const L = this.look.get(p.slot) || { a: Math.atan2(ARENA.cy - p.y, ARENA.cx - p.x), lean: 0 };
      this.look.set(p.slot, L);
      const sp = Math.hypot(p.vx, p.vy), { mx, my } = p.input;
      const want = Math.hypot(mx, my) > 0.25 ? Math.atan2(my, mx) : sp > 60 ? L.a : L.a;
      let da = want - L.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      L.a += da * (1 - Math.exp(-dt * 11));
      L.lean += (Math.max(-1, Math.min(1, da)) * 0.22 - L.lean) * (1 - Math.exp(-dt * 8));
      let x = wx(p.x), z = wz(p.y), y = 0, tumble = 0;
      if (!p.alive) { const t = p.falling; x += p.vx * K * t * 0.7; z += p.vy * K * t * 0.7; y = 1.5 * t - 11 * t * t; tumble = t * 5; }
      this.e.set(L.lean, -L.a, -Math.min(0.12, sp / 6000) + tumble, 'YXZ');
      this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.sc.setScalar(1.12));
      this.cars.forEach((c, i) => c.put(this.m, i === 0 ? p.color : null));
      if (!p.alive) continue;
      this.blobs.put(this.m.makeScale(2.9, 1, 2.9).setPosition(x + 0.1, 0.02, z));
      const dx = Math.cos(L.a), dz = Math.sin(L.a);
      if (p.boostLeft > 0 || sp > 620) for (const s of [-0.3, 0.3]) {
        fx.puff(x - dx * 1.15 - dz * s, 0.5, z - dz * 1.15 + dx * s, -dx * 7, 0.3, -dz * 7, Math.random() < 0.5 ? '#ffb02e' : p.color, 0.95, 0.35);
      }
      if (p.boostLeft > 0) fx.glow(x, 0.5, z, p.color, 5, 0.7);
      // Ring on the floor: full circle when boost is ready.
      const g = this.gauge[gi++];
      if (g) { const f = 1 - p.cooldown / RULES.boostCooldown; g.visible = true; g.position.set(x, 0.03, z); g.rotation.y = -L.a; g.material.color.copy(colorOf(p.color)); g.material.opacity = f >= 1 ? 0.95 : 0.35; g.geometry.setDrawRange(0, Math.max(6, Math.floor(40 * f) * 6)); }
      this.tags.at(p.slot, p.name, p.color, x, 2.25, z);
    }

    this.shake *= Math.exp(-dt * 7);
    const j = () => (Math.random() - 0.5) * this.shake, cam = stage.camera;
    this.camX += ((phase === 'lobby' ? -5.6 : 0) - this.camX) * (1 - Math.exp(-dt * 3));
    const [, cy, cz] = CAMERA.from, sway = Math.sin(now * 0.2) * 0.5, jx = j(), jy = j();
    cam.position.set(this.camX + jx + sway, cy + jy, cz);
    cam.lookAt(this.camX + CAMERA.to[0], CAMERA.to[1], CAMERA.to[2]);
    // The carnival is far below, so it slides less than the platform.
    stage.slide(-this.camX * 0.33 - jx * 0.6 - sway * 0.5, jy * 0.6);
    this.cars.forEach((c) => c.flush()); this.blobs.flush(); this.chunks.flush(); this.tags.flush();
    fx.update(dt, stage);
    stage.render();
  }
}

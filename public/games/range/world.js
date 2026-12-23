// Holo Range in 3D: a rooftop range over a night city. Targets fly on the plane
// z = 0, where 100 screen units are 1 metre, so what you see is exactly what you hit.

import { THREE, Stage3D, Fx, Crowd, paint, slab, tint, merge, rng, colorOf } from '../kit/gfx.js';
import { skyTexture, Towers } from '../kit/scenery.js';
import { TYPES } from './targets.js';

const X = (x) => (x - 960) / 100, Y = (y) => (540 - y) / 100;
const FOV = 34, DIST = 5.4 / Math.tan((FOV / 2) * Math.PI / 180);

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: FOV, far: 500, exposure: 1.1, shadows: false });
    const scene = s.scene;
    scene.fog = new THREE.Fog('#3a1f6e', 45, 210);
    s.environment({
      top: '#2a2a78', side: '#8a3aa0', floor: '#14102c', intensity: 1.15,
      lamps: [['#ffffff', 12, 0.4, 0.8, 0.7, 0.5], ['#ff7ac8', 8, -1, 0.1, 0.4, 0.7], ['#4fe0ff', 8, 1, 0, 0.3, 0.7]],
    });
    const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(4, 8, 12); scene.add(key);
    scene.add(new THREE.HemisphereLight('#b0a8ff', '#4a1a5a', 0.9));
    this.#city();
    this.#targets();
    this.fx = new Fx(scene, 1000);
    this.shots = []; this.shards = [];
    this.beam = Array.from({ length: 14 }, () => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.075, 1, 8, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; scene.add(m); return m;
    });
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    this.kick = 0;
    s.camera.position.set(0, 0, DIST); s.camera.lookAt(0, 0, 0);
    s.renderer.compile(scene, s.camera);
  }

  #city() {
    const scene = this.stage.scene, r = rng(17);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(480, 240), new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, toneMapped: false, map: skyTexture({
      stops: [[0, '#0b0a2c'], [0.45, '#2c1a6a'], [0.78, '#8a2f94'], [1, '#ff7a9a']], sun: [0.5, 0.47, 92, '#ffc0d8', 'rgba(255,140,200,.55)'],
      clouds: '#d070d0', cloudAlpha: 0.45, stars: 520, hills: ['#4a2478'], city: '#22104a', horizon: 0.62, seed: 31,
    }) }));
    sky.position.set(0, 22, -230); sky.renderOrder = -10; scene.add(sky);
    const towers = new Towers(scene, 90, 14, 0.42, 0.26), tones = ['#ffffff', '#ffa8e0', '#9ad8ff', '#c8a8ff', '#ffd0a0'];
    for (let row = 0; row < 4; row++) for (let i = -9; i <= 9; i++) {
      const gap = Math.abs(i) < 2 ? 0.45 : 1, w = 6 + r() * 5;
      towers.put(i * 12 + (r() - 0.5) * 5, -46 - row * 34 - r() * 10, w, (26 + r() * 30 + row * 9) * gap, w, tones[Math.floor(r() * 5)]);
    }
    towers.crowd.mesh.position.y = -28; towers.flush();
    // Neon signs on the blocks.
    const sign = (t, c, w) => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, map: paint(512, 128, (g, W, H) => { g.fillStyle = 'rgba(12,8,30,.88)'; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 26); g.fill(); g.strokeStyle = c; g.lineWidth = 8; g.stroke(); g.font = '800 84px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = c; g.shadowBlur = 24; g.fillStyle = '#fff'; g.fillText(t, W / 2, H / 2 + 8); }) });
    for (const [t, c, x, y, z, ry, w] of [['CHAI 24/7', '#ffb52e', -17, 3.2, -31, 0.35, 9], ['ARCADE', '#39e0ff', 18, 5, -31, -0.35, 9], ['HOTEL ORBIT', '#ff5fc0', -27, 11, -52, 0.3, 14], ['NOODLES', '#7dff8a', 30, -1.5, -40, -0.4, 10]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), sign(t, c)); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
    }
    // Flying traffic between the towers.
    this.lanes = Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * 120, y: -9 + r() * 14, z: -34 - Math.floor(r() * 3) * 34 + 14, v: (6 + r() * 8) * (r() < 0.5 ? -1 : 1), c: r() < 0.5 ? '#ffd9a0' : '#ff4a6a' }));
    // The roof edge we shoot from.
    const deck = new THREE.Mesh(slab(40, 1, 6, 0.2), new THREE.MeshStandardMaterial({ color: '#3a3460', roughness: 0.4, metalness: 0.5 })); deck.position.set(0, -6.25, 0.5); scene.add(deck);
    for (const [y, c] of [[-4.98, '#ff4fb8'], [-5.2, '#39e0ff']]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(40, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); rail.position.set(0, y, 3.4); scene.add(rail); }
  }

  #targets() {
    const scene = this.stage.scene, metal = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.45, ...o });
    const cyl = (r, h, z, c, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, h, 40); g.rotateX(Math.PI / 2); g.translate(0, 0, z); return tint(g, c); };
    // Bullseye on a hover rig (radius 0.46).
    const disc = [cyl(0.5, 0.1, 0, '#1d2a4a'), cyl(0.46, 0.1, 0.02, '#f6fbff'), cyl(0.36, 0.1, 0.035, '#18b8f0'), cyl(0.25, 0.1, 0.05, '#f6fbff'), cyl(0.14, 0.1, 0.065, '#ff3f70')];
    for (const x of [-1, 1]) { const pod = new THREE.CapsuleGeometry(0.09, 0.22, 6, 12); pod.translate(x * 0.58, 0, 0); disc.push(tint(pod, '#ffb52e')); }
    // Drone: rounded shell, eye, four arms with guards.
    const shell = new THREE.SphereGeometry(0.27, 24, 16); shell.scale(1.15, 0.72, 1);
    const drone = [tint(shell, '#3ecf6a')];
    const eye = new THREE.SphereGeometry(0.13, 16, 12); eye.translate(0, -0.02, 0.2); drone.push(tint(eye, '#0c1020'));
    const lens = new THREE.SphereGeometry(0.055, 12, 8); lens.translate(0.02, 0, 0.32); drone.push(tint(lens, '#ff4a5a'));
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const arm = slab(0.34, 0.05, 0.07, 0.02); arm.rotateY(-x * z * 0.5); arm.translate(x * 0.32, 0.05, z * 0.16); drone.push(tint(arm, '#d8e4e0'));
      const ring = new THREE.TorusGeometry(0.17, 0.025, 8, 24); ring.rotateX(Math.PI / 2 - 0.35); ring.translate(x * 0.46, 0.13, z * 0.22); drone.push(tint(ring, '#1a2a30'));
    }
    const rotor = []; for (const a of [0, Math.PI / 2]) { const b = slab(0.3, 0.012, 0.035, 0.005); b.rotateY(a); rotor.push(tint(b, '#f0fff6')); }
    // Jet: fuselage, wings, tail, intakes. Nose along +x.
    const fus = new THREE.ConeGeometry(0.13, 0.95, 18); fus.rotateZ(-Math.PI / 2); fus.scale(1, 0.85, 1); fus.translate(0.08, 0, 0);
    const jet = [tint(fus, '#ffc62e')];
    const can = new THREE.SphereGeometry(0.1, 14, 10); can.scale(1.9, 0.8, 0.7); can.translate(0.1, 0.08, 0); jet.push(tint(can, '#101528'));
    const wing = (pts, y, c) => { const sh = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? sh.lineTo(a, b) : sh.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }); return tint(g, c); };
    for (const k of [-1, 1]) { const w = wing([[0.14, 0], [-0.34, 0.52 * k], [-0.46, 0.52 * k], [-0.38, 0]], 0, '#ff8a1f'); w.rotateX(Math.PI / 2 - 0.55); jet.push(w); }
    const fin = wing([[-0.18, 0.05], [-0.46, 0.36], [-0.52, 0.36], [-0.42, 0.05]], 0, '#ff8a1f'); fin.translate(0, 0, -0.015); jet.push(fin);
    const noz = new THREE.CylinderGeometry(0.1, 0.12, 0.12, 16); noz.rotateZ(Math.PI / 2); noz.translate(-0.44, 0, 0); jet.push(tint(noz, '#2a2a3a'));
    // Orb: cut gem in a gold cage. Decoy: spiked red mine with a warning face.
    const gem = new THREE.IcosahedronGeometry(0.24, 0);
    const cage = []; for (let i = 0; i < 3; i++) { const t = new THREE.TorusGeometry(0.33, 0.022, 8, 36); t.rotateY((i / 3) * Math.PI); t.rotateZ(i); cage.push(tint(t, '#ffd268')); }
    const mine = [tint(new THREE.SphereGeometry(0.34, 24, 18), '#c81a34')];
    for (let i = 0; i < 14; i++) { const p = new THREE.ConeGeometry(0.06, 0.18, 10), y = 1 - (i + 0.5) / 7, a = i * 2.4, k = Math.sqrt(1 - y * y); p.translate(0, 0.41, 0); p.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * k, y, Math.sin(a) * k))); mine.push(tint(p, '#3a0c18')); }
    const cross = []; for (const a of [-1, 1]) { const b = slab(0.42, 0.1, 0.06, 0.03); b.translate(0, -0.05, 0); b.rotateZ(a * Math.PI / 4); b.translate(0, 0, 0.33); cross.push(tint(b, '#fff2f2')); }

    this.kinds = {
      disc: new Crowd(scene, merge(disc), metal({ metalness: 0.1 }), 20),
      drone: new Crowd(scene, merge(drone), metal(), 20), rotor: new Crowd(scene, merge(rotor), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7 }), 80),
      jet: new Crowd(scene, merge(jet), metal(), 12),
      orb: new Crowd(scene, gem, new THREE.MeshStandardMaterial({ color: '#ff5fd0', emissive: '#b0208a', emissiveIntensity: 0.7, roughness: 0.08, metalness: 0.2, flatShading: true }), 8),
      cage: new Crowd(scene, merge(cage), metal({ metalness: 0.9, roughness: 0.2 }), 8),
      decoy: new Crowd(scene, merge(mine), metal({ metalness: 0.2 }), 12), cross: new Crowd(scene, merge(cross), new THREE.MeshBasicMaterial({ vertexColors: true }), 12),
      shard: new Crowd(scene, new THREE.TetrahedronGeometry(0.13), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.3 }), 140, { colors: true }),
    };
  }

  /** A shot from below the screen to (x, y) in the shooter's color. */
  shoot(x, y, color, lane) {
    const m = this.beam.find((b) => !b.visible) || this.beam[0];
    const from = this.v.set(lane * 1.1, -5.6, 7).clone(), to = new THREE.Vector3(X(x), Y(y), 0), d = to.clone().sub(from);
    m.position.copy(from); m.quaternion.setFromUnitVectors(this.up, d.clone().normalize()); m.scale.set(1, d.length(), 1);
    m.material.color.copy(colorOf(color)).lerp(colorOf('#ffffff'), 0.35);
    m.visible = true; m.userData.t = 0.13;
    this.kick = Math.min(0.09, this.kick + 0.03);
  }
  miss(x, y) { this.fx.burst(X(x), Y(y), 0, '#d8e4ff', 8, { speed: 3, size: 0.16, life: 0.3 }); }
  shatter(t) {
    const c = TYPES[t.type].color, x = X(t.x), y = Y(t.y);
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.283, s = 2 + Math.random() * 5; this.shards.push({ x, y, z: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 1.5, vz: Math.random() * 5, t: 0, w: Math.random() * 12, c: i % 3 ? c : '#ffffff', s: 0.5 + Math.random() }); }
    this.fx.burst(x, y, 0.1, c, 34, { speed: 7, size: 0.3, life: 0.7, gravity: 5 });
    this.fx.burst(x, y, 0.1, '#fff4d0', 10, { speed: 2, size: 1.3, life: 0.25, gravity: 0 });
    this.fx.ring(x, y, 0.1, c, 1.5, 0.35, 'camera');
    if (t.type === 'decoy') this.kick = 0.25;
  }

  #put(kind, x, y, z, rx, ry, rz, s, color) {
    this.e.set(rx, ry, rz); this.kinds[kind].put(this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.sc.setScalar(s)), color);
  }

  draw(targets, dt, now) {
    const { fx } = this;
    for (const t of targets) {
      const x = X(t.x), y = Y(t.y), s = Math.max(0.01, Math.min(1, t.age * 6, (t.life - t.age) * 4));
      const wob = Math.sin(now * 2 + t.seed);
      switch (t.type) {
        case 'disc': this.#put('disc', x, y, 0, wob * 0.18, Math.cos(now * 1.7 + t.seed) * 0.35, 0, s); fx.glow(x - 0.58 * s, y - 0.2, 0, '#5ad8ff', 0.7, 0.6); fx.glow(x + 0.58 * s, y - 0.2, 0, '#5ad8ff', 0.7, 0.6); break;
        case 'drone': {
          this.#put('drone', x, y, 0, 0.3, Math.sin(now + t.seed) * 0.4, -Math.sign(t.vx) * 0.2, s * 1.05);
          for (const a of [-1, 1]) for (const b of [-1, 1]) this.#put('rotor', x + a * 0.48 * s, y + 0.17 * s - b * 0.05, b * 0.22, 0.35, now * 40 + a, 0, s);
          fx.glow(x, y - 0.05, 0.35, '#ff4a5a', 0.5, 0.8); break;
        }
        case 'jet': {
          const a = Math.atan2(-t.vy, t.vx), dx = Math.cos(a), dy = Math.sin(a);
          this.e.set(Math.sin(now * 3 + t.seed) * 0.35 + 0.35, 0, a, 'ZXY'); this.kinds.jet.put(this.m.compose(this.v.set(x, y, 0), this.q.setFromEuler(this.e), this.sc.setScalar(s * 1.05))); this.e.order = 'XYZ';
          fx.glow(x - dx * 0.55, y - dy * 0.55, 0, '#ff9a2e', 1.1, 1); fx.puff(x - dx * 0.6, y - dy * 0.6, 0, -dx * 2, -dy * 2, 0, Math.random() < 0.5 ? '#ff7a2e' : '#ffd23f', 0.42, 0.4); break;
        }
        case 'orb': this.#put('orb', x, y, 0, now * 1.4, now * 2, 0, s * (1 + Math.sin(now * 9) * 0.06)); this.#put('cage', x, y, 0, now, now * 0.7, now * 0.5, s); fx.glow(x, y, 0, '#ff6ad8', 1.9, 0.7); break;
        case 'decoy': this.#put('decoy', x, y, 0, wob * 0.15, wob * 0.3, 0, s); this.#put('cross', x, y, 0.02, wob * 0.15, wob * 0.3, 0, s); fx.glow(x, y, -0.3, '#ff2a44', 1.9 + Math.sin(now * 8) * 0.4, 0.6); break;
      }
    }
    this.shards = this.shards.filter((p) => {
      p.t += dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.t < 0.9) this.#put('shard', p.x, p.y, p.z, p.w * p.t, p.w * p.t * 1.3, 0, p.s * (1 - p.t / 0.9), p.c);
      return p.t < 0.9;
    });
    for (const b of this.beam) if (b.visible) { b.userData.t -= dt; b.material.opacity = Math.max(0, b.userData.t / 0.13); b.visible = b.userData.t > 0; }
    for (const c of this.lanes) { c.x += c.v * dt; if (Math.abs(c.x) > 62) c.x = -Math.sign(c.v) * 62; fx.glow(c.x, c.y, c.z, c.c, 0.8, 0.8); fx.glow(c.x - c.v * 0.05, c.y, c.z, c.c, 0.6, 0.4); }
    for (const k in this.kinds) this.kinds[k].flush();
    this.kick *= Math.exp(-dt * 12);
    const cam = this.stage.camera;
    cam.position.set((Math.random() - 0.5) * this.kick, (Math.random() - 0.5) * this.kick, DIST);
    fx.update(dt, this.stage);
    this.stage.render();
  }
}

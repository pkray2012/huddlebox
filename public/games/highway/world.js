// Highway Rush in 3D: a coastal highway at sunset, seen from a chase camera.
// Reads the simulation and draws it; it never changes the rules.
//
// Simulation x (how far up the road) becomes -z, simulation y (lane) becomes x.

import { THREE, Stage3D, Fx, Tags, Crowd, paint, makeNoise, slab, tint, merge, rng, contactShadow } from '../kit/gfx.js';
import { Fleet } from '../kit/cars.js';
import { skyTexture, Sky, palmGeo, lampGeo, Towers } from '../kit/scenery.js';
import { RULES } from './sim.js';

const M = 0.045;                       // metres per simulation pixel, along the road
const LANE = 3.7;                      // lane width in metres
const ROAD = RULES.lanes * LANE;
const LOOP = 240;                      // scenery repeats after this many metres
const FAR = 250;
const zOf = (x) => -x * M;
const xOf = (y) => ((y - RULES.top) / RULES.laneH - RULES.lanes / 2) * LANE;
const HAZE = '#f08a78';

const TRAFFIC_PAINT = ['#d8dbe2', '#8a1f2d', '#2c5f8a', '#d99a2b'];

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: 50, far: 700, exposure: 1.05 });
    const scene = s.scene;
    scene.fog = new THREE.Fog(HAZE, 70, FAR);
    s.environment({
      top: '#5a4a9a', side: '#ff9a70', floor: '#3a2034', intensity: 0.85,
      lamps: [['#ffd0a0', 14, -0.15, 0.2, -1, 0.6], ['#ffffff', 5, 0.3, 1, 0.35, 0.5], ['#c8b8ff', 3.5, -0.6, 0.5, 1, 0.8]],
    });
    this.sun = s.keyLight('#ffbe8a', 2.6, [-16, 30, -26], 26, [0, 0, -18]);
    scene.add(new THREE.HemisphereLight('#c9b0ff', '#5a3040', 0.7));

    this.sky = new Sky(scene, skyTexture({
      stops: [[0, '#2b2466'], [0.35, '#7a3f95'], [0.62, '#e0607f'], [0.84, '#ff9a6b'], [1, '#ffd08a']],
      sun: [0.46, 0.55, 58, '#ffe9a8', 'rgba(255,214,130,.85)'], hills: ['#a8567c', '#6f3a68'], city: '#4a2a58', stars: 60,
    }), { dist: 520, width: 1150 });

    this.#ground();
    this.fx = new Fx(scene, 900);
    this.tags = new Tags(s, { px: 36 });
    this.players = new Fleet(scene, 'coupe', 8);
    this.traffic = { sedan: new Fleet(scene, 'sedan', 14), van: new Fleet(scene, 'van', 10), truck: new Fleet(scene, 'truck', 8, { flake: 0.05 }) };
    this.police = new Fleet(scene, 'police', 3);
    this.#pickups();

    this.blobs = new Crowd(scene, contactShadow(1).geometry.rotateX(-Math.PI / 2).translate(0, 0.02, 0), contactShadow(1).material, 44);
    this.shieldMesh = new Crowd(scene, new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: '#39f0ff', emissive: '#1690c0', transparent: true, opacity: 0.26, roughness: 0.1, depthWrite: false }), 8);
    this.cam = { back: 11, up: 6, x: 0, z: zOf(880), look: 14, fov: 50 };
    this.shake = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
    this.wrecks = [];
    s.renderer.compile(scene, s.camera);
  }

  // ---- Building the place ---------------------------------------------------------

  #ground() {
    const scene = this.stage.scene, r = rng(11);
    // Road: worn asphalt with painted lanes. The texture scrolls, the mesh stays put.
    const noise = makeNoise(9);
    const tile = 24; // metres of road per texture repeat
    this.roadTex = paint(1024, 1024, (g, w, h) => {
      const img = g.createImageData(256, 256);
      for (let i = 0; i < 256 * 256; i++) {
        const x = i % 256, y = (i / 256) | 0, wheel = Math.abs(Math.sin((x / 256) * RULES.lanes * Math.PI * 2)) * 7;
        const v = 47 + noise(x / 4, y / 4) * 8 + (r() - 0.5) * 11 - wheel + noise.fbm(x / 32, y / 32, 3) * 10;
        img.data.set([v, v * 0.96, v * 1.12, 255], i * 4);
      }
      const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').putImageData(img, 0, 0);
      g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
      const shoulder = 1.3 / (ROAD + 2.6), lane = (1 - shoulder * 2) / RULES.lanes;
      g.fillStyle = '#fff3dc';
      for (let l = 1; l < RULES.lanes; l++) for (let k = 0; k < 2; k++) g.fillRect(w * (shoulder + lane * l) - 4, h * (k * 0.5 + 0.1), 8, h * 0.2);
      g.fillStyle = '#ffc13b';
      g.fillRect(w * shoulder - 7, 0, 9, h); g.fillRect(w * (1 - shoulder) - 2, 0, 9, h);
    }, { repeat: [1, 340 / tile] });
    this.tile = tile;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD + 2.6, 340), new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.42, metalness: 0.15 }));
    road.rotation.x = -Math.PI / 2; road.position.z = -125; road.receiveShadow = true;
    scene.add(road);

    // Verges, beach and sea on the left, city ground on the right.
    const flat = (color, w, x, y, rough = 1) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 600), rough < 1 ? new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.3 }) : new THREE.MeshLambertMaterial({ color }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, -220); scene.add(m); return m;
    };
    flat('#c98a66', 26, -ROAD / 2 - 13, -0.12);
    this.sea = flat('#3f4f8f', 400, -ROAD / 2 - 215, -0.4, 0.16);
    flat('#5b4058', 300, ROAD / 2 + 150, -0.12);
    this.sea.material.normalMap = paint(256, 256, (g, w, h) => {
      const n = makeNoise(3, 16), img = g.createImageData(w, h), H = (x, y) => n.fbm(x / 16, y / 16, 3);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
        img.data.set([128 + (H(x + 1, y) - H(x - 1, y)) * 420, 128 + (H(x, y + 1) - H(x, y - 1)) * 420, 235, 255], i);
      }
      g.putImageData(img, 0, 0);
    }, { srgb: false, repeat: [40, 60] });

    // Barriers: concrete base with a glowing rail.
    for (const [x, col] of [[-ROAD / 2 - 1.5, '#ff5fa8'], [ROAD / 2 + 1.5, '#4fd8ff']]) {
      const base = new THREE.Mesh(slab(0.45, 0.75, 400, 0.12), new THREE.MeshLambertMaterial({ color: '#a58d99' }));
      base.position.set(x, -0.05, -170); scene.add(base);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 400), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
      rail.position.set(x, 0.82, -170); scene.add(rail);
    }

    const veg = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.palms = new Crowd(scene, palmGeo(3), veg, 34, { shadow: true });
    this.lamps = new Crowd(scene, lampGeo(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#554433' }), 24);
    this.towers = new Towers(scene, 60, 5, 0.8);
    this.board = new Crowd(scene, this.#billboardGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }), 2);
    this.signs = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 3.1), new THREE.MeshBasicMaterial({ map: this.#signTexture(), toneMapped: false }));
    scene.add(this.signs);

    // Fixed layout along the loop.
    this.layout = { palms: [], towers: [] };
    for (let i = 0; i < 17; i++) this.layout.palms.push({ d: (i / 17) * LOOP + r() * 4, x: -ROAD / 2 - 5 - r() * 7, s: 0.9 + r() * 0.5, a: r() * 6.28 });
    for (let i = 0; i < 9; i++) this.layout.palms.push({ d: (i / 9) * LOOP + r() * 8, x: ROAD / 2 + 4.6, s: 0.85 + r() * 0.3, a: r() * 6.28 });
    const tones = ['#ffffff', '#ffc9b8', '#c9c0ff', '#ffd9a8', '#a8d8ff'];
    for (let row = 0; row < 3; row++) for (let d = 0; d < LOOP;) {
      const w = 9 + r() * 8;
      this.layout.towers.push({ d: d + w / 2, x: ROAD / 2 + 21 + row * 17 + r() * 4, w, h: 11 + r() * 16 + row * 13 + (r() < 0.15 ? 22 : 0), t: tones[Math.floor(r() * tones.length)] });
      d += w + 2 + r() * 7 + row * 4;
    }
  }

  /** Roadside billboard legs and frame. The panel itself is a separate lit plane. */
  #billboardGeo() {
    const parts = [];
    for (const x of [-3.4, 3.4]) { const p = slab(0.35, 4.2, 0.35, 0.08); p.translate(x, 0, 0); parts.push(tint(p, '#5a5468')); }
    const f = slab(11.4, 3.7, 0.35, 0.15); f.translate(0, 3.9, 0); parts.push(tint(f, '#3a3448'));
    return merge(parts);
  }

  #signTexture() {
    return paint(1024, 294, (g, w, h) => {
      const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#ff3f81'); bg.addColorStop(1, '#ff9a3d');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < 9; i++) { g.save(); g.translate(i * 140 - 40, 0); g.transform(1, 0, -0.5, 1, 0, 0); g.fillRect(0, 0, 60, h); g.restore(); }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 150px "Baloo 2"'; g.fillText('Sunset Coast', w / 2, 128);
      g.font = '600 54px Outfit'; g.fillText('Keep your foot down', w / 2, 232);
    }, { mips: true });
  }

  #pickups() {
    const scene = this.stage.scene;
    const bolt = new THREE.Shape();
    [[0.16, 0.95], [-0.55, -0.12], [-0.05, -0.12], [-0.2, -0.95], [0.55, 0.16], [0.05, 0.16]].forEach(([x, y], i) => (i ? bolt.lineTo(x, y) : bolt.moveTo(x, y)));
    const g = new THREE.ExtrudeGeometry(bolt, { depth: 0.22, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3 });
    g.translate(0, 0, -0.11);
    const gold = new THREE.MeshStandardMaterial({ color: '#ffc21f', emissive: '#c26a00', emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.2 });
    this.bolts = new Crowd(scene, g, gold, 14);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.95); sh.quadraticCurveTo(0.45, 0.72, 0.8, 0.7); sh.quadraticCurveTo(0.85, -0.45, 0, -0.95); sh.quadraticCurveTo(-0.85, -0.45, -0.8, 0.7); sh.quadraticCurveTo(-0.45, 0.72, 0, 0.95);
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 });
    sg.translate(0, 0, -0.1);
    this.shields = new Crowd(scene, sg, new THREE.MeshStandardMaterial({ color: '#2fd4ff', emissive: '#0878c0', emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.18 }), 8);
  }

  // ---- Effects ------------------------------------------------------------------------

  crash(x, y) {
    this.fx.burst(xOf(y), 0.8, zOf(x), '#ffd27a', 34, { speed: 13, size: 0.34, life: 0.8, gravity: 14 });
    this.fx.burst(xOf(y), 0.8, zOf(x), '#ff6a2a', 18, { speed: 6, size: 1.1, life: 0.5, gravity: 0 });
    this.fx.ring(xOf(y), 0.15, zOf(x), '#ffb060', 4.5, 0.4);
    this.shake = Math.max(this.shake, 0.55);
  }
  sparks(x, y) { this.fx.burst(xOf(y), 0.7, zOf(x), '#fff0c0', 16, { speed: 8, size: 0.24, life: 0.4, gravity: 12 }); this.shake = Math.max(this.shake, 0.15); }
  ring(x, y, color) { this.fx.ring(xOf(y), 0.2, zOf(x), color, 4, 0.5); this.fx.burst(xOf(y), 1, zOf(x), color, 14, { speed: 6, gravity: -2 }); }
  wreck(x, y, color) {
    this.crash(x, y);
    this.fx.burst(xOf(y), 1, zOf(x), color, 40, { speed: 12, size: 0.5, life: 1.1 });
    this.wrecks.push({ x: xOf(y), z: zOf(x), color, t: 0, spin: Math.random() < 0.5 ? -1 : 1 });
    this.shake = Math.max(this.shake, 0.8);
  }
  clear() { this.fx.clear(); this.wrecks.length = 0; }

  // ---- Every frame ----------------------------------------------------------------------

  #at(x, y, z, yaw = 0, roll = 0, s = 1, pitch = 0) {
    this.e.set(pitch, yaw, roll, 'YXZ'); this.q.setFromEuler(this.e);
    return this.m.compose(this.v.set(x, y, z), this.q, this.one.setScalar(s));
  }

  draw(sim, dt, now, phase) {
    const { fx, stage } = this;
    const run = sim.scroll * M;
    this.roadTex.offset.y = (run / this.tile) % 1;
    this.sea.material.normalMap.offset.set(now * 0.02, ((run / 10) % 1) + now * 0.03);
    this.#camera(sim, dt, phase);
    this.#scenery(run);

    for (const t of sim.traffic) {
      const x = xOf(t.y), z = zOf(t.x + t.len / 2);
      if (z < -FAR - 5) continue;
      const kind = t.kind === 'truck' ? 'truck' : t.hue === 3 ? 'van' : 'sedan';
      this.traffic[kind].put(this.#at(x, 0, z), kind === 'truck' ? ['#e9e4ea', '#e8c9b0', '#c7d6e6', '#d9d0f0'][t.hue] : TRAFFIC_PAINT[t.hue]);
      this.#blob(x, z, kind === 'truck' ? 3.6 : 2.9, kind === 'truck' ? 11 : 6.2);
      const tail = z + this.traffic[kind].length / 2 + 0.1;
      fx.glow(x - 0.6, 0.85, tail, '#ff2038', 1.3, 0.5); fx.glow(x + 0.6, 0.85, tail, '#ff2038', 1.3, 0.5);
    }

    for (const p of sim.pickups) {
      const x = xOf(p.y), z = zOf(p.x), y = 1.25 + Math.sin(now * 4 + p.x) * 0.15;
      (p.kind === 'shield' ? this.shields : this.bolts).put(this.#at(x, y, z, now * 2.4));
      fx.glow(x, y, z, p.kind === 'shield' ? '#39c8ff' : '#ffb52e', 3.6, 0.5);
    }

    for (const c of sim.cars.values()) if (!c.out) this.#car(c, sim, now, dt, phase);
    this.wrecks = this.wrecks.filter((w) => {
      w.t += dt; w.z += (sim.speed * M * 0.75) * dt;
      this.players.put(this.#at(w.x, Math.abs(Math.sin(w.t * 5)) * Math.max(0, 1.1 - w.t), w.z, w.spin * w.t * 7), w.color);
      fx.puff(w.x, 1, w.z, 0, 2, 0, '#6a5a60', 2.6, 0.8);
      return w.t < 2;
    });

    // The chase: three patrol cars sit where the road runs out.
    if (phase === 'race') for (let i = 0; i < 3; i++) {
      const x = (i - 1) * LANE * 2 + Math.sin(now * 0.9 + i * 2) * 0.8, z = zOf(-70) + Math.sin(now * 1.3 + i) * 0.8 + (i === 1 ? -0.8 : 0.6);
      this.police.put(this.#at(x, 0, z, Math.sin(now * 1.1 + i * 2) * 0.03), i === 1 ? '#f4f6fa' : '#1b2436');
      this.#blob(x, z, 2.9, 6.2);
      const on = Math.sin(now * 16 + i * 2) > 0;
      fx.glow(x - 0.4, 1.55, z + 0.3, '#ff1838', on ? 5 : 1, 0.9); fx.glow(x + 0.4, 1.55, z + 0.3, '#2a62ff', on ? 1 : 5, 0.9);
    }

    this.players.flush(); this.police.flush(); this.blobs.flush(); this.bolts.flush(); this.shields.flush(); this.shieldMesh.flush();
    for (const k in this.traffic) this.traffic[k].flush();
    this.tags.flush();
    fx.update(dt, stage);
    stage.render();
  }

  #blob(x, z, w, d) { this.v.set(x, 0, z); this.m.makeScale(w, 1, d).setPosition(x, 0.02, z); this.blobs.put(this.m); }

  #car(c, sim, now, dt, phase) {
    const { fx } = this;
    const x = xOf(c.y), z = zOf(c.x);
    const spin = c.stun > 0 ? Math.sin((1 - c.stun / RULES.stun) * Math.PI) * 0.7 * Math.sin(now * 14) : 0;
    const hide = c.ghost > 0 && c.stun === 0 && Math.floor(now * 12) % 2;
    const boost = phase === 'race' && c.nitroOn && c.nitro > 0 && c.stun === 0;
    if (!hide) this.players.put(this.#at(x, 0, z, -c.tilt * 0.3 + spin, c.tilt * 0.07, 1, boost ? 0.018 : 0), c.color);
    this.#blob(x, z, 2.9, 6);
    const tail = z + 2.35;
    for (const s of [-0.5, 0.5]) {
      fx.glow(x + s * 1.2, 0.84, tail, '#ff2a40', 1.5, 0.55);
      fx.glow(x + s * 1.1, 0.5, z - 3.4, '#fff0c8', 2, 0.16);
      if (boost) {
        fx.glow(x + s, 0.34, tail + 0.3, '#7fd8ff', 2.4 + Math.random(), 0.9);
        fx.puff(x + s, 0.36, tail + 0.2, (Math.random() - 0.5), 0.2, 13 + Math.random() * 9, Math.random() < 0.6 ? '#3fa8ff' : '#c08bff', 0.95, 0.26);
      }
    }
    if (c.stun > 0) fx.puff(x + (Math.random() - 0.5), 0.4, tail - 0.5, 0, 1.2, 6, '#7a7078', 2, 0.6);
    if (c.shield) this.shieldMesh.put(this.#at(x, 0.7, z, 0, 0, 1).scale(this.v.set(1.6, 1.25, 2.9)));
    this.tags.at(c.slot, c.name, c.color, x, 2.0, z);
  }

  #camera(sim, dt, phase) {
    const C = this.cam, cam = this.stage.camera, cars = sim.alive;
    let rear = 700, front = 1000, side = 0, boost = 0;
    if (cars.length) {
      rear = Math.min(...cars.map((c) => c.x)); front = Math.max(...cars.map((c) => c.x));
      side = cars.reduce((s, c) => s + xOf(c.y), 0) / cars.length;
      boost = cars.some((c) => c.nitroOn && c.nitro > 0) ? 1 : 0;
    }
    const spread = (front - rear) * M;
    const lobby = phase === 'lobby';
    const k = 1 - Math.exp(-dt * 3.2);
    const ease = (key, to, r = k) => { C[key] += (to - C[key]) * r; };
    ease('z', zOf(Math.max(rear, 60)), 1 - Math.exp(-dt * 5));
    ease('back', 12.5 + spread * 0.1);
    ease('up', 5.8 + spread * 0.22);
    ease('look', 13 + spread * 0.55);
    ease('x', lobby ? -4 : side * 0.3);
    ease('fov', 50 + boost * 5 + (sim.speed - RULES.startSpeed) * 0.006);
    this.shake *= Math.exp(-dt * 7);
    const j = this.shake, r = () => (Math.random() - 0.5) * j;
    cam.fov = C.fov; cam.updateProjectionMatrix();
    cam.position.set(C.x + r(), C.up + r(), C.z + C.back);
    cam.lookAt(C.x * 0.8 + (lobby ? -2 : 0), 0.6, C.z - C.look);
    this.sky.follow(cam, -6);
    // The sun's shadow box travels with the pack.
    this.sun.position.set(-16 + C.x, 30, C.z - 40); this.sun.target.position.set(C.x, 0, C.z - 14); this.sun.target.updateMatrixWorld();
  }

  #scenery(run) {
    const near = this.stage.camera.position.z + 4;
    // Position of something `d` metres along the loop, wrapped so it's always ahead of the camera.
    const wrap = (d) => { let z = (run - d) % LOOP; if (z < 0) z += LOOP; return near - LOOP + z; };
    for (const p of this.layout.palms) this.palms.put(this.#at(p.x, -0.1, wrap(p.d), p.a, 0, p.s));
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
      const x = s * (ROAD / 2 + 2.2), z = wrap(i * 30 + (s > 0 ? 15 : 0));
      this.lamps.put(this.#at(x, 0, z, s > 0 ? Math.PI : 0));
      if (z > -190) this.fx.glow(x - s * 2.4, 7.7, z, '#ffd9a0', 3.4, 0.55);
    }
    for (const t of this.layout.towers) this.towers.put(t.x, wrap(t.d), t.w, t.h, t.w, t.t);
    const bx = ROAD / 2 + 8.5, bz = wrap(100);
    this.board.put(this.#at(bx, 0, bz, -0.22));
    this.signs.position.set(bx - 0.045, 5.75, bz + 0.2); this.signs.rotation.y = -0.22;
    this.palms.flush(); this.lamps.flush(); this.towers.flush(); this.board.flush();
  }
}

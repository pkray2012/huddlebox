// Drag Duel in 3D: a floodlit night strip, filmed from a camera car beside the track.
// Distance down the strip becomes -z; lanes are spread along x.

import { THREE, Stage3D, Fx, Tags, Crowd, paint, makeNoise, slab, tint, merge, rng, contactShadow, lightPool } from '../kit/gfx.js';
import { Fleet } from '../kit/cars.js';
import { skyTexture, Towers } from '../kit/scenery.js';
import { DRAG } from './engine.js';

const LANE = 3.9;
const L = DRAG.length;

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: 38, far: 900, exposure: 1.1 });
    const scene = s.scene;
    scene.fog = new THREE.Fog('#1a1440', 90, 420);
    s.environment({
      top: '#1c1a4a', side: '#4a2a6a', floor: '#0c0a18', intensity: 1.0,
      lamps: [['#ffffff', 16, 0.5, 0.8, 0.3, 0.45], ['#ffffff', 12, -0.6, 0.7, -0.3, 0.4], ['#ff4fa8', 3, -1, 0.16, 0.2, 0.7], ['#38c8ff', 7, 1, 0.2, -0.4, 0.7]],
    });
    this.key = s.keyLight('#e8ecff', 2.4, [14, 26, 10], 26);
    scene.add(new THREE.HemisphereLight('#8a90ff', '#2a1838', 0.8));
    this.#strip();
    this.#venue();
    this.fx = new Fx(scene, 1000);
    this.tags = new Tags(s, { px: 34 });
    this.cars = new Fleet(scene, 'coupe', 9, { flake: 0.45 });
    const c = contactShadow(1); c.geometry.rotateX(-Math.PI / 2);
    this.blobs = new Crowd(scene, c.geometry, c.material, 9);
    this.cam = { z: 6, dist: 15, side: 13 };
    this.shake = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
    s.renderer.compile(scene, s.camera);
  }

  #strip() {
    const scene = this.stage.scene, r = rng(5), n = makeNoise(6);
    const W = this.width = LANE * 8 + 4;
    this.asphalt = paint(1024, 1024, (g, w, h) => {
      const img = g.createImageData(256, 256);
      for (let i = 0; i < 65536; i++) {
        const x = i % 256, y = i >> 8, groove = Math.pow(Math.abs(Math.sin(((x / 256) * W - 2) / LANE * Math.PI * 2 + Math.PI / 2)), 6) * 16;
        const v = 46 + n(x / 3, y / 5) * 9 + (r() - 0.5) * 9 + n.fbm(x / 40, y / 60, 3) * 12 - groove;
        img.data.set([v, v, v * 1.2, 255], i * 4);
      }
      const c = document.createElement('canvas'); c.width = c.height = 256; c.getContext('2d').putImageData(img, 0, 0);
      g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h);
      g.fillStyle = '#f4f0ff';
      for (let l = 0; l <= 8; l++) g.fillRect(((2 + l * LANE) / W) * w - 2, 0, 4, h);
    }, { repeat: [1, (L + 160) / 26] });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(W, L + 160), new THREE.MeshStandardMaterial({ map: this.asphalt, roughness: 0.5, metalness: 0.1 }));
    road.rotation.x = -Math.PI / 2; road.position.z = -L / 2 - 30; road.receiveShadow = true;
    scene.add(road);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 1200), new THREE.MeshLambertMaterial({ color: '#1d1a38' }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.08, -300); scene.add(ground);

    // Start line, finish line and distance numbers painted on the track.
    const check = new THREE.Mesh(new THREE.PlaneGeometry(W, 4), new THREE.MeshStandardMaterial({ roughness: 0.4, map: paint(1024, 128, (g, w, h) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 32; x++) { g.fillStyle = (x + y) % 2 ? '#f6f6ff' : '#0d0c18'; g.fillRect(x * 32, y * 32, 32, 32); }
    }) }));
    check.rotation.x = -Math.PI / 2; check.position.set(0, 0.012, -L - 2); scene.add(check);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.5), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.012, -2.4); scene.add(line);
    for (const m of [100, 200, 300]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, map: paint(512, 204, (g, w, h) => { g.fillStyle = '#ffffff'; g.font = '800 190px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${m} m`, w / 2, h / 2 + 12); }) }));
      t.rotation.set(-Math.PI / 2, 0, Math.PI / 2); t.position.set(W / 2 - 3.6, 0.015, -m); scene.add(t);
    }

    // Walls with light strips.
    for (const [side, col] of [[-1, '#ff3f9a'], [1, '#2fc8ff']]) {
      const wall = new THREE.Mesh(slab(0.4, side < 0 ? 1.2 : 0.45, L + 160, 0.1), new THREE.MeshLambertMaterial({ color: '#4a456e' }));
      wall.position.set(side * (W / 2 + 0.3), 0, -L / 2 - 30); scene.add(wall);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, L + 160), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
      neon.position.set(side * (W / 2 + 0.08), side < 0 ? 1.0 : 0.4, -L / 2 - 30); scene.add(neon);
      const spill = lightPool(col, 6, L + 160, 0.2); spill.position.set(side * (W / 2 - 1), 0.02, -L / 2 - 30); scene.add(spill);
    }
  }

  #venue() {
    const scene = this.stage.scene, W = this.width, r = rng(9);
    // Sky behind the far side of the track (the camera looks across towards -x).
    const sky = new THREE.Mesh(new THREE.CylinderGeometry(560, 560, 420, 40, 1, true, Math.PI * 0.75, Math.PI * 1.2), new THREE.MeshBasicMaterial({
      side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false,
      map: skyTexture({ stops: [[0, '#070818'], [0.5, '#1c1650'], [0.8, '#5a2a86'], [1, '#c24a92']], clouds: '#b060c8', cloudAlpha: 0.4, stars: 420, hills: ['#3a2368', '#251848'], city: '#130e2a', horizon: 0.6, seed: 12 }),
    }));
    sky.position.set(0, 38, -200); sky.renderOrder = -10; scene.add(sky);

    // Grandstand: stepped rows with a painted crowd.
    const crowdTex = paint(1024, 256, (g, w, h) => {
      g.fillStyle = '#191433'; g.fillRect(0, 0, w, h);
      const tones = ['#ff6a8a', '#ffd25e', '#5ed0ff', '#f0f0ff', '#8affa0', '#c08bff', '#ff9a4d'], skin = ['#f0c8a0', '#c98d62', '#8a5a3c', '#e8b48a'];
      for (let y = 0; y < 8; y++) for (let x = 0; x < 64; x++) {
        if (r() < 0.12) continue;
        const px = x * 16 + 3 + r() * 4, py = y * 32 + 6 + r() * 4;
        g.fillStyle = tones[Math.floor(r() * 7)]; g.beginPath(); g.roundRect(px - 1, py + 9, 12, 20, 5); g.fill();
        g.fillStyle = skin[Math.floor(r() * 4)]; g.beginPath(); g.arc(px + 5, py + 5, 5, 0, 7); g.fill();
      }
    }, { repeat: [1, 1] });
    crowdTex.wrapS = THREE.RepeatWrapping; crowdTex.repeat.set(7, 1);
    const stand = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.92, 15), new THREE.MeshLambertMaterial({ map: crowdTex, emissive: '#ffffff', emissiveMap: crowdTex, emissiveIntensity: 0.32 }));
    stand.rotation.set(-0.72, Math.PI / 2, 0, 'YXZ'); stand.position.set(-W / 2 - 13, 6.6, -L / 2); scene.add(stand);
    const roof = new THREE.Mesh(slab(14, 0.5, L * 0.94, 0.2), new THREE.MeshLambertMaterial({ color: '#3a2f74' }));
    roof.position.set(-W / 2 - 15, 16, -L / 2); roof.rotation.z = -0.1; scene.add(roof);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.35, L * 0.94), new THREE.MeshBasicMaterial({ color: '#ff5fb0', toneMapped: false }));
    edge.position.set(-W / 2 - 8, 15.5, -L / 2); scene.add(edge);
    // Sponsor boards (made-up brands).
    const names = [['TURBO COLA', '#ff3b5c'], ['NITRO+', '#1fb6ff'], ['BOLT TYRES', '#ffb400'], ['PARTY HUB', '#8a4dff'], ['REDLINE OIL', '#00b884']];
    const ads = paint(2048, 128, (g, w, h) => names.forEach(([t, c], i) => {
      const x = (i * w) / 5; g.fillStyle = c; g.fillRect(x, 0, w / 5 - 6, h);
      g.fillStyle = '#fff'; g.font = '800 78px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 10 - 3, h / 2 + 6, w / 5 - 40);
    }));
    ads.wrapS = THREE.RepeatWrapping; ads.repeat.set(6, 1);
    const boards = new THREE.Mesh(new THREE.PlaneGeometry(L + 40, 1.9), new THREE.MeshBasicMaterial({ map: ads }));
    boards.rotation.y = Math.PI / 2; boards.position.set(-W / 2 - 2.4, 1.6, -L / 2); scene.add(boards);

    // Floodlight towers.
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.22, 0.4, 24, 8); pole.translate(0, 12, 0); parts.push(tint(pole, '#5a5590'));
    const rack = slab(0.5, 3.2, 6, 0.1); rack.translate(0, 23, 0); parts.push(tint(rack, '#322d5a'));
    for (let y = 0; y < 2; y++) for (let z = 0; z < 4; z++) { const b = new THREE.CylinderGeometry(0.55, 0.55, 0.2, 14); b.rotateZ(Math.PI / 2); b.translate(0.32, 23.9 + y * 1.4, -2.1 + z * 1.4); parts.push(tint(b, '#ffffff')); }
    const towers = new Crowd(scene, merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#6a6a88' }), 8);
    this.floods = [];
    for (let i = 0; i < 7; i++) { const z = 20 - i * 72; towers.put(new THREE.Matrix4().makeTranslation(-W / 2 - 25, 0, z), null); this.floods.push(z); }
    towers.flush();

    const city = new Towers(scene, 50, 8, 1);
    for (let i = 0; i < 46; i++) city.put(-95 - r() * 120, 60 - i * 13 + r() * 8, 11 + r() * 9, 22 + r() ** 2 * 80, 12 + r() * 8, ['#ffffff', '#ffb0e0', '#a8c0ff', '#c8a8ff'][Math.floor(r() * 4)]);
    city.flush();

    // Finish arch.
    const arch = [];
    for (const x of [-W / 2 - 1, W / 2 + 1]) { const p = slab(0.9, 11, 0.9, 0.2); p.translate(x, 0, 0); arch.push(tint(p, '#2a2454')); }
    const beam = slab(W + 4, 3, 1, 0.3); beam.translate(0, 9, 0); arch.push(tint(beam, '#2a2454'));
    const a = new THREE.Mesh(merge(arch), new THREE.MeshLambertMaterial({ vertexColors: true })); a.position.z = -L - 2; scene.add(a);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(W - 6, 2.5), new THREE.MeshBasicMaterial({ toneMapped: false, map: paint(1024, 128, (g, w, h) => {
      g.fillStyle = '#120d2c'; g.fillRect(0, 0, w, h); g.font = '800 118px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffdf5e'; g.fillText('FINISH', w / 2, h / 2 + 8);
      for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) for (const k of [0, w - 192]) { g.fillStyle = (x + y) % 2 ? '#fff' : '#120d2c'; g.fillRect(k + x * 32, y * 32, 32, 32); }
    }) }));
    sign.position.set(0, 10.5, -L - 1.45); scene.add(sign);

    // Start-light tree, in front of the cars.
    const tree = [];
    const post = slab(0.3, 3.4, 0.3, 0.06); tree.push(tint(post, '#2a2454'));
    const box = slab(1.3, 4.2, 0.6, 0.2); box.translate(0, 2.2, 0); tree.push(tint(box, '#14102c'));
    const t = new THREE.Mesh(merge(tree), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 })); t.castShadow = true;
    this.tree = new THREE.Group(); this.tree.add(t);
    this.bulbs = [0, 1, 2, 3].map((i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), new THREE.MeshBasicMaterial({ color: '#2a2540', toneMapped: false }));
      b.position.set(0, 5.75 - i * 0.98, 0.22); this.tree.add(b); return b;
    });
    this.tree.rotation.y = 0.9; scene.add(this.tree);
  }

  x(i, n) { return (i - (n - 1) / 2) * LANE; }

  perfect(i, n, d) { this.fx.ring(this.x(i, n), 0.1, -d, '#7dff8a', 4.5, 0.5); this.fx.burst(this.x(i, n), 0.6, -d + 2, '#7dff8a', 16, { speed: 7, gravity: 0 }); }
  finish(i, n, color) {
    const x = this.x(i, n);
    for (let k = 0; k < 3; k++) this.fx.burst(x + (Math.random() - 0.5) * 6, 5 + Math.random() * 5, -L - 4 - Math.random() * 8, k % 2 ? '#ffd75e' : color, 36, { speed: 12, size: 0.5, life: 1.5, gravity: 7 });
    this.shake = 0.3;
  }

  /** cars: [{ name, color, d, v, rpm, nos, done }], lights: 0..4 */
  draw(cars, { lights, phase, dt, now }) {
    const { fx, stage } = this, n = cars.length;
    const lead = n ? Math.max(...cars.map((c) => c.d)) : 0, // The camera frames the leading pack; anyone further back shows on the progress bar.
      tail = n ? Math.max(lead - 30, Math.min(...cars.map((c) => c.d))) : 0;
    cars.forEach((c, i) => {
      const x = this.x(i, n), z = -c.d + 0, moving = c.v > 0.5;
      const launch = phase === 'race' && c.d < 26 && moving;
      this.e.set(launch ? 0.03 : 0, Math.sin(now * 9 + i) * (launch ? 0.012 : 0), 0); this.q.setFromEuler(this.e);
      const idle = moving ? 0 : Math.sin(now * 38 + i * 2) * 0.006;
      this.cars.put(this.m.compose(this.v.set(x, idle, z), this.q, this.one), c.color);
      this.blobs.put(this.m.makeScale(3, 1, 6.2).setPosition(x, 0.02, z));
      const back = z + 2.35;
      for (const s of [-0.5, 0.5]) {
        fx.glow(x + s * 1.2, 0.84, back, '#ff2a40', 1.5, 0.6);
        fx.glow(x + s * 1.1, 0.5, z - 2.5, '#fff4d8', 2.4, 0.5);
        if (launch || (phase === 'staging' && Math.random() < 0.5)) fx.puff(x + s * 1.7, 0.25, back - 0.6, (Math.random() - 0.5) * 2, 1 + Math.random(), 2 + c.v * 0.3, '#8580a8', launch ? 3 : 1.4, launch ? 1.1 : 0.6);
        if (c.nos) fx.puff(x + s, 0.36, back + 0.2, (Math.random() - 0.5) * 0.6, 0.2, 10, Math.random() < 0.6 ? '#3fa8ff' : '#d08bff', 1.1, 0.24);
        else if (moving && c.rpm > 8300 && Math.random() < 0.4) fx.puff(x + s, 0.36, back + 0.1, 0, 0.2, 4, '#ff9a3a', 0.9, 0.14);
      }
      this.tags.at(i, c.name, c.color, x, 1.75, z);
    });
    // Speed streaks along the walls.
    if (n && cars[0] && phase === 'race') for (let k = 0; k < 2; k++) {
      const top = Math.max(...cars.map((c) => c.v));
      if (top > 25) fx.puff((Math.random() - 0.5) * this.width, 0.5 + Math.random() * 5, -lead - 20, 0, 0, top * 0.6, '#9ab0ff', 0.22, 0.5);
    }
    for (const z of this.floods) for (let k = -1; k <= 1; k += 2) fx.glow(-this.width / 2 - 24.4, 24.6, z + k * 1.4, '#dfe8ff', 11, 0.6);
    this.tree.position.set(this.x(n - 1, Math.max(1, n)) + 2.9, 0, -9);
    this.tree.visible = phase !== 'lobby';
    this.bulbs.forEach((b, i) => {
      const green = i === 3, on = green ? lights === 4 : lights > i && lights < 4;
      b.material.color.set(on ? (green ? '#5dff7a' : '#ffc02e') : '#2a2540');
      if (on) { b.getWorldPosition(this.v); fx.glow(this.v.x, this.v.y, this.v.z + 0.2, green ? '#3dff6a' : '#ffb01e', 5, 0.9); }
    });

    // Camera car: beside and slightly behind, pulling back as the field spreads out.
    const C = this.cam, spread = lead - tail, k = 1 - Math.exp(-dt * 4);
    const focus = n ? -(lead * 0.62 + tail * 0.38) : 0;
    C.z += (focus - C.z) * (1 - Math.exp(-dt * 9));
    C.dist += (9 + n * 1.25 + spread * 0.36 - C.dist) * k;
    this.shake *= Math.exp(-dt * 6);
    const cam = stage.camera, j = () => (Math.random() - 0.5) * this.shake;
    const right = this.x(Math.max(0, n - 1), Math.max(1, n));
    if (phase === 'lobby' || !n) {
      const a = now * 0.08;
      cam.position.set(15 + Math.sin(a) * 2, 5.2, 13 + Math.cos(a) * 2); cam.lookAt(-8, 3.4, -20);
    } else {
      cam.position.set(right + C.dist * 0.92 + j(), 2.4 + C.dist * 0.4 + j(), C.z + C.dist * 0.74);
      cam.lookAt(-n * 0.6, 0.9, C.z - C.dist * 0.1);
    }
    this.key.position.set(14, 26, C.z + 10); this.key.target.position.set(0, 0, C.z); this.key.target.updateMatrixWorld();
    this.cars.flush(); this.blobs.flush(); this.tags.flush();
    fx.update(dt, stage);
    stage.render();
  }
}

// Snakes & Ladders in 3D: a carved stone board in a jungle clearing, with snakes
// that really coil over the squares and timber ladders. One square is one unit.

import { THREE, Stage3D, Fx, Tags, Crowd, paint, makeNoise, pixels, slab, tint, merge, rng, contactShadow } from '../kit/gfx.js';
import { Pawns, Die } from '../kit/board.js';
import { SIZE, LADDERS, SNAKES } from './board.js';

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

const SKINS = [['#e8413c', '#ffcf4a', '#7a1420'], ['#8a4be0', '#ff9ad8', '#3a1a78'], ['#1fa86a', '#e6ff6a', '#0a5a3c'], ['#ff8a1f', '#fff0a8', '#8a3a08'], ['#2f7de0', '#8af0ff', '#123a8a'], ['#d8329a', '#ffe06a', '#6a0f58'], ['#5a9a1c', '#f4ff9a', '#2a520a'], ['#c8502a', '#ffd9a0', '#5a1c10']];

function snakeGeo(head, tail, [base, spot, dark]) {
  const P = snakePath(head, tail, 90), ring = 12, pos = [], col = [], idx = [];
  const cb = new THREE.Color(base), cs = new THREE.Color(spot), cd = new THREE.Color(dark), belly = new THREE.Color('#fff2cf'), c = new THREE.Color();
  const lift = (t) => 0.13 + 0.1 * (Math.sin(t * 22) * 0.5 + 0.5) + 0.22 * Math.exp(-t * 14);
  P.forEach((p, i) => {
    const t = i / (P.length - 1), q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)];
    let tx = q.x - o.x, tz = q.z - o.z; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const r = 0.185 * (0.72 + 0.4 * Math.sin(Math.min(1, t * 2.4 + 0.12) * Math.PI * 0.62)) * Math.pow(1 - t, 0.42) + 0.012;
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * Math.PI * 2, side = Math.sin(a), up = Math.cos(a);
      pos.push(p.x - tz * side * r, lift(t) + up * r * 0.92, p.z + tx * side * r);
      // Diamonds along the back, pale belly underneath.
      const u = (t * P.length) / 7, d = Math.abs((u % 1) - 0.5) * 2 + Math.abs(side) * 1.1;
      if (up < -0.35) c.copy(belly); else if (up > 0 && d < 0.62) c.copy(cs); else if (up > 0 && d < 0.92) c.copy(cd); else c.copy(cb);
      col.push(c.r, c.g, c.b);
      if (i && j < ring) { const k = i * (ring + 1) + j; idx.push(k - ring - 1, k - ring, k, k, k - ring, k + 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  // Head: looks away from its body, with eyes and a forked tongue.
  const h0 = P[0], h1 = P[4], a = Math.atan2(h0.z - h1.z, h0.x - h1.x), y = lift(0) + 0.02;
  const parts = [];
  const skull = new THREE.SphereGeometry(0.25, 22, 16); skull.scale(1.25, 0.72, 0.98); parts.push(tint(skull, base));
  const snout = new THREE.SphereGeometry(0.16, 16, 12); snout.scale(1.2, 0.7, 1.05); snout.translate(0.22, -0.03, 0); parts.push(tint(snout, base));
  const cap = new THREE.SphereGeometry(0.2, 16, 10, 0, 6.3, 0, 0.9); cap.scale(1.1, 0.8, 0.8); cap.translate(-0.03, 0.035, 0); parts.push(tint(cap, spot));
  for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.088, 14, 10); e.translate(0.1, 0.13, s * 0.135); parts.push(tint(e, '#fffdf2'));
    const pu = new THREE.SphereGeometry(0.05, 10, 8); pu.translate(0.145, 0.165, s * 0.15); parts.push(tint(pu, '#120c14'));
    const f = slab(0.14, 0.012, 0.022, 0.005); f.rotateY(-s * 0.5); f.translate(0.62, -0.06, s * 0.035); parts.push(tint(f, '#ff2f55'));
  }
  const tongue = slab(0.24, 0.012, 0.028, 0.005); tongue.translate(0.46, -0.06, 0); parts.push(tint(tongue, '#ff2f55'));
  const skullGeo = merge(parts); skullGeo.rotateY(-a); skullGeo.translate(h0.x, y + 0.06, h0.z);
  return [g, skullGeo];
}

function ladderGeo(from, to) {
  const a = squareAt(from), b = squareAt(to), dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) + 0.35, parts = [];
  for (const s of [-1, 1]) {
    const rail = new THREE.CylinderGeometry(0.052, 0.06, len, 10); rail.rotateZ(Math.PI / 2); rail.translate(0, 0, s * 0.2); parts.push(tint(rail, s < 0 ? '#c98a3c' : '#d99a4a'));
    for (const e of [-1, 1]) { const cap = new THREE.SphereGeometry(0.075, 10, 8); cap.translate((e * len) / 2, 0, s * 0.2); parts.push(tint(cap, '#ffd98a')); }
  }
  const n = Math.round(len / 0.33);
  for (let i = 1; i < n; i++) {
    const x = -len / 2 + (i / n) * len;
    const rung = new THREE.CylinderGeometry(0.036, 0.036, 0.46, 8); rung.rotateX(Math.PI / 2); rung.translate(x, 0.01, 0); parts.push(tint(rung, '#f0c078'));
    for (const s of [-1, 1]) { const rope = new THREE.TorusGeometry(0.066, 0.017, 6, 10); rope.rotateY(Math.PI / 2); rope.translate(x, 0, s * 0.2); parts.push(tint(rope, '#8a5a2a')); }
  }
  const g = merge(parts); g.rotateY(-Math.atan2(dz, dx)); g.translate((a.x + b.x) / 2, 0.2, (a.z + b.z) / 2);
  return g;
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: 32, far: 120, exposure: 1.05 });
    const scene = s.scene;
    scene.background = new THREE.Color('#0d2a20');
    s.environment({
      top: '#d8f6ff', side: '#6aa86a', floor: '#1c3a22', intensity: 0.65,
      lamps: [['#fffbe0', 10, -0.6, 0.8, 0.3, 0.5], ['#ffe0a0', 5, 0.9, 0.5, -0.3, 0.5], ['#ffffff', 3, 0, 0.5, -1, 0.7]],
    });
    s.keyLight('#fff2cc', 2.3, [-7, 13, 5], 9);
    scene.add(new THREE.HemisphereLight('#e2fff0', '#2a4a22', 0.45));
    this.#jungle();
    this.#board();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, envMapIntensity: 1.1 });
    const parts = [];
    Object.entries(SNAKES).forEach(([h, t], i) => parts.push(...snakeGeo(+h, t, SKINS[i % SKINS.length])));
    const snakes = new THREE.Mesh(merge(parts), mat); snakes.castShadow = true; scene.add(snakes);
    const ladders = new THREE.Mesh(merge(Object.entries(LADDERS).map(([a, b]) => ladderGeo(+a, b))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
    ladders.castShadow = ladders.receiveShadow = true; scene.add(ladders);
    this.pawns = new Pawns(scene, 8);
    this.die = new Die(scene, { x: -6.7, z: 1.9, y: -0.55, size: 1.15 });
    this.fx = new Fx(scene, 600);
    this.tags = new Tags(s, { px: 34 });
  }

  #board() {
    const scene = this.stage.scene;
    const stone = (g, w, h, cols, seed) => { const n = makeNoise(seed); pixels(g, w, h, cols, (u, v) => n.fbm(u * 9, v * 9, 5) * 0.8 + n(u * 60, v * 60) * 0.2); };
    const slabMat = new THREE.MeshStandardMaterial({ roughness: 0.75, map: paint(512, 512, (g, w, h) => stone(g, w, h, ['#5a6a4a', '#8a9070', '#b0aa88'], 3)) });
    const base = new THREE.Mesh(slab(11.3, 0.55, 11.3, 0.2, 4), slabMat); base.position.y = -0.56; base.castShadow = base.receiveShadow = true; scene.add(base);
    const pad = new THREE.Mesh(slab(1.0, 0.5, 1.3, 0.16, 4), slabMat); pad.position.set(-6.05, -0.52, 4.5); pad.castShadow = pad.receiveShadow = true; scene.add(pad);

    const N = 1600, U = N / 10.3, O = 0.15 * U;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(10.3, 10.3), new THREE.MeshStandardMaterial({ roughness: 0.42, map: paint(N, N, (g) => {
      g.fillStyle = '#3c2c1c'; g.fillRect(0, 0, N, N);
      const tones = ['#ffe3a3', '#8fd6a0', '#ffb27a', '#8cc8f0', '#f79bb4'];
      const grain = document.createElement('canvas'); grain.width = grain.height = 256; stone(grain.getContext('2d'), 256, 256, ['#000000', '#ffffff'], 7);
      for (let n = 1; n <= SIZE; n++) {
        const p = squareAt(n), x = O + (p.x + 4.5) * U, y = O + (p.z + 4.5) * U, c = tones[(n * 2 + Math.floor((n - 1) / 10)) % 5];
        g.fillStyle = c; g.beginPath(); g.roundRect(x + 4, y + 4, U - 8, U - 8, 20); g.fill();
        g.save(); g.clip(); g.globalAlpha = 0.14; g.globalCompositeOperation = 'multiply'; g.drawImage(grain, (n * 37) % 100, (n * 71) % 100, 150, 150, x, y, U, U); g.restore();
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 5; g.beginPath(); g.roundRect(x + 9, y + 9, U - 18, U - 18, 16); g.stroke();
        if (n < SIZE) { g.font = '800 54px "Baloo 2"'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = 'rgba(58,34,20,.88)'; g.fillText(String(n), x + 20, y + 16); }
      }
      // The finish: a gold square with a crown.
      const f = squareAt(SIZE), x = O + (f.x + 4.5) * U, y = O + (f.z + 4.5) * U, gr = g.createRadialGradient(x + U / 2, y + U / 2, 5, x + U / 2, y + U / 2, U * 0.7);
      gr.addColorStop(0, '#fff6c0'); gr.addColorStop(1, '#ffb21f'); g.fillStyle = gr; g.beginPath(); g.roundRect(x + 4, y + 4, U - 8, U - 8, 20); g.fill();
      g.fillStyle = '#8a4a08'; g.beginPath(); [[28, 104], [22, 50], [52, 78], [78, 34], [104, 78], [134, 50], [128, 104]].forEach(([a, b], i) => (i ? g.lineTo(x + a, y + b) : g.moveTo(x + a, y + b))); g.closePath(); g.fill();
      g.fillRect(x + 28, y + 110, 100, 12);
    }) }));
    top.rotation.x = -Math.PI / 2; top.receiveShadow = true; scene.add(top);
  }

  #jungle() {
    const scene = this.stage.scene, r = rng(8), n = makeNoise(5);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), new THREE.MeshLambertMaterial({ map: paint(1024, 1024, (g, w, h) => {
      pixels(g, w, h, ['#1f4a26', '#2f6a2f', '#4f8a3a', '#6a9a48'], (u, v) => n.fbm(u * 14, v * 14, 5));
      for (let i = 0; i < 5000; i++) { const x = r() * w, y = r() * h; g.strokeStyle = ['rgba(140,200,90,.35)', 'rgba(20,60,24,.4)', 'rgba(200,230,120,.25)'][i % 3]; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 12, y - 6 - r() * 10); g.stroke(); }
    }) }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.56; ground.receiveShadow = true; scene.add(ground);

    // Big leaves crowd in from the edges.
    const leaf = (len, wd, c1, c2) => {
      const pos = [], idx = [], col = [], a = new THREE.Color(c1), b = new THREE.Color(c2), c = new THREE.Color();
      for (let i = 0; i <= 8; i++) { const k = i / 8, w = wd * Math.sin(Math.pow(k, 0.75) * Math.PI) + 0.01, y = 0.55 * len * Math.sin(k * 1.9) * (1 - k * 0.45), x = len * k; pos.push(x, y - w * 0.22, -w, x, y, 0, x, y - w * 0.22, w); for (let q = 0; q < 3; q++) { c.copy(a).lerp(b, q === 1 ? 1 : k * 0.4); col.push(c.r, c.g, c.b); } if (i) { const t = i * 3; idx.push(t - 3, t - 2, t, t, t - 2, t + 1, t - 2, t - 1, t + 1, t + 1, t - 1, t + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const plant = (seed, cs) => { const q = rng(seed), parts = []; for (let i = 0; i < 9; i++) { const g = leaf(1.7 + q() * 1.1, 0.34 + q() * 0.16, cs[i % cs.length], '#6fb84a'); g.rotateY((i / 9) * 6.283 + q()); parts.push(g); } return merge(parts); };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.plants = [plant(1, ['#0f5a2a', '#1a7034']), plant(2, ['#0c4a38', '#166248']), plant(3, ['#2f6a14', '#488a1e'])].map((g) => new Crowd(scene, g, mat, 40, { shadow: true }));
    const flower = []; for (let i = 0; i < 6; i++) { const p = new THREE.SphereGeometry(0.13, 10, 8); p.scale(1.5, 0.35, 0.8); p.translate(0.17, 0, 0); p.rotateY((i / 6) * 6.283); flower.push(tint(p, '#ffffff')); }
    const eye = new THREE.SphereGeometry(0.08, 10, 8); eye.translate(0, 0.04, 0); flower.push(tint(eye, '#ffd23f'));
    this.flowers = new Crowd(scene, merge(flower), new THREE.MeshLambertMaterial({ vertexColors: true }), 60, { colors: true });
    const rocks = new Crowd(scene, new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshLambertMaterial({ color: '#8a9080', flatShading: true }), 20, { shadow: true });
    const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const spot = () => { for (;;) { const x = (r() - 0.5) * 30, z = (r() - 0.62) * 24; if ((Math.abs(x) > 6.8 || Math.abs(z) > 6.7) && !(x < -5.5 && x > -8.6 && z > -0.5) && z < 7.4) return [x, z]; } };
    for (let i = 0; i < 74; i++) { const [x, z] = spot(), s = 0.75 + r() * 0.8; this.plants[i % 3].put(m.compose(v.set(x, -0.6, z), q.setFromEuler(e.set(0, r() * 6.28, 0)), sc.setScalar(s))); }
    for (let i = 0; i < 46; i++) { const [x, z] = spot(); this.flowers.put(m.compose(v.set(x, 0.1 + r() * 0.5, z), q.setFromEuler(e.set(r() * 0.6, r() * 6, r() * 0.6)), sc.setScalar(0.9 + r())), ['#ff6a9a', '#ffb02e', '#ffffff', '#c88aff'][i % 4]); }
    for (let i = 0; i < 16; i++) { const [x, z] = spot(); rocks.put(m.compose(v.set(x, -0.5, z), q.setFromEuler(e.set(r() * 3, r() * 3, 0)), sc.set(0.7 + r(), 0.5 + r() * 0.5, 0.7 + r()))); }
    this.plants.forEach((p) => p.flush()); this.flowers.flush(); rocks.flush();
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
    const cam = this.stage.camera, sway = Math.sin(now * 0.15) * 0.25;
    cam.position.set(1.45 + sway, 16.4, 11.2);
    cam.lookAt(1.45 + sway * 0.4, -0.4, 0.25);
    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}

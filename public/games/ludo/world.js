// Ludo in 3D: a lacquered board on an embroidered cloth, glossy pawns and a real die.
// One board square is one unit; the board's centre is the origin.

import { THREE, Stage3D, Fx, Tags, paint, paintWood, slab, rng } from '../kit/gfx.js';
import { Pawns, Die } from '../kit/board.js';
import { TRACK, SAFE, HOME_COLUMN, YARD, cellOf } from './rules.js';

const shade = (hex, k) => { const c = new THREE.Color(hex); k < 0 ? c.lerp(new THREE.Color('#000000'), -k) : c.lerp(new THREE.Color('#ffffff'), k); return `#${c.getHexString()}`; };

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: 32, far: 160, exposure: 1.05 });
    const scene = s.scene;
    s.environment({
      top: '#ffe9c8', side: '#a89a98', floor: '#4a1a38', intensity: 0.7,
      lamps: [['#fff6e4', 9, -0.6, 0.8, 0.35, 0.5], ['#ffd6a0', 6, 0.9, 0.5, -0.4, 0.5], ['#ffffff', 4, 0.1, 0.5, -1, 0.7]],
    });
    s.keyLight('#fff6ea', 1.9, [-10, 19, 8], 13);
    scene.add(new THREE.HemisphereLight('#fff2e0', '#6a2a48', 0.4));
    this.#cloth();
    const wood = new THREE.Mesh(slab(16.6, 0.8, 16.6, 0.3, 5), new THREE.MeshStandardMaterial({ roughness: 0.25, map: paint(512, 512, (g, w, h) => paintWood(g, w, h, { colors: ['#6a2f12', '#a85a24', '#c8783a'], seed: 6, rings: 4 })) }));
    wood.position.y = -0.82; wood.castShadow = wood.receiveShadow = true; scene.add(wood);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 1536;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 15.4), new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.3 }));
    top.rotation.x = -Math.PI / 2; top.receiveShadow = true; scene.add(top);
    this.pawns = new Pawns(scene, 16);
    this.die = new Die(scene, { x: -10.1, z: 5.2, y: -0.8, size: 1.9 });
    this.fx = new Fx(scene, 600);
    this.tags = new Tags(s, { px: 40 });
  }

  #cloth() {
    // Deep red cloth with a gold mandala spreading out from under the board.
    const tex = paint(2048, 2048, (g, w) => {
      const c = w / 2, r = rng(3);
      const bg = g.createRadialGradient(c, c, 200, c, c, c * 1.3); bg.addColorStop(0, '#8e1f4a'); bg.addColorStop(1, '#4a0d30');
      g.fillStyle = bg; g.fillRect(0, 0, w, w);
      g.translate(c, c);
      const petal = (R, n, len, wd, style, fill) => { for (let i = 0; i < n; i++) { g.save(); g.rotate((i / n) * 6.2832); g.beginPath(); g.moveTo(R, 0); g.quadraticCurveTo(R + len * 0.5, wd, R + len, 0); g.quadraticCurveTo(R + len * 0.5, -wd, R, 0); if (fill) { g.fillStyle = fill; g.fill(); } g.strokeStyle = style; g.lineWidth = 4; g.stroke(); g.restore(); } };
      const dots = (R, n, s, col) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, s, 0, 7); g.fill(); } };
      const circle = (R, lw) => { g.strokeStyle = '#e9b45c'; g.lineWidth = lw; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke(); };
      petal(440, 32, 130, 38, '#e9b45c', 'rgba(255,150,60,.22)'); circle(585, 6); dots(612, 90, 7, '#ffd98a'); circle(640, 4);
      petal(645, 44, 150, 40, '#e9b45c', 'rgba(255,90,120,.22)'); petal(680, 44, 80, 18, '#ffd98a', 'rgba(255,205,110,.3)');
      dots(820, 60, 11, '#ffb35c'); circle(850, 8); petal(858, 60, 120, 28, '#e9b45c', 'rgba(255,150,60,.18)'); circle(1000, 5);
      g.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,220,200'},.05)`; g.fillRect(r() * w, r() * w, 2, 8); }
    });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), new THREE.MeshLambertMaterial({ map: tex }));
    cloth.rotation.x = -Math.PI / 2; cloth.position.y = -0.82; cloth.receiveShadow = true;
    this.stage.scene.add(cloth);
    this.stage.scene.background = new THREE.Color('#3a0a26');
  }

  /** Repaint the board in the players' colors (empty seats are stone grey). */
  paintBoard(colors) {
    const g = this.canvas.getContext('2d'), N = this.canvas.width, U = N / 15.4, O = 0.2 * U;
    const X = (c) => O + c * U;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff7e6'; g.fillRect(0, 0, N, N);
    const star = (x, y, r, fill) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fillStyle = fill; g.fill(); };
    YARD.forEach(([cx, cy], seat) => {
      const col = colors[seat], x = X(cx), y = X(cy), w = U * 6;
      const gr = g.createLinearGradient(x, y, x + w, y + w); gr.addColorStop(0, shade(col, 0.15)); gr.addColorStop(1, shade(col, -0.22));
      g.fillStyle = gr; g.fillRect(x, y, w, w);
      // Petal border inside each yard.
      g.save(); g.translate(x + w / 2, y + w / 2);
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 3;
      for (let i = 0; i < 24; i++) { g.save(); g.rotate((i / 24) * 6.2832); g.beginPath(); g.ellipse(U * 2.62, 0, U * 0.3, U * 0.16, 0, 0, 7); g.stroke(); g.restore(); }
      g.fillStyle = '#fff9ec'; g.beginPath(); g.arc(0, 0, U * 2.28, 0, 7); g.fill();
      g.strokeStyle = '#e2a84a'; g.lineWidth = 7; g.stroke();
      g.restore();
      for (let i = 0; i < 4; i++) {
        const [c, r] = cellOf(seat, -1, i), px = X(c), py = X(r);
        g.fillStyle = shade(col, 0.55); g.beginPath(); g.arc(px, py, U * 0.52, 0, 7); g.fill();
        g.strokeStyle = shade(col, -0.2); g.lineWidth = 5; g.stroke();
      }
    });
    const cell = ([c, r], fill) => {
      g.fillStyle = fill; g.beginPath(); g.roundRect(X(c) + 3, X(r) + 3, U - 6, U - 6, 12); g.fill();
      g.strokeStyle = 'rgba(120,70,30,.35)'; g.lineWidth = 3; g.stroke();
    };
    TRACK.forEach((cr, i) => {
      const seat = [0, 13, 26, 39].indexOf(i);
      cell(cr, seat >= 0 ? colors[seat] : '#fffdf6');
      if (SAFE.has(i)) star(X(cr[0] + 0.5), X(cr[1] + 0.5), U * 0.36, seat >= 0 ? '#ffffff' : '#e9ad42');
    });
    HOME_COLUMN.forEach((col, seat) => col.forEach((cr) => cell(cr, colors[seat])));
    // Home: four triangles around a gold lotus.
    const C = X(7.5), k = [[6, 6], [9, 6], [9, 9], [6, 9]].map(([a, b]) => [X(a), X(b)]);
    [[3, 0], [0, 1], [1, 2], [2, 3]].forEach(([a, b], seat) => {
      g.beginPath(); g.moveTo(...k[a]); g.lineTo(...k[b]); g.lineTo(C, C); g.closePath();
      g.fillStyle = colors[seat]; g.fill(); g.strokeStyle = '#fff7e6'; g.lineWidth = 6; g.stroke();
    });
    star(C, C, U * 0.55, '#ffd069');
    g.strokeStyle = '#d99a3a'; g.lineWidth = 8; g.strokeRect(O / 2, O / 2, N - O, N - O);
    this.tex.needsUpdate = true;
  }

  sparkle(x, z, color, big = false) { this.fx.burst(x, 0.5, z, color, big ? 70 : 34, { speed: big ? 9 : 6, size: 0.3, life: big ? 1.4 : 0.8, gravity: 9 }); this.fx.ring(x, 0.06, z, color, big ? 4 : 1.8, 0.5); }

  /** pawns: [{ x, z, h, color, active, pick (label or null) }] */
  draw(pawns, dt, now, phase) {
    pawns.forEach((p, i) => {
      const hop = p.pick ? Math.abs(Math.sin(now * 5 + i)) * 0.35 : 0;
      this.pawns.put(p.x, p.h + hop, p.z, p.color, { scale: 1.12 });
      if (p.active) this.fx.glow(p.x, 0.25, p.z, p.color, p.pick ? 2.6 : 1.7, p.pick ? 0.7 : 0.3);
      if (p.pick) this.tags.at(p.pick, p.pick, p.color, p.x, 1.35 + hop, p.z);
    });
    if (phase === 'end' && Math.random() < dt * 3) this.sparkle((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 10, ['#ffd75e', '#ff5fa8', '#4fd8ff'][Math.floor(Math.random() * 3)], true);
    this.pawns.flush(); this.tags.flush();
    this.die.draw(dt);
    const cam = this.stage.camera, sway = Math.sin(now * 0.15) * 0.4;
    cam.position.set(1.75 + sway, 24.6, 17.6);
    cam.lookAt(1.75 + sway * 0.4, -0.6, 0.35);
    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}

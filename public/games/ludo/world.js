// Ludo: a lacquered board on an embroidered cloth. The board and cloth are one very detailed
// picture, drawn ahead of time (tools/scenery/ludo); its seats are white and get the players'
// colors here. The pawns, the die and the sparks are live 3D on top.
// One board square is one unit; the board's centre is the origin.

import { THREE, Stage3D, Fx, Tags } from '../kit/gfx.js';
import { Pawns, Die } from '../kit/board.js';

export const CAMERA = { from: [1.75, 24.6, 17.6], to: [1.75, -0.6, 0.35], fov: 32 };
export const SUN = [-10, 19, 8];

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: CAMERA.fov, far: 160, exposure: 1.05, backdrop: '/games/ludo/board.webp' });
    const scene = s.scene;
    s.environment({
      top: '#ffeedd', side: '#a08a8c', floor: '#3a1a28', intensity: 0.7,
      lamps: [['#fff2dc', 26, SUN[0], SUN[1], SUN[2], 0.26], ['#ffd6a0', 6, 0.9, 0.5, -0.4, 0.5], ['#ffffff', 4, 0.1, 0.5, -1, 0.7]],
    });
    s.keyLight('#fff0dc', 2.5, SUN);
    scene.add(new THREE.HemisphereLight('#fff2e8', '#6a2a48', 0.25));
    // The picture was drawn from exactly here, so this camera must not move.
    s.camera.position.set(...CAMERA.from);
    s.camera.lookAt(...CAMERA.to);
    // Where each seat's color goes.
    this.seats = [0, 1, 2, 3].map((i) => { const img = new Image(); img.src = `/games/ludo/seat${i}.webp`; return img; });
    this.ready = Promise.all([s.ready, ...this.seats.map((img) => img.decode())]).catch(() => {});
    this.painted = [];
    this.pawns = new Pawns(scene, 16, { sun: SUN });
    this.die = new Die(scene, { x: -10.1, z: 5.2, y: -0.8, size: 1.9, sun: SUN });
    this.fx = new Fx(scene, 600);
    this.tags = new Tags(s, { px: 40 });
  }

  /** Color the seats (empty seats are stone grey). Returns a promise; only seats that changed are painted. */
  paintBoard(colors) {
    this.colors = colors;
    this.ready = this.ready.then(() => {
      const s = this.stage, img = s.picture;
      if (!img.naturalWidth) return;
      if (!this.canvas) {
        this.canvas = document.createElement('canvas'); this.canvas.id = 'backdrop';
        this.canvas.height = Math.min(img.naturalHeight, s.lines); this.canvas.width = Math.round(this.canvas.height * 16 / 9);
        this.one = document.createElement('canvas'); Object.assign(this.one, { width: this.canvas.width, height: this.canvas.height });
        this.canvas.getContext('2d').drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
        img.replaceWith(this.canvas);
      }
      const { width: w, height: h } = this.canvas, g = this.canvas.getContext('2d'), o = this.one.getContext('2d');
      this.colors.forEach((color, i) => {
        if (this.painted[i] === color) return;
        this.painted[i] = color;
        // The seat's part of the picture, times its color, laid back in place.
        o.globalCompositeOperation = 'copy'; o.drawImage(img, 0, 0, w, h);
        o.globalCompositeOperation = 'multiply'; o.fillStyle = color; o.fillRect(0, 0, w, h);
        o.globalCompositeOperation = 'destination-in'; o.drawImage(this.seats[i], 0, 0, w, h);
        g.drawImage(this.one, 0, 0);
      });
    });
    return this.ready;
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
    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}

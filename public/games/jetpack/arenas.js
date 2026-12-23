// The five Jetstorm arenas. Each one, with its platforms, is a very detailed picture drawn
// ahead of time (tools/scenery/jetpack). Moving platforms are pictures of their own.
// Here: the light for the live 3D (pilots, guns, pickups), so it matches the picture, and what
// floats in the air. world.js puts them on stage.
//
// Units: 40 game pixels = 1. The fight happens on the plane z = 0, the floor's top is y = 0.

import { THREE } from '../kit/gfx.js';

export const U = 1 / 40;
export const X = (x) => (x - 960) * U;
export const Y = (y) => (1040 - y) * U;
export const EYE = 13;   // camera height: the horizon line on screen
const DEPTH = 2.8;       // how deep platforms are, front to back

const PINK = '#ff4fb8', CYAN = '#3fe8ff';

const THEMES = {
  'neon-city': {
    light: { key: ['#ffd9f0', 2.3, [-14, 26, 24]], hemi: ['#a89cff', '#5a2a70', 1.5],
      env: { top: '#5a5ae0', side: '#d070c0', floor: '#2a1a50', intensity: 0.9, lamps: [['#ffffff', 7, -0.3, 0.8, 0.6, 0.5], [CYAN, 6, 0.9, 0.2, 0.4, 0.5], [PINK, 6, -0.9, 0.1, 0.4, 0.5]] } },
    air() {
      const cars = Array.from({ length: 14 }, (_, i) => ({ x: Math.random() * 60 - 30, y: 2 + Math.random() * 20, v: (i % 2 ? 1 : -1) * (3 + Math.random() * 4) }));
      return (t, dt, fx) => { for (const c of cars) { c.x += c.v * dt; if (Math.abs(c.x) > 31) c.x = -31 * Math.sign(c.v); const col = c.v > 0 ? '#ff4a5a' : '#fff0c8'; fx.glow(c.x, c.y, -11, col, 0.55, 0.9); fx.glow(c.x - Math.sign(c.v) * 0.5, c.y, -11, col, 0.4, 0.5); } };
    },
  },
  'lava-core': {
    light: { key: ['#ffd0a0', 2.4, [-12, 26, 22]], hemi: ['#ffe4d8', '#c87858', 1.3],
      env: { top: '#8a7a90', side: '#c8a090', floor: '#b0502a', intensity: 0.8, lamps: [['#ffffff', 6, -0.3, 0.8, 0.6, 0.5], ['#ff8a40', 4, 0.2, -0.8, 0.3, 0.6]] } },
    air() {
      return (t, dt, fx, low) => {
        for (const x of [-15.5, 14.6, -1.9]) fx.glow(x, 0.5, -11, '#ff7a1a', 8, 0.22 + Math.sin(t * 1.7 + x) * 0.08);
        if (Math.random() < dt * (low ? 8 : 26)) fx.puff(Math.random() * 56 - 28, -2 + Math.random() * 6, Math.random() * -12 + 3, Math.random() - 0.5, 2 + Math.random() * 3, 0, Math.random() < 0.5 ? '#ffb03a' : '#ff6a1a', 0.22 + Math.random() * 0.18, 3.5, -0.6);
      };
    },
  },
  'frost-station': {
    light: { key: ['#fff4e4', 2.7, [-14, 26, 22]], hemi: ['#bfe4ff', '#6a8ad0', 1.4],
      env: { top: '#7ab8ff', side: '#d8f0ff', floor: '#5a80c8', intensity: 1, lamps: [['#ffffff', 8, -0.3, 0.8, 0.6, 0.6], ['#8affe0', 4, 0.8, 0.4, -0.4, 0.8]] } },
    air() {
      const flakes = Array.from({ length: 80 }, () => ({ x: Math.random() * 60 - 30, y: Math.random() * 30 - 1, z: Math.random() * 20 - 14, v: 1 + Math.random() * 1.6, s: 0.12 + Math.random() * 0.16, p: Math.random() * 6 }));
      return (t, dt, fx, low) => {
        flakes.forEach((f, i) => { if (low && i > 34) return; f.y -= f.v * dt; f.x += Math.sin(t + f.p) * dt * 0.8 - dt * 0.7; if (f.y < -1) { f.y = 28; f.x = Math.random() * 64 - 28; } fx.glow(f.x, f.y, f.z, '#ffffff', f.s, 0.95); });
      };
    },
  },
  'toxic-jungle': {
    light: { key: ['#fff2c0', 2.8, [-10, 28, 20]], hemi: ['#b8ffd0', '#2a7a60', 1.25],
      env: { top: '#8affc8', side: '#4ab090', floor: '#1a4a30', intensity: 0.8, lamps: [['#fff8d0', 8, -0.3, 0.85, 0.5, 0.6]] } },
    air() {
      const flies = Array.from({ length: 40 }, () => ({ x: Math.random() * 54 - 27, y: Math.random() * 24, z: Math.random() * 10 - 8, p: Math.random() * 9 }));
      return (t, dt, fx, low) => {
        flies.forEach((f, i) => { if (low && i > 16) return; fx.glow(f.x + Math.sin(t * 0.5 + f.p) * 1.5, f.y + Math.sin(t * 0.8 + f.p * 2), f.z, i % 3 ? '#e8ff7a' : '#7affd8', 0.42, 0.45 + 0.45 * Math.sin(t * 2.4 + f.p * 3)); });
      };
    },
  },
  'orbit-station': {
    light: { key: ['#ffffff', 2.7, [-16, 24, 24]], hemi: ['#b8b0ff', '#6a4ac0', 1.1],
      env: { top: '#4a4ab8', side: '#8a6ae8', floor: '#2a1a50', intensity: 0.95, lamps: [['#ffffff', 9, -0.4, 0.7, 0.6, 0.5], ['#ff8af0', 5, 0.9, -0.2, 0.3, 0.6]] } },
    air() {
      const dust = Array.from({ length: 40 }, () => ({ x: Math.random() * 60 - 30, y: Math.random() * 28 - 1, z: Math.random() * 12 - 12, v: 0.3 + Math.random() * 0.8, p: Math.random() * 6 }));
      return (t, dt, fx, low) => { dust.forEach((d, i) => { if (low && i > 16) return; d.x += d.v * dt; if (d.x > 31) d.x = -31; fx.glow(d.x, d.y, d.z, i % 3 ? '#d8e4ff' : '#ff9af0', 0.2, 0.4 + 0.4 * Math.sin(t * 1.6 + d.p)); }); };
    },
  },
};

/** Hides what's behind a platform without showing itself, so boots stand behind its front edge. */
const unseen = new THREE.MeshBasicMaterial({ colorWrite: false });
const pictures = new THREE.TextureLoader();

/** Build one arena. Returns { group, light, picture, ready, movers: [[mesh, block index]], air(t, dt, fx, low) }. */
export function buildArena(map) {
  const T = THEMES[map.id], group = new THREE.Group(), movers = [], waits = [];
  const picture = new Image(); picture.src = `/games/jetpack/arenas/${map.id}.webp`; waits.push(picture.decode());
  map.blocks.forEach((b, i) => {
    const w = b.w * U, h = b.h * U, solid = new THREE.Mesh(new THREE.BoxGeometry(w, h, DEPTH).translate(0, -h / 2, 0), unseen);
    solid.renderOrder = -2;
    const g = new THREE.Group(); g.add(solid); g.position.set(X(b.x + b.w / 2), Y(b.y), 0); group.add(g);
    if (!b.move) return;
    // Drawn on a card at the platform's middle: MOVER.over wider, from .up above its top to .down below it.
    const cw = w + MOVER.over * 2, ch = MOVER.up + MOVER.down, mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    waits.push(pictures.loadAsync(`/games/jetpack/arenas/${map.id}-${i}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; mat.map = t; mat.needsUpdate = true; }));
    const card = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch).translate(0, MOVER.up - ch / 2, 0), mat);
    card.renderOrder = -3; g.add(card); movers.push([g, i]);
  });
  return { group, light: T.light, movers, picture, ready: Promise.all(waits).catch(() => {}), air: T.air() };
}
export const MOVER = { over: 0.8, up: 1.4, down: 3 };

// The scenery of Holo Range: a night city seen from a wet rooftop. Lit windows and haze are added in render.py.

import { slab, rng } from '/games/kit/gfx.js';
import { skyTexture } from '/games/kit/scenery.js';
import { THREE, tint, merge, collector, box, tower, picture } from '../parts.js';

export const SIGNS = [['CHAI 24/7', '#ffb52e', -17, 3.2, -31, 0.35, 9], ['ARCADE', '#39e0ff', 18, 5, -31, -0.35, 9], ['HOTEL ORBIT', '#ff5fc0', -20.6, 9.5, -36, 0.3, 11], ['NOODLES', '#7dff8a', 22.6, -1.5, -37, -0.4, 9]];

export function build() {
  const { parts, add } = collector(), r = rng(17), tones = ['#4a4470', '#5a3a6a', '#35507a', '#44396a', '#5a4a58'];
  for (let row = 0; row < 5; row++) for (let i = -10; i <= 10; i++) {
    const gap = Math.abs(i) < 2 ? 0.42 : 1, w = 6 + r() * 5, h = (28 + r() * 30 + row * 9) * gap, x = i * 12 + (r() - 0.5) * 5, z = -46 - row * 34 - r() * 10, c = tones[Math.floor(r() * 5)], q = Math.floor(r() * 50);
    add('tower', tower(x, -30, z, w, h, w, c, q));
    const step = r();
    if (step < 0.6) add('tower', tower(x, -30 + h, z, w * 0.68, 2 + r() * 5, w * 0.68, c, q + 3));
    const roof = [];
    for (let k = 0; k < 4; k++) roof.push(box(0.6 + r() * 1.2, 0.5 + r() * 1.3, 0.6 + r(), 0.05, x + (r() - 0.5) * w * 0.8, -30 + h + 1.2, z + (r() - 0.5) * w * 0.8, 2));
    add('dark', tint(merge(roof), '#1c1830'));
    for (const e of [-1, 1]) add('dark', tint(box(0.18, h, 0.3, 0.03, x + e * w * 0.5, -30 + h, z + w * 0.5, 1), '#2a2444'));
    if (r() < 0.45) { const mast = new THREE.CylinderGeometry(0.05, 0.12, 6, 8); mast.translate(x, -30 + h + 5, z); add('dark', tint(mast, '#2a2444')); const lamp = new THREE.SphereGeometry(0.22, 12, 8); lamp.translate(x, -30 + h + 8.1, z); add('glow', tint(lamp, '#ff2a3a')); }
    if (r() < 0.4) add('glow', tint(box(0.16, h * 0.7, 0.16, 0.04, x + (r() < 0.5 ? -1 : 1) * w * 0.51, -30 + h * 0.95, z + w * 0.52, 1), ['#ff4fb8', '#39e0ff', '#a060ff', '#ffb040'][Math.floor(r() * 4)]));
  }
  // Frames behind the neon signs.
  for (const [, , x, y, z, ry, w] of SIGNS) { const f = slab(w * 1.04, w / 4 * 1.12, 0.5, 0.12); f.translate(0, -w / 8 * 1.12, -0.3); f.rotateY(ry); f.translate(x, y, z); add('dark', tint(f, '#14102a')); }

  // Our rooftop: wet tiles, a parapet with neon tubes, pipes and vents.
  for (let i = -8; i <= 8; i++) add('deck', tint(box(2.46, 0.6, 5.8, 0.04, i * 2.5, -5.25, 0.4, 3), '#2b2748'));
  add('dark', tint(box(42, 0.55, 0.45, 0.08, 0, -4.95, 3.15), '#2a2448'));
  for (const [y, c] of [[-4.93, '#ff4fb8'], [-5.2, '#39e0ff']]) { const t = new THREE.CylinderGeometry(0.035, 0.035, 42, 16); t.rotateZ(Math.PI / 2); t.translate(0, y, 3.42); add('glow', tint(t, c)); }
  for (const s of [-1, 1]) {
    const vent = [box(1.5, 1.1, 1.2, 0.08, s * 8.1, -4.15, -1.2)]; for (let k = 0; k < 6; k++) vent.push(box(1.3, 0.06, 0.1, 0.02, s * 8.1, -4.35 - k * 0.14, -0.58, 1)); add('dark', tint(merge(vent), '#3c365e'));
    const pipe = new THREE.TorusGeometry(0.5, 0.1, 16, 40, Math.PI); pipe.translate(s * 6.4, -4.9, -1.3); add('dark', tint(pipe, '#4a4470'));
  }
  return parts;
}

export const images = () => ({
  sky: skyTexture({ stops: [[0, '#0b0a2c'], [0.45, '#2c1a6a'], [0.78, '#8a2f94'], [1, '#ff7a9a']], sun: [0.5, 0.47, 92, '#ffc0d8', 'rgba(255,140,200,.55)'], clouds: '#d070d0', cloudAlpha: 0.45, stars: 520, hills: ['#4a2478'], city: '#22104a', horizon: 0.62, seed: 31 }).image.toDataURL('image/png'),
  ...Object.fromEntries(SIGNS.map(([text, color], i) => [`sign${i}`, picture(1024, 256, (g, W, H) => {
    g.fillStyle = '#080512'; g.fillRect(0, 0, W, H); g.strokeStyle = color; g.lineWidth = 12; g.beginPath(); g.roundRect(18, 18, W - 36, H - 36, 46); g.stroke();
    g.font = '800 164px "Baloo 2"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = color; g.shadowBlur = 30; g.fillStyle = color; g.fillText(text, W / 2, H / 2 + 16); g.shadowBlur = 0; g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.strokeText(text, W / 2, H / 2 + 16);
  })])),
});

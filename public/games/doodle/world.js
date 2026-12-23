// Doodle Board backdrop: a framed chalkboard on a painted brick wall, with chalk on the ledge.

import { Still, THREE, paint, rng, at } from '../kit/still.js';
import { BG } from './board.js';

export function buildRoom(A) {
  const s = new Still({ fill: ['#fff4e4', '#a87a60', 0.95], key: '#ffe6c0' }), r = rng(5);
  const bricks = (bump) => paint(2048, 1152, (g, w, h) => {
    g.fillStyle = bump ? '#000' : '#c08a72'; g.fillRect(0, 0, w, h);
    const bw = 128, bh = 48;
    for (let j = 0; j < h / bh; j++) for (let i = -1; i < w / bw + 1; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * bh, k = rng(i * 91 + j * 17 + 5)();
      g.fillStyle = bump ? `hsl(0,0%,${62 + k * 34}%)` : `hsl(${14 + k * 8},${40 + k * 8}%,${50 + k * 9}%)`;
      g.beginPath(); g.roundRect(x + 4, y + 4, bw - 8, bh - 8, 6); g.fill();
    }
    for (let i = 0; i < 26000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.07)'; g.fillRect(r() * w, r() * h, 3, 2); }
  }, { srgb: !bump });
  s.add(new THREE.PlaneGeometry(20, 11.25), 960, 540, 0, { mat: new THREE.MeshStandardMaterial({ map: bricks(false), bumpMap: bricks(true), bumpScale: 3, roughness: 0.9 }), shadow: false });

  const cx = A.x + A.w / 2, cy = A.y + A.h / 2, F = 34;
  s.board(cx, cy, A.w + F * 2, A.h + F * 2, 0.16, '#6a3818', { z: 0 });
  const rail = { roughness: 0.38, r: 0.1, z: 0.05 };
  s.board(cx, A.y - F / 2, A.w + F * 2 + 8, F, 0.42, '#b06a34', rail); s.board(cx, A.y + A.h + F / 2, A.w + F * 2 + 8, F, 0.42, '#b06a34', rail);
  s.board(A.x - F / 2, cy, F, A.h + F * 2, 0.42, '#a8622e', rail); s.board(A.x + A.w + F / 2, cy, F, A.h + F * 2, 0.42, '#a8622e', rail);
  for (const x of [A.x - F / 2, A.x + A.w + F / 2]) for (const y of [A.y - F / 2, A.y + A.h + F / 2]) s.add(new THREE.SphereGeometry(0.09, 16, 10), x, y, 0.46, { color: '#ffd68a', metalness: 0.9, roughness: 0.25 });
  s.board(cx, cy, A.w, A.h, 0.02, BG, { z: 0.16, r: 0.005, roughness: 0.95 });
  // Ledge with chalk and a felt duster.
  const ly = A.y + A.h + F + 14;
  s.board(cx, ly, A.w * 0.72, 24, 0.75, '#c47c40', { r: 0.08, roughness: 0.4 });
  ['#ffffff', '#ffd23f', '#ff7ab8', '#6ae0ff', '#8aff8a', '#ff9a4a', '#c9a0ff'].forEach((c, i) => { const m = s.chalk(cx - 420 + i * 98 + (i % 2) * 8, ly - 16, c, Math.PI / 2 + (r() - 0.5) * 0.14); m.position.z = 0.6; });
  s.board(cx + 440, ly - 24, 150, 22, 0.5, '#4a4458', { z: 0.2, r: 0.06, roughness: 1 }); s.board(cx + 440, ly - 42, 150, 18, 0.55, '#e8a050', { z: 0.2, r: 0.06 });
  // Fairy lights along the top.
  const pts = [], cols = ['#ffe28a', '#ff8ab8', '#8ae8ff', '#b0ff9a'];
  for (let i = 0; i <= 80; i++) { const k = i / 80, seg = (k * 5) % 1; pts.push(new THREE.Vector3(...at(-20 + k * 1960, 6 + Math.sin(seg * Math.PI) * 34, 0.25))); }
  s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.018, 5), 960, 540, 0, { color: '#3a2a30' });
  for (let i = 1; i < 28; i++) { const p = pts[Math.round((i / 28) * 80)], b = new THREE.SphereGeometry(0.085, 14, 10); b.scale(0.85, 1.25, 0.85); const m = s.add(b, 0, 0, 0, { mat: new THREE.MeshStandardMaterial({ color: cols[i % 4], emissive: cols[i % 4], emissiveIntensity: 0.9, roughness: 0.3 }) }); m.position.set(p.x, p.y - 0.11, 0.3); }
  s.shoot();
}

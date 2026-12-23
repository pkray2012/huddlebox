// Sketch Clash backdrop: a sheet of paper taped to an artist's desk, with pens and pencils around it.

import { Still, THREE, paint, rng } from '../kit/still.js';

export const PAPER = '#fffdf6';

export function buildDesk(A) {
  const s = new Still({ fill: ['#ffffff', '#c89a80', 0.85] }), r = rng(8);
  s.wood(960, 540, 2000, 1125, ['#d98a4e', '#efb277', '#f8cc98'], { planks: 6, rings: 5, seed: 12 });
  // A cutting mat under the sheet.
  const mat = paint(1024, 768, (g, w, h) => {
    g.fillStyle = '#2f9c94'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(220,255,245,.35)';
    for (let i = 0; i <= 32; i++) { g.lineWidth = i % 4 ? 1 : 2.5; g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
  });
  const cx = A.x + A.w / 2, cy = A.y + A.h / 2;
  s.board(cx - 6, cy + 8, A.w + 76, A.h + 66, 0.05, '#258078', { r: 0.02, rot: 0.006 });
  const top = s.add(new THREE.PlaneGeometry((A.w + 60) / 100, (A.h + 50) / 100), cx - 6, cy + 8, 0.056, { mat: new THREE.MeshStandardMaterial({ map: mat, roughness: 0.8 }), shadow: false, rot: 0.006 }); void top;
  s.board(cx + 8, cy + 8, A.w + 6, A.h + 4, 0.02, '#e9e2d2', { z: 0.06, r: 0.008, rot: -0.007 });
  s.board(cx, cy, A.w + 12, A.h + 12, 0.03, PAPER, { z: 0.09, r: 0.01, roughness: 0.9, emissive: '#fffdf6', emissiveIntensity: 0.12 });
  // Washi tape on the corners.
  [[A.x + 14, A.y + 12, 0.7, '#ff7ab0'], [A.x + A.w - 14, A.y + 12, -0.7, '#ffce4a'], [A.x + 14, A.y + A.h - 12, -0.7, '#5ac8ff'], [A.x + A.w - 14, A.y + A.h - 12, 0.7, '#8ae07a']].forEach(([x, y, a, c]) => s.board(x, y, 118, 38, 0.012, c, { z: 0.12, r: 0.004, rot: a, transparent: true, opacity: 0.86 }));
  // Tools lie around the edges, some of them running off the desk.
  s.pencil(20, 1090, 300, '#ff5a6a', 0.35); s.pencil(66, 1130, 420, '#3f8cff', 0.12);
  s.marker(1262, 1110, '#ff4fa8', 0.05); s.marker(1330, 1130, '#ffb52e', -0.12); s.marker(1398, 1150, '#2ec8a8', 0.08);
  s.pencil(1500, 1052, 330, '#ffc53d', -1.52); s.pencil(1560, 1078, 330, '#8a5aff', -1.6);
  s.board(1874, 1010, 86, 130, 0.3, '#ffffff', { r: 0.08, rot: 0.3 }); s.board(1868, 1034, 90, 88, 0.33, '#4a7aff', { r: 0.03, rot: 0.3 });
  for (let i = 0; i < 9; i++) { const g = new THREE.TorusGeometry(0.1 + r() * 0.05, 0.022, 6, 16, 3.6); s.add(g, 1236 + r() * 20, 220 + i * 90, 0.03, { color: ['#f2cf9c', '#ff8a9a', '#8ac8ff'][i % 3], rot: r() * 6 }); }
  s.shoot();
}

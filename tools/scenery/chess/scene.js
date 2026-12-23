// The scenery of Chess: a marble and walnut board on a study table, with a book, a cup of tea and a pen.

import { slab, paintMarble, rng } from '/games/kit/gfx.js';
import { THREE, tint, merge, collector, box, lathe, matrix, picture } from '../parts.js';

export function build() {
  const { parts, add } = collector(), T = -0.52; // height of the table
  // Table: planks along x.
  for (let i = 0; i < 9; i++) add('table', tint(box(46, 0.5, 2.78, 0.04, (i * 7.3) % 5, T, -13 + i * 2.8, 4), ['#4a2614', '#53301a', '#40200f'][i % 3]));

  // Board.
  add('walnut', tint(box(10.1, 0.22, 10.1, 0.09, 0, T + 0.2, 0, 10), '#5b2f18'));
  add('walnut', tint(box(9.7, 0.4, 9.7, 0.1, 0, -0.05, 0, 10), '#6d3a1d'));
  for (const [w, d, x, z] of [[9.56, 0.72, 0, -4.42], [9.56, 0.72, 0, 4.42], [0.72, 8.1, -4.42, 0], [0.72, 8.1, 4.42, 0]]) add('walnut', tint(box(w, 0.3, d, 0.05, x, 0.012, z, 8), '#7a4222'));
  const brass = [];
  for (const s of [-1, 1]) for (const [o, t] of [[4.045, 0.05], [4.72, 0.025]]) brass.push(box(o * 2 + t, 0.05, t, 0.008, 0, 0.018, s * o, 3), box(t, 0.05, o * 2 + t, 0.008, s * o, 0.018, 0, 3));
  add('brass', tint(merge(brass), '#e6b052'));
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const c = lathe([[0, 0.09], [0.08, 0.085], [0.15, 0.05], [0.2, 0.02], [0.22, 0]]); c.translate(x * 4.42, 0.005, z * 4.42); add('brass', tint(c, '#e6b052')); }
  const r = rng(2);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const white = (x + y) % 2 === 0, c = new THREE.Color(white ? '#f3e8d4' : '#6a3322').multiplyScalar(0.92 + r() * 0.14);
    add(white ? 'light' : 'dark', tint(box(0.988, 0.12, 0.988, 0.018, x - 3.5, 0, y - 3.5, 5), c));
  }

  // Trays for captured pieces, beside the board: their floor is where those pieces stand.
  add('velvet', tint(box(1.62, 0.1, 9.1, 0.03, -5.84, -0.51, 0), '#1d5a3c'));
  for (const x of [-6.7, -5.13]) add('walnut', tint(box(0.1, 0.3, 9.3, 0.04, x, -0.4, 0), '#6d3a1d'));
  for (const z of [-4.62, 4.62]) add('walnut', tint(box(1.66, 0.3, 0.1, 0.04, -5.91, -0.4, z), '#6d3a1d'));

  // A cup of tea.
  const cup = lathe([[0, 0.06], [0.42, 0.06], [0.44, 0.1], [0.42, 0.14], [0.62, 0.3], [0.82, 0.62], [0.9, 1.0], [0.94, 1.08], [0.9, 1.07], [0.84, 0.98], [0.76, 0.62], [0.5, 0.3], [0, 0.24]]);
  const saucer = lathe([[0, 0.02], [0.6, 0.02], [0.75, 0.05], [1.2, 0.14], [1.42, 0.22], [1.45, 0.24], [1.4, 0.25], [1.1, 0.17], [0.6, 0.08], [0, 0.07]]);
  const handle = new THREE.TorusGeometry(0.3, 0.06, 20, 60, 4); handle.scale(1, 1.1, 1); handle.rotateZ(-2); handle.translate(1.0, 0.66, 0);
  const tea = new THREE.CircleGeometry(0.85, 80); tea.rotateX(-Math.PI / 2); tea.translate(0, 0.9, 0);
  const at = [matrix(8.4, T, -4.4, { ry: 0.6 })];
  add('china', tint(merge([cup, saucer, handle]), '#f8f4ec'), at); add('tea', tint(tea, '#8a3408'), at);
  const rims = [[0.925, 1.085], [1.44, 0.247]].map(([q, y]) => { const t = new THREE.TorusGeometry(q, 0.022, 12, 120); t.rotateX(Math.PI / 2); t.translate(0, y, 0); return t; });
  add('brass', tint(merge(rims), '#e6b052'), at);

  // Two old books.
  const book = (w, h, d, color, x, y, z, ry) => {
    const m = [matrix(x, y, z, { ry })], cover = [box(w, 0.09, d, 0.03, 0, h, 0, 4), box(w, 0.09, d, 0.03, 0, 0.09, 0, 4)], spine = slab(0.16, h, d, 0.07, 6); spine.translate(-w / 2 + 0.03, 0, 0); cover.push(spine);
    add('leather', tint(merge(cover), color), m);
    add('pages', tint(box(w - 0.18, h - 0.16, d - 0.2, 0.02, 0.02, h - 0.08, 0, 2), '#eadcb8'), m);
    const g = [];
    for (const [a, b] of [[0.2, 0.03], [0.32, 0.015]]) for (const s of [-1, 1]) g.push(box(w - a * 2, 0.02, b, 0.004, 0.06, h + 0.006, s * (d / 2 - a), 2), box(b, 0.02, d - a * 2, 0.004, 0.06 + s * (w / 2 - a), h + 0.006, 0, 2));
    const star = lathe([[0, 0.012], [0.34, 0.01], [0.36, 0]], { crisp: true, seg: 6 }); star.translate(0.06, h, 0); g.push(star);
    const ringg = new THREE.TorusGeometry(0.55, 0.018, 8, 80); ringg.rotateX(Math.PI / 2); ringg.translate(0.06, h, 0); g.push(ringg);
    add('brass', tint(merge(g), '#d8a040'), m);
  };
  book(3.1, 0.62, 4.1, '#7a1a22', -9.2, T, -4.7, 0.2); book(2.7, 0.48, 3.6, '#174a48', -9.1, T + 0.62, -4.8, -0.1);
  // A pen across the near corner.
  const pen = lathe([[0, 0], [0.03, 0.05], [0.07, 0.35], [0.1, 0.42], [0.11, 1.4], [0.12, 1.45], [0.12, 2.7], [0.09, 2.84], [0, 2.88]], { seg: 48 }), lay = [new THREE.Matrix4().fromArray(matrix(11.4, T + 0.12, 4.9, { ry: 0.35 })).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).elements.slice()];
  add('china', tint(pen, '#10141c'), lay);
  const bands = [1.43, 1.6, 2.66].map((y) => { const t = new THREE.TorusGeometry(0.118, 0.018, 10, 48); t.rotateX(Math.PI / 2); t.translate(0, y, 0); return t; }); const clip = slab(0.05, 1, 0.03, 0.01); clip.translate(0, 1.65, 0.14); bands.push(clip);
  add('brass', tint(merge(bands), '#e6b052'), lay);
  return parts;
}

export const images = () => ({
  marks: picture(2912, 2912, (g, N) => { // board letters, 9.1 units wide
    const u = N / 9.1, o = 0.55 * u;
    g.fillStyle = '#f0c678'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${u * 0.27}px "Baloo 2"`;
    for (let i = 0; i < 8; i++) { g.fillText('abcdefgh'[i], o + (i + 0.5) * u, N - 0.23 * u); g.fillText(String(8 - i), 0.23 * u, o + (i + 0.5) * u + 0.02 * u); }
  }),
});

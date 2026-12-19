// Card and chip art shared by the TV (canvas) and the phone (SVG markup).
// Suits are vector paths, so they look the same everywhere (no emoji fonts).

import { rankLabel } from './rules.js';

export const GOLD = '#f5c451';
export const GOLD_DEEP = '#b8862b';
export const IVORY = '#fbf6ea';
export const RED = '#c8243b';
export const INK = '#17131c';

/** Suit paths in a 100x100 box: spades, hearts, diamonds, clubs. */
export const SUIT_PATHS = [
  'M50 4C38 22 8 38 8 60c0 14 11 23 23 23 8 0 14-4 17-9-1 9-5 16-13 22h30c-8-6-12-13-13-22 3 5 9 9 17 9 12 0 23-9 23-23C92 38 62 22 50 4z',
  'M50 92C22 70 5 53 5 32 5 16 17 6 31 6c9 0 16 5 19 13 3-8 10-13 19-13 14 0 26 10 26 26 0 21-17 38-45 60z',
  'M50 3 87 50 50 97 13 50z',
  'M50 5a20 20 0 0 0-17 31 20 20 0 1 0 15 30c-1 11-5 18-13 25h30c-8-7-12-14-13-25a20 20 0 1 0 15-30A20 20 0 0 0 50 5z',
];
export const isRed = (s) => s === 1 || s === 2;
export const suitColor = (s) => (isRed(s) ? RED : INK);

/** Indian digit grouping: 1,00,000. */
export const fmt = (n) => (n === Infinity || n == null ? 'No limit' : Math.round(n).toLocaleString('en-IN'));

// ---- Phone: SVG markup -----------------------------------------------------------------

export const suitSvg = (s, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="${SUIT_PATHS[s]}"/></svg>`;

/** A face-up card as HTML (styled by phone.css). */
export function cardHtml(c) {
  const r = rankLabel(c.r);
  const face = c.r >= 11 && c.r <= 13;
  const centre = face
    ? `<div class="court"><b>${r}</b>${suitSvg(c.s)}</div>`
    : c.r === 14 ? `<div class="ace">${suitSvg(c.s)}</div>` : `<div class="pip">${suitSvg(c.s)}</div>`;
  return `<div class="corner tl"><b>${r}</b>${suitSvg(c.s)}</div>${centre}<div class="corner br"><b>${r}</b>${suitSvg(c.s)}</div>`;
}

// ---- TV: canvas sprites -------------------------------------------------------------------

const paths = typeof Path2D !== 'undefined' ? SUIT_PATHS.map((d) => new Path2D(d)) : [];
const cache = new Map();

export function drawSuit(g, s, x, y, size, color = suitColor(s)) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 100, size / 100);
  g.fillStyle = color;
  g.fill(paths[s]);
  g.restore();
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const SERIF = 'Georgia, "Noto Serif", "Times New Roman", serif';

/** A face-up card image, w x h (cached). */
export function cardImage(c, w, h) {
  const key = `${c.r}${c.s}:${w}`;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  const pad = 6;
  cv.width = w + pad * 2; cv.height = h + pad * 2;
  const g = cv.getContext('2d');
  g.translate(pad, pad);
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
  rr(g, 0, 0, w, h, w * 0.1);
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#fffdf7'); grad.addColorStop(1, '#efe6d2');
  g.fillStyle = grad; g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(120,90,40,.45)'; g.lineWidth = 1.5; g.stroke();
  const col = suitColor(c.s);
  const r = rankLabel(c.r);
  g.fillStyle = col;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `700 ${Math.round(w * 0.3)}px ${SERIF}`;
  const cx = w * 0.19;
  g.fillText(r, cx, h * 0.25);
  drawSuit(g, c.s, cx, h * 0.36, w * 0.2);
  g.save(); g.translate(w, h); g.rotate(Math.PI);
  g.fillText(r, cx, h * 0.25);
  drawSuit(g, c.s, cx, h * 0.36, w * 0.2);
  g.restore();
  if (c.r >= 11 && c.r <= 13) {
    // Court cards: a gold frame with a big serif letter.
    rr(g, w * 0.3, h * 0.2, w * 0.4, h * 0.6, 6);
    const fg = g.createLinearGradient(0, h * 0.2, 0, h * 0.8);
    fg.addColorStop(0, isRed(c.s) ? '#fbe3e3' : '#e6e3ef'); fg.addColorStop(1, '#f6ecd0');
    g.fillStyle = fg; g.fill();
    g.strokeStyle = GOLD_DEEP; g.lineWidth = 2; g.stroke();
    g.fillStyle = col;
    g.font = `700 ${Math.round(w * 0.32)}px ${SERIF}`;
    g.fillText(r, w / 2, h * 0.53);
    drawSuit(g, c.s, w / 2, h * 0.66, w * 0.17);
  } else {
    drawSuit(g, c.s, w / 2, h / 2, w * (c.r === 14 ? 0.5 : 0.36));
  }
  cache.set(key, cv);
  return cv;
}

/** The card back: deep maroon with a gold lattice and medallion. */
export function backImage(w, h) {
  const key = `back:${w}`;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  const pad = 6;
  cv.width = w + pad * 2; cv.height = h + pad * 2;
  const g = cv.getContext('2d');
  g.translate(pad, pad);
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
  rr(g, 0, 0, w, h, w * 0.1);
  g.fillStyle = '#fbf6ea'; g.fill();
  g.shadowColor = 'transparent';
  const m = w * 0.07;
  rr(g, m, m, w - m * 2, h - m * 2, w * 0.06);
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#7a1430'); grad.addColorStop(1, '#3d0718');
  g.fillStyle = grad; g.fill();
  g.save(); g.clip();
  g.strokeStyle = 'rgba(245,196,81,.35)'; g.lineWidth = 1;
  const step = w * 0.16;
  g.beginPath();
  for (let k = -h; k < w + h; k += step) { g.moveTo(k, 0); g.lineTo(k + h, h); g.moveTo(k, h); g.lineTo(k + h, 0); }
  g.stroke();
  g.restore();
  g.strokeStyle = GOLD; g.lineWidth = 1.5;
  rr(g, m + 3, m + 3, w - m * 2 - 6, h - m * 2 - 6, w * 0.05); g.stroke();
  // Medallion.
  g.beginPath(); g.arc(w / 2, h / 2, w * 0.2, 0, Math.PI * 2);
  g.fillStyle = '#3d0718'; g.fill(); g.strokeStyle = GOLD; g.lineWidth = 2; g.stroke();
  drawSuit(g, 0, w / 2, h / 2 + 1, w * 0.2, GOLD);
  cache.set(key, cv);
  return cv;
}

export const CHIP_COLORS = ['#d23a4a', '#2d6fd6', '#1f9d63', '#26222e', '#e0a92e', '#8a3fd1'];

/** A casino chip seen from the top, d pixels wide (cached). */
export function chipImage(color, d) {
  const key = `chip:${color}:${d}`;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = d + 4;
  const g = cv.getContext('2d');
  const r = d / 2, c = r + 2;
  g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke();
  // Edge stripes.
  g.fillStyle = '#fff';
  for (let k = 0; k < 6; k++) {
    g.save(); g.translate(c, c); g.rotate((k * Math.PI) / 3);
    g.fillRect(-r * 0.12, -r, r * 0.24, r * 0.26);
    g.restore();
  }
  g.beginPath(); g.arc(c, c, r * 0.62, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.setLineDash([3, 3]); g.lineWidth = 1.5; g.stroke();
  g.setLineDash([]);
  g.beginPath(); g.arc(c, c, r * 0.5, 0, Math.PI * 2);
  const ig = g.createRadialGradient(c - r * 0.2, c - r * 0.2, 1, c, c, r * 0.5);
  ig.addColorStop(0, 'rgba(255,255,255,.35)'); ig.addColorStop(1, 'rgba(255,255,255,.05)');
  g.fillStyle = ig; g.fill();
  cache.set(key, cv);
  return cv;
}

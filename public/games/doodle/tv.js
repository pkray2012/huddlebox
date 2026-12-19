// Doodle Board, TV side: a big shared canvas. Everyone in the room can draw
// on it from their phone. No turns, no scores, no timer.

import { Hub } from '/sdk/tv.js';
import { NEON, createStage, loop, backdrop, withAlpha, roundRect, glow, mountTvChrome, renderLobby, toast } from '../kit/tv.js';
import { BW, BH, cleanStroke, paint, repaint, pointCount, snapshotParts, MAX_POINTS } from './board.js';

const COLOR = NEON.yellow;
mountTvChrome({ title: 'Doodle Board', color: COLOR });
renderLobby(false, new Map());

// Board area on the TV: 16:9, as big as fits under the title bar.
const TOP = 96, PAD = 24;
const A = { h: 1080 - TOP - PAD };
A.w = Math.round((A.h * BW) / BH);
A.x = Math.round((1920 - A.w) / 2);
A.y = TOP;
const K = A.w / BW;

const { ctx } = createStage(document.getElementById('stage'));
const bg = backdrop({ tint: COLOR });
const art = document.createElement('canvas');
art.width = A.w; art.height = A.h;
const actx = art.getContext('2d', { alpha: false });
const hub = new Hub();

let strokes = [];                 // in drawing order, each with s = slot
const players = new Map();        // slot -> { name, color, pen: { x, y, at } }
let quietJoins = true;

repaint(actx, strokes, K);

function redraw() { repaint(actx, strokes, K); }

/** Keep the board from growing forever: drop the oldest strokes. */
function trim() {
  let n = pointCount(strokes), dropped = false;
  while (n > MAX_POINTS && strokes.length > 1) { n -= strokes.shift().p.length; dropped = true; }
  if (dropped) redraw();
}

function others(slot, msg) {
  for (const p of players.keys()) if (p !== slot) hub.send(p, msg);
}

/** Send the whole drawing to one phone, in parts that fit a message. */
function sendBoard(slot) {
  const parts = snapshotParts(strokes);
  parts.forEach((list, i) => hub.send(slot, { t: 'board', part: i, of: parts.length, strokes: list }));
}

hub.on('stroke', (slot, m) => {
  const piece = cleanStroke(m);
  if (!piece || !players.has(slot)) return;
  piece.id = `${slot}.${piece.id}`;
  let s = strokes.find((x) => x.id === piece.id);
  let from = 0;
  if (!s) { s = { ...piece, s: slot, p: [] }; strokes.push(s); }
  from = s.p.length;
  s.p.push(...piece.p);
  paint(actx, s, from, K);
  const pl = players.get(slot);
  const n = piece.p.length;
  if (n >= 2) pl.pen = { x: piece.p[n - 2], y: piece.p[n - 1], at: performance.now() };
  others(slot, { t: 'stroke', id: s.id, s: slot, c: s.c, w: s.w, p: piece.p, cont: from > 0 });
  if (!from) trim();
});

hub.on('undo', (slot) => {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].s === slot) {
      const [gone] = strokes.splice(i, 1);
      redraw();
      hub.broadcast({ t: 'undo', id: gone.id });
      return;
    }
  }
});

hub.on('clear', (slot) => {
  strokes = [];
  redraw();
  hub.broadcast({ t: 'clear' });
  const p = players.get(slot);
  if (p && players.size > 1) toast(`${p.name} cleared the board`, p.color);
});

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  players.set(p.slot, { name: p.name, color: p.color, pen: null });
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  sendBoard(p.slot);
});
hub.on('rejoin', (p) => sendBoard(p.slot));
hub.on('leave', (p) => { players.delete(p.slot); toast(`${p.name} left`, p.color); });
hub.connect();

// ---- Rendering -----------------------------------------------------------------------------

loop(() => {
  ctx.drawImage(bg, 0, 0);
  // Frame.
  ctx.fillStyle = withAlpha(COLOR, 0.25);
  roundRect(ctx, A.x - 6, A.y - 6, A.w + 12, A.h + 12, 18); ctx.fill();
  ctx.drawImage(art, A.x, A.y);

  // Title and who is here.
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillStyle = COLOR;
  ctx.fillText('DOODLE BOARD', A.x, 68);
  ctx.textAlign = 'right';
  ctx.font = '700 26px system-ui, sans-serif';
  let x = A.x + A.w;
  for (const p of [...players.values()].reverse()) {
    ctx.fillStyle = p.color;
    ctx.fillText(p.name, x, 64);
    x -= ctx.measureText(p.name).width + 18;
    ctx.beginPath(); ctx.arc(x, 55, 8, 0, Math.PI * 2); ctx.fill();
    x -= 30;
  }

  // Empty board hint.
  if (!strokes.length) {
    ctx.textAlign = 'center';
    ctx.fillStyle = NEON.muted;
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(players.size ? 'Draw on your phone' : 'Join with your phone to draw', A.x + A.w / 2, A.y + A.h / 2);
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.fillText('Pick colours and brush size on the right side of your phone', A.x + A.w / 2, A.y + A.h / 2 + 50);
  }

  // A soft glow where each person is drawing right now.
  const now = performance.now();
  for (const p of players.values()) {
    if (!p.pen) continue;
    const age = (now - p.pen.at) / 1000;
    if (age > 0.6) continue;
    ctx.globalAlpha = 1 - age / 0.6;
    glow(ctx, A.x + p.pen.x * K, A.y + p.pen.y * K, p.color, 34);
    ctx.globalAlpha = 1;
  }
});

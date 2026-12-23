// Doodle Board, TV side: a big shared canvas. Everyone in the room can draw
// on it from their phone. No turns, no scores, no timer.

import { Hub } from '/sdk/tv.js';
import { NEON, loop, mountTvChrome, renderLobby, toast, escapeHtml } from '../kit/tv.js';
import { hudEl, put, avatar } from '../kit/hud.js';
import { buildRoom } from './world.js';
import { BW, BH, cleanStroke, paint, repaint, pointCount, snapshotParts, MAX_POINTS } from './board.js';

const COLOR = NEON.yellow;
mountTvChrome({ title: 'Doodle Board', color: COLOR });
renderLobby(false, new Map());

// Board area on the TV, 16:9 inside the chalkboard frame.
const A = { x: 184, y: 92, w: 1552, h: 873 };
const K = A.w / BW;
buildRoom(A);

const art = document.createElement('canvas');
art.id = 'art';
art.width = A.w; art.height = A.h;
document.body.appendChild(art);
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

const title = hudEl('board-title');
title.textContent = 'Doodle Board';
const who = hudEl('who-row');
const hint = hudEl('empty-hint');
const pens = new Map();   // slot -> the name tag that follows a player's chalk

loop(() => {
  put(who, [...players.values()].map((p) => `<span>${avatar(p.name, p.color)}${escapeHtml(p.name)}</span>`).join(''));
  put(hint, strokes.length ? '' : `<b>${players.size ? 'Draw on your phone' : 'Join with your phone to draw'}</b><p>Everyone draws here together. Pick chalk and brush size on your phone.</p>`);
  const now = performance.now();
  for (const [slot, p] of players) {
    const age = p.pen ? (now - p.pen.at) / 1000 : 9;
    let el = pens.get(slot);
    if (age > 0.9) { if (el) el.style.opacity = 0; continue; }
    if (!el) { el = hudEl('pen'); el.style.setProperty('--c', p.color); el.textContent = p.name; pens.set(slot, el); }
    el.style.opacity = Math.min(1, (0.9 - age) * 4);
    el.style.transform = `translate(${(A.x + p.pen.x * K) / 19.2}vw, ${(A.y + p.pen.y * K) / 19.2}vw)`;
  }
  for (const [slot, el] of pens) if (!players.has(slot)) { el.remove(); pens.delete(slot); }
});

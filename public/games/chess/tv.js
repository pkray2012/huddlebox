// Chess, TV side: the big board for the room. The two players move on their
// phones; everyone else watches. 10-minute clocks keep it a party game.

import { Hub } from '/sdk/tv.js';
import {
  NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx, tone,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { fromFen, legalMoves, apply, status, san, inCheck, colorOf } from './engine.js';
import { PIECES, SIDE_COLOR, SIDE_GLOW, SIDE_NAME } from './pieces.js';

const TITLE = 'Chess';
const COLOR = NEON.cyan;
const CLOCK = Number(new URLSearchParams(location.search).get('clock')) || 10 * 60; // seconds each

mountTvChrome({
  title: TITLE, color: COLOR,
  how: [
    'Two players move on their <b>phones</b>: tap a piece, then a square',
    'Everyone else watches the TV. Winner stays on, next player challenges',
    `Each side has a <b>${CLOCK / 60}-minute</b> clock`,
  ],
});

const B = { x: 480, y: 60, size: 960 };
const S = B.size / 8;
const PATHS = Object.fromEntries(Object.entries(PIECES).map(([k, d]) => [k, new Path2D(d)]));

const { ctx } = createStage(document.getElementById('stage'));
const bg = drawBackground();
const fx = new Particles(300);
const hub = new Hub();

let state = fromFen();
let moves = legalMoves(state);
let phase = 'lobby';            // lobby | play | end
let seats = { w: null, b: null }; // slot per side
let clocks = { w: CLOCK, b: CLOCK };
let last = null;                  // last move, for highlighting
let sanList = [];
let taken = { w: [], b: [] };     // pieces each side has captured
let anim = null;                  // sliding piece
let quietJoins = true;
let queue = [];                   // slots waiting to play next (winner stays on)

function drawBackground() {
  const c = backdrop({ tint: COLOR, grid: 0 });
  const g = c.getContext('2d');
  g.fillStyle = withAlpha(COLOR, 0.25);
  roundRect(g, B.x - 16, B.y - 16, B.size + 32, B.size + 32, 18);
  g.fill();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    g.fillStyle = (r + f) % 2 ? '#141c3a' : '#232e58';
    g.fillRect(B.x + f * S, B.y + r * S, S, S);
  }
  g.font = '700 20px system-ui, sans-serif';
  g.fillStyle = withAlpha(NEON.text, 0.45);
  for (let i = 0; i < 8; i++) {
    g.textAlign = 'center';
    g.fillText('abcdefgh'[i], B.x + i * S + S / 2, B.y + B.size + 13);
    g.fillText(String(8 - i), B.x - 9, B.y + i * S + S / 2 + 7);
  }
  return c;
}

// ---- Flow -----------------------------------------------------------------------------

const nameOf = (side) => hub.players.get(seats[side])?.name ?? SIDE_NAME[side];
const colorOfSide = (side) => hub.players.get(seats[side])?.color ?? SIDE_COLOR[side];

function lobbyHint() {
  return hub.players.size < 2
    ? 'Chess needs 2 players. Others can join to watch and play the winner.'
    : 'Press <b>Start</b> on any phone (or OK on the remote)';
}

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, { hint: lobbyHint() });
  if (next !== 'end') hideResults();
  sync();
}

/** Pick the two players: winner stays on (as Black), the next in line challenges. */
function chooseSeats(winnerSide) {
  const present = new Set(hub.players.keys());
  const prev = [seats.w, seats.b];
  const winner = winnerSide ? seats[winnerSide] : null;
  // The waiting line: everyone here who wasn't just playing.
  queue = queue.filter((s) => present.has(s) && !prev.includes(s));
  for (const s of [...present].sort((x, y) => x - y)) if (!queue.includes(s) && !prev.includes(s)) queue.push(s);
  if (winner != null && present.has(winner)) {
    const loser = prev.find((s) => s !== winner);
    if (loser != null && present.has(loser)) queue.push(loser);
    return { w: queue.shift(), b: winner };
  }
  for (const s of prev) if (s != null && present.has(s)) queue.push(s);
  const [a, b] = queue.splice(0, 2);
  return Math.random() < 0.5 ? { w: a, b } : { w: b, b: a };
}

let lastWinner = null;

function start() {
  if (phase === 'play') return;
  if (hub.players.size < 2) { toast('Chess needs 2 players', NEON.yellow); return; }
  seats = chooseSeats(lastWinner);
  state = fromFen();
  moves = legalMoves(state);
  clocks = { w: CLOCK, b: CLOCK };
  last = null; sanList = []; taken = { w: [], b: [] }; anim = null;
  sfx.go();
  setPhase('play');
  toast(`${nameOf('w')} plays White, ${nameOf('b')} plays Black`, COLOR);
}

function tryMove(slot, msg) {
  if (phase !== 'play' || seats[state.turn] !== slot) return;
  const m = moves.find((x) => x.from === msg.from && x.to === msg.to && (!x.promo || x.promo === (msg.promo || 'q')));
  if (!m) { hub.send(slot, { t: 'notice', text: 'Not a legal move', color: NEON.red }); return; }
  const mover = state.turn;
  const note = san(state, m, moves);
  const piece = state.board[m.from];
  state = apply(state, m);
  moves = legalMoves(state);
  sanList.push(note);
  last = m;
  anim = { piece, from: m.from, to: m.to, t: 0 };
  if (state.captured) {
    taken[mover].push(state.captured);
    const x = B.x + (m.to & 7) * S + S / 2, y = B.y + (m.to >> 3) * S + S / 2;
    setTimeout(() => { fx.burst(x, y, SIDE_GLOW[colorOf(state.captured)], 30, 380, 0.6); sfx.hit(); }, 180);
  } else tone(440, { dur: 0.07, vol: 0.07, type: 'triangle' });
  const st = status(state, moves);
  if (st === 'checkmate') return finish(mover, 'Checkmate');
  if (st !== 'play') return finish(null, { stalemate: 'Stalemate', fifty: '50 moves without a capture', repetition: 'Same position three times', material: 'Not enough pieces to mate' }[st]);
  if (inCheck(state)) { sfx.bad(); hub.send(seats[state.turn], { t: 'buzz', p: [120, 60, 120] }); }
  sync();
}

function resign(slot) {
  if (phase !== 'play') return;
  const side = seats.w === slot ? 'w' : seats.b === slot ? 'b' : null;
  if (side) finish(side === 'w' ? 'b' : 'w', `${nameOf(side)} resigned`);
}

function finish(winnerSide, how) {
  lastWinner = winnerSide;
  const title = winnerSide ? `${nameOf(winnerSide)} wins!` : 'Draw';
  const rows = ['w', 'b'].map((s) => ({
    name: nameOf(s), color: colorOfSide(s), first: s === winnerSide,
    cells: [SIDE_NAME[s], winnerSide ? (s === winnerSide ? 'Win' : 'Loss') : 'Draw', taken[s].length],
  })).sort((a, b) => b.first - a.first);
  showResults({
    title, color: winnerSide ? colorOfSide(winnerSide) : NEON.text,
    columns: ['Side', 'Result', 'Captures'], rows,
    hint: `${how}. ${winnerSide ? 'Winner stays on and plays the next challenger.' : ''} Press <b>Play again</b> on a phone, or OK on the remote.`,
  });
  sfx.win();
  setPhase('end');
  hub.broadcast({ t: 'over', text: `${title}<small>${how}</small>` });
}

/** Board, legal moves and clocks for each phone. */
function sync() {
  for (const slot of hub.players.keys()) {
    const side = seats.w === slot ? 'w' : seats.b === slot ? 'b' : null;
    const mine = phase === 'play' && side === state.turn;
    hub.send(slot, {
      t: 'state', phase, side,
      board: state.board.join(','),
      turn: state.turn,
      moves: mine ? moves.map((m) => [m.from, m.to, m.promo || '']) : [],
      last: last ? [last.from, last.to] : null,
      check: inCheck(state),
      names: { w: nameOf('w'), b: nameOf('b') },
      clocks: { w: Math.ceil(clocks.w), b: Math.ceil(clocks.b) },
    });
  }
}

// ---- Players ----------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (!quietJoins) toast(phase === 'play' ? `${p.name} is watching` : `${p.name} joined`, p.color);
  setPhase(phase);
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); sync(); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  toast(`${p.name} left`, p.color);
  if (phase === 'play' && (seats.w === p.slot || seats.b === p.slot)) {
    const side = seats.w === p.slot ? 'w' : 'b';
    finish(side === 'w' ? 'b' : 'w', `${p.name} left the game`);
    return;
  }
  setPhase(phase);
});
hub.on('move', (slot, m) => tryMove(slot, { from: Number(m.from), to: Number(m.to), promo: String(m.promo || '') }));
hub.on('resign', (slot) => resign(slot));
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e) && phase !== 'play') start(); });
hub.connect();
setPhase('lobby');

// Clocks tick once a second on the phones; smoothly on the TV.
setInterval(() => { if (phase === 'play') sync(); }, 1000);

// ---- Loop --------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'play' && sanList.length > 0) {
    clocks[state.turn] -= dt;
    if (clocks[state.turn] <= 0) { clocks[state.turn] = 0; finish(state.turn === 'w' ? 'b' : 'w', `${nameOf(state.turn)} ran out of time`); }
  }
  if (anim) { anim.t += dt / 0.22; if (anim.t >= 1) anim = null; }
  fx.update(dt);
  draw(now);
});

const sqXY = (s) => ({ x: B.x + (s & 7) * S, y: B.y + (s >> 3) * S });

function drawPiece(p, x, y, size, alpha = 1) {
  const side = colorOf(p);
  glow(ctx, x + size / 2, y + size / 2, SIDE_GLOW[side], size * 0.55);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + size * 0.1, y + size * 0.08);
  ctx.scale(size * 0.008, size * 0.008);
  ctx.fillStyle = SIDE_COLOR[side];
  ctx.fill(PATHS[p.toLowerCase()], 'evenodd');
  ctx.lineWidth = 3;
  ctx.strokeStyle = side === 'w' ? '#39f0ff' : '#ffffff55';
  ctx.stroke(PATHS[p.toLowerCase()]);
  ctx.restore();
}

function draw(now) {
  ctx.drawImage(bg, 0, 0);
  // Last move and check highlights.
  if (last) for (const s of [last.from, last.to]) { const { x, y } = sqXY(s); ctx.fillStyle = withAlpha(COLOR, 0.2); ctx.fillRect(x, y, S, S); }
  if (phase === 'play' && inCheck(state)) {
    const k = state.board.indexOf(state.turn === 'w' ? 'K' : 'k');
    const { x, y } = sqXY(k);
    ctx.fillStyle = withAlpha(NEON.red, 0.35 + Math.sin(now * 8) * 0.15);
    ctx.fillRect(x, y, S, S);
  }
  // Pieces.
  state.board.forEach((p, s) => {
    if (!p || (anim && s === anim.to)) return;
    const { x, y } = sqXY(s);
    drawPiece(p, x, y, S);
  });
  if (anim) {
    const a = sqXY(anim.from), b = sqXY(anim.to), k = 1 - (1 - anim.t) ** 3;
    drawPiece(state.board[anim.to] || anim.piece, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, S);
  }
  fx.draw(ctx);
  drawPanels();
}

function playerCard(side, y) {
  const x = 40, w = 400, active = phase === 'play' && state.turn === side;
  roundRect(ctx, x, y, w, 190, 18);
  ctx.fillStyle = active ? withAlpha(SIDE_GLOW[side], 0.14) : 'rgba(255,255,255,0.04)';
  ctx.fill();
  if (active) { ctx.strokeStyle = SIDE_GLOW[side]; ctx.lineWidth = 3; ctx.stroke(); }
  ctx.textAlign = 'left';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillStyle = NEON.muted;
  ctx.fillText(SIDE_NAME[side].toUpperCase(), x + 24, y + 38);
  ctx.font = '800 38px system-ui, sans-serif';
  ctx.fillStyle = colorOfSide(side);
  ctx.fillText(phase === 'lobby' ? '—' : nameOf(side), x + 24, y + 84);
  // Clock.
  const t = Math.max(0, Math.ceil(clocks[side]));
  ctx.font = '800 44px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = t < 30 && active ? NEON.red : NEON.text;
  ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, x + w - 24, y + 84);
  // Captured pieces.
  taken[side].slice(0, 15).forEach((p, i) => drawPiece(p, x + 18 + i * 25, y + 110, 46, 0.9));
}

function drawPanels() {
  playerCard('b', 60);
  playerCard('w', 830);
  // Status in the middle-left.
  ctx.textAlign = 'left';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillStyle = COLOR;
  ctx.fillText('CHESS', 40, 420);
  if (phase === 'play') {
    ctx.font = '700 32px system-ui, sans-serif';
    ctx.fillStyle = colorOfSide(state.turn);
    ctx.fillText(`${nameOf(state.turn)} to move`, 40, 480);
    if (inCheck(state)) { ctx.fillStyle = NEON.red; ctx.font = '900 40px system-ui, sans-serif'; ctx.fillText('CHECK!', 40, 540); }
  }
  // Moves list on the right.
  const x0 = 1490;
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillStyle = NEON.muted;
  ctx.fillText('MOVES', x0, 100);
  const pairs = [];
  for (let i = 0; i < sanList.length; i += 2) pairs.push([i / 2 + 1, sanList[i], sanList[i + 1] ?? '']);
  pairs.slice(-22).forEach(([n, a, b], i) => {
    const y = 148 + i * 40;
    ctx.fillStyle = NEON.muted; ctx.font = '600 24px ui-monospace, monospace';
    ctx.fillText(`${n}.`, x0, y);
    ctx.fillStyle = NEON.text; ctx.font = '700 26px ui-monospace, monospace';
    ctx.fillText(a, x0 + 70, y);
    ctx.fillText(b, x0 + 230, y);
  });
  // Who's next (winner stays on).
  const waiting = queue.filter((s) => s !== seats.w && s !== seats.b && hub.players.has(s));
  if (waiting.length && phase !== 'lobby') {
    ctx.fillStyle = NEON.muted; ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(`Next up: ${hub.players.get(waiting[0])?.name}`, x0, 1030);
  }
}

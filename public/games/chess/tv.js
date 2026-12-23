// Chess, TV side: the big board for the room. The two players move on their
// phones; everyone else watches. 10-minute clocks keep it a party game.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, tone, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, escapeHtml,
} from '../kit/tv.js';
import { hudEl, put, avatar } from '../kit/hud.js';
import { fromFen, legalMoves, apply, status, san, inCheck, colorOf } from './engine.js';
import { SIDE_COLOR, SIDE_NAME } from './pieces.js';
import { World } from './world.js';

const TITLE = 'Chess';
const COLOR = '#f2bd62';
const CLOCK = Number(new URLSearchParams(location.search).get('clock')) || 10 * 60; // seconds each

mountTvChrome({
  title: TITLE, color: COLOR,
  how: [
    'Two players move on their <b>phones</b>: tap a piece, then a square',
    'Everyone else watches the TV. Winner stays on, next player challenges',
    `Each side has a <b>${CLOCK / 60}-minute</b> clock`,
  ],
});

const world = new World();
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
let fallen = null;                // side whose king has been toppled
let queue = [];                   // slots waiting to play next (winner stays on)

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
  last = null; sanList = []; taken = { w: [], b: [] }; anim = null; fallen = null;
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
    const white = colorOf(state.captured) === 'w';
    setTimeout(() => { world.captured(m.to, white); sfx.hit(); }, 280);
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
  fallen = winnerSide ? (winnerSide === 'w' ? 'b' : 'w') : null;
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
await world.stage.ready; // the board picture, so it's there when the loading screen goes away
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
  if (anim) { anim.t += dt / 0.42; if (anim.t >= 1) anim = null; }
  const checked = phase === 'play' && inCheck(state);
  world.draw({
    board: state.board, anim, taken, fallen,
    last: last && [last.from, last.to],
    checkSq: checked ? state.board.indexOf(state.turn === 'w' ? 'K' : 'k') : null,
  }, dt, now);
  drawPanel(checked);
});

// ---- Side panel ---------------------------------------------------------------------------

const panel = hudEl('side-panel');
panel.innerHTML = '<h1 class="title">Chess</h1><div class="box seat" id="seat-b"></div><div class="box moves"><div class="log" id="moves"></div><p class="next" id="next"></p></div><div class="box seat" id="seat-w"></div>';
const seatEl = { w: document.getElementById('seat-w'), b: document.getElementById('seat-b') };

function drawPanel(checked) {
  for (const side of ['b', 'w']) {
    const active = phase === 'play' && state.turn === side, t = Math.max(0, Math.ceil(clocks[side]));
    const name = phase === 'lobby' ? SIDE_NAME[side] : nameOf(side);
    seatEl[side].classList.toggle('on', active);
    seatEl[side].classList.toggle('check', active && checked);
    put(seatEl[side], `${avatar(name, phase === 'lobby' ? (side === 'w' ? '#f1e3c8' : '#6b5560') : colorOfSide(side))}
      <span><b>${escapeHtml(name)}</b><small>${active ? (checked ? 'In check!' : 'To move') : SIDE_NAME[side]}</small></span>
      <i class="clock${t < 30 && active ? ' low' : ''}">${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</i>`);
  }
  const rows = [];
  for (let i = 0; i < sanList.length; i += 2) rows.push(`<p><i>${i / 2 + 1}</i><b>${sanList[i]}</b><b>${sanList[i + 1] ?? ''}</b></p>`);
  put(document.getElementById('moves'), rows.slice(-9).join('') || '<p class="quiet">Moves appear here</p>');
  const waiting = queue.filter((s) => s !== seats.w && s !== seats.b && hub.players.has(s));
  put(document.getElementById('next'), waiting.length && phase !== 'lobby' ? `Next challenger: <b>${escapeHtml(hub.players.get(waiting[0])?.name ?? '')}</b>` : '');
}

// Snakes & Ladders, TV side. Phones roll the dice; the TV owns the rules,
// rolls the number (so nobody can cheat) and animates every hop.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, Turns, lerp, escapeHtml,
} from '../kit/tv.js';
import { hudEl, put, avatar } from '../kit/hud.js';
import { World, squareAt, snakePath } from './world.js';
import { SIZE, SNAKES, MAX_SIXES, move } from './board.js';

const TITLE = 'Snakes & Ladders';
const COLOR = NEON.green;
const MAX = 6;
const TURN_SECONDS = 20;

mountTvChrome({
  title: TITLE, color: COLOR,
  how: [
    'Roll the dice on your <b>phone</b> (tap or shake)',
    '<b>Ladders</b> lift you up, <b>snakes</b> drag you down',
    'A <b>6</b> rolls again. Land exactly on <b>100</b> to win',
  ],
});

const SNAKE_PATHS = Object.fromEntries(Object.entries(SNAKES).map(([h, t]) => [h, snakePath(+h, t)]));

// ---- State -------------------------------------------------------------------------

const world = new World();
const hub = new Hub();
const turns = new Turns({ limit: TURN_SECONDS });

/** slot -> token { slot, name, color, sq, x, z, h (height), queue: [], hopT, from, sixes, rolls, climbs, bites } */
const tokens = new Map();
let phase = 'lobby';     // lobby | play | end
let busy = false;        // a roll is being animated
let log = [];
let quietJoins = true;

function addToken(p) {
  const at = squareAt(0);
  tokens.set(p.slot, { slot: p.slot, name: p.name, color: p.color, sq: 0, x: at.x, z: at.z, h: 0, tilt: 0, queue: [], hopT: 0, from: null, rolls: 0, climbs: 0, bites: 0 });
}

function say(text, color = NEON.text) {
  log.unshift({ text, color });
  log = log.slice(0, 5);
}

// ---- Flow ----------------------------------------------------------------------------

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, { max: MAX, hint: 'Press <b>Start</b> on any phone (or OK on the remote) when everyone is in' });
  if (next !== 'end') hideResults();
  syncPhones();
}

function start() {
  if (phase === 'play' || tokens.size === 0) return;
  for (const t of tokens.values()) {
    const at = squareAt(0);
    Object.assign(t, { sq: 0, x: at.x, z: at.z, h: 0, tilt: 0, queue: [], from: null, rolls: 0, climbs: 0, bites: 0 });
  }
  turns.reset([...tokens.keys()].sort((a, b) => a - b));
  sixes = 0; busy = false; log = [];
  say('Game on! First to 100 wins', COLOR);
  sfx.go();
  setPhase('play');
}

let sixes = 0;

function roll(slot, auto = false) {
  if (phase !== 'play' || busy || slot !== turns.current) return;
  const t = tokens.get(slot);
  busy = true;
  const n = 1 + Math.floor(Math.random() * 6);
  world.die.roll(n);
  sfx.roll();
  t.rolls++;
  hub.send(slot, { t: 'rolled', n });
  if (auto) say(`${t.name} was too slow, auto-rolled`, NEON.muted);
  // Let the die tumble for a moment, then move.
  setTimeout(() => {
    if (!tokens.has(slot)) return; // left while the die was rolling
    sixes = n === 6 ? sixes + 1 : 0;
    if (sixes >= MAX_SIXES) {
      say(`${t.name} rolled three 6s. Turn over!`, NEON.orange);
      sfx.bad();
      sixes = 0;
      nextTurn();
      return;
    }
    const m = move(t.sq, n);
    for (const sq of m.path) t.queue.push({ to: sq, dur: 0.17 });
    if (m.jump) t.queue.push({ to: m.end, dur: m.jump === 'ladder' ? 0.8 : 1.1, jump: m.jump, head: m.landed });
    t.onDone = () => afterMove(t, n, m);
  }, 650);
}

function afterMove(t, n, m) {
  t.sq = m.end;
  if (m.jump === 'ladder') { t.climbs++; say(`${t.name} climbed a ladder to ${m.end}!`, t.color); }
  if (m.jump === 'snake') { t.bites++; say(`${t.name} got bitten! Down to ${m.end}`, NEON.red); }
  if (!m.jump) say(`${t.name} rolled ${n} → ${m.end}`, t.color);
  if (t.sq === SIZE) { finish(t); return; }
  if (n === 6) {
    say(`${t.name} rolled a 6 and goes again`, NEON.yellow);
    busy = false;
    turns.left = turns.limit;
    syncPhones();
    return;
  }
  nextTurn();
}

function nextTurn() {
  busy = false;
  sixes = 0;
  turns.next();
  syncPhones();
}

function finish(winner) {
  sfx.win();
  const c = squareAt(SIZE);
  world.sparkle(c.x, c.z, winner.color, true);
  const ranked = [...tokens.values()].sort((a, b) => b.sq - a.sq);
  showResults({
    title: `${winner.name} wins!`, color: winner.color,
    columns: ['Square', 'Ladders', 'Snakes'],
    rows: ranked.map((t, i) => ({ name: t.name, color: t.color, cells: [t.sq, t.climbs, t.bites], first: i === 0 })),
  });
  busy = false;
  phase = 'end';
  setPhase('end');
  hub.broadcast({ t: 'over', text: `${winner.name} wins!` });
}

/** Tell every phone whose turn it is. */
function syncPhones() {
  const cur = tokens.get(turns.current);
  for (const t of tokens.values()) {
    hub.send(t.slot, {
      t: 'state', phase, square: t.sq,
      yours: phase === 'play' && !busy && cur?.slot === t.slot,
      turn: cur ? { name: cur.name, color: cur.color } : null,
      playing: turns.order.includes(t.slot),
    });
  }
}

// ---- Players --------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (tokens.size >= MAX) { hub.send(p.slot, { t: 'notice', text: 'The board is full. Watch this one!' }); return; }
  addToken(p);
  if (phase === 'play') { turns.add(p.slot); say(`${p.name} joined the race`, p.color); }
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  setPhase(phase);
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); syncPhones(); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  const t = tokens.get(p.slot);
  tokens.delete(p.slot);
  if (!t) return;
  toast(`${p.name} left`, p.color);
  const wasTurn = turns.remove(p.slot);
  if (phase === 'play' && turns.order.length === 0) { setPhase('lobby'); return; }
  if (wasTurn && !busy) { turns.left = turns.limit; }
  if (wasTurn && busy) busy = false; // their animation is gone with them
  setPhase(phase);
});
hub.on('roll', (slot) => roll(slot));
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) { if (phase === 'play') roll(turns.current); else start(); } });
await world.stage.ready; // the board picture, so it's there when the loading screen goes away
hub.connect();
setPhase('lobby');

// ---- Loop -----------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'play' && !busy && turns.tick(dt)) roll(turns.current, true);
  for (const t of tokens.values()) animate(t, dt);
  draw(dt, now);
});

function animate(t, dt) {
  const step = t.queue[0];
  if (!step) return;
  if (!t.from) { t.from = { x: t.x, z: t.z }; t.hopT = 0; }
  t.hopT += dt / step.dur;
  const k = Math.min(1, t.hopT);
  if (step.jump === 'snake') {
    // Slide down the snake's body, head to tail.
    const pts = SNAKE_PATHS[step.head];
    const p = pts[Math.min(pts.length - 1, Math.floor(k * (pts.length - 1)))];
    t.x = p.x; t.z = p.z; t.h = 0.3; t.tilt = Math.sin(k * 26) * 0.35;
  } else {
    const to = squareAt(step.to);
    const e = k * k * (3 - 2 * k);
    t.x = lerp(t.from.x, to.x, e);
    t.z = lerp(t.from.z, to.z, e);
    // Climbing goes rung by rung; a normal step is one hop.
    t.h = step.jump ? 0.3 + Math.abs(Math.sin(k * Math.PI * 5)) * 0.18 : Math.sin(k * Math.PI) * 0.5;
  }
  if (k >= 1) {
    const to = squareAt(step.to);
    t.x = to.x; t.z = to.z; t.h = 0; t.tilt = 0;
    t.from = null;
    t.queue.shift();
    if (step.jump === 'ladder') { sfx.good(); world.sparkle(t.x, t.z, NEON.yellow); }
    else if (step.jump === 'snake') { sfx.bad(); world.sparkle(t.x, t.z, NEON.red); }
    else sfx.step();
    if (!t.queue.length) t.onDone?.();
  }
}

// ---- Rendering --------------------------------------------------------------------------

const panel = hudEl('side-panel');
panel.innerHTML = '<h1 class="title">Snakes &amp; Ladders</h1><div class="box turn" id="turn"></div><div class="players" id="players"></div><div class="box log" id="log"></div>';

function draw(dt, now) {
  const cur = tokens.get(turns.current);
  // Tokens sharing a square fan out.
  const bySquare = new Map();
  for (const t of tokens.values()) {
    const key = t.queue.length ? `m${t.slot}` : t.sq;
    if (!bySquare.has(key)) bySquare.set(key, []);
    bySquare.get(key).push(t);
  }
  const list = [];
  for (const group of bySquare.values()) group.forEach((t, i) => {
    const spread = group.length > 1 ? 0.27 : 0, a = (i / group.length) * Math.PI * 2;
    list.push({ x: t.x + Math.cos(a) * spread, z: t.z + Math.sin(a) * spread, h: t.h, tilt: t.tilt, color: t.color, name: t.name, active: phase === 'play' && t === cur });
  });
  world.draw(list, dt, now, phase);

  panel.classList.toggle('hidden', phase === 'lobby');
  if (phase === 'lobby') return;
  if (cur) {
    const secs = Math.ceil(turns.left);
    put(document.getElementById('turn'), `${avatar(cur.name, cur.color)}<span><b>${escapeHtml(cur.name)}'s turn</b><small>${busy ? 'Moving...' : 'Roll on your phone'}</small></span>${busy ? '' : `<i class="clock${secs < 6 ? ' low' : ''}">${secs}</i>`}`);
  }
  put(document.getElementById('players'), [...tokens.values()].sort((a, b) => a.slot - b.slot).map((t) =>
    `<div class="row${t === cur && phase === 'play' ? ' on' : ''}" style="--c:${t.color}">${avatar(t.name, t.color)}<span class="name">${escapeHtml(t.name)}</span><i class="bar"><u style="width:${t.sq}%"></u></i><span class="num">${t.sq === 0 ? 'Start' : t.sq}</span></div>`).join(''));
  put(document.getElementById('log'), log.map((l) => `<p>${escapeHtml(l.text)}</p>`).join(''));
}

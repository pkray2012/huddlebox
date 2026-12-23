// Ludo, TV side: up to 4 players, dice and token choice on the phones.
// The TV owns the rules and rolls the dice. Classic rules: a 6 to leave the
// yard, 6s and captures and getting home roll again, three 6s end the turn,
// exact roll to get home, start and star squares are safe.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, Turns, lerp, escapeHtml,
} from '../kit/tv.js';
import { hudEl, put, avatar } from '../kit/hud.js';
import { World } from './world.js';
import { HOME, SEATS_FOR, MAX_SIXES, cellOf, canMove, advance, captures } from './rules.js';

const TITLE = 'Ludo';
const COLOR = NEON.yellow;
const MAX = 4;
const TURN_SECONDS = 20;

mountTvChrome({
  title: TITLE, color: COLOR,
  how: [
    'Roll on your <b>phone</b>. A <b>6</b> brings a token out',
    'Land on someone to <b>send them home</b>. ★ squares are safe',
    '6s, captures and getting home <b>roll again</b>',
    'Get all <b>4 tokens</b> to the centre first',
  ],
});

/** Grid cell [col, row] -> board position with the centre at 0, 0. */
const at = ([c, r]) => ({ x: c - 7.5, z: r - 7.5 });

const world = new World();
const hub = new Hub();
const turns = new Turns({ limit: TURN_SECONDS });

/** Players in the game: slot -> { slot, name, color, seat, tokens: [p x4], view: [{x,z,h}], queue: [[...]], caps, home } */
const players = new Map();
let seatColors = [NEON.cyan, NEON.green, NEON.pink, NEON.yellow];
world.paintBoard(seatColors);
let phase = 'lobby';   // lobby | play | end
let step = 'roll';     // roll | pick | move
let roll = 6, sixes = 0;
let log = [];
let quietJoins = true;

function say(text, color = NEON.text) { log.unshift({ text, color }); log = log.slice(0, 5); }

// ---- Flow -------------------------------------------------------------------------------

function lobbyHint() {
  const n = Math.min(MAX, hub.players.size);
  return n < 2
    ? 'Ludo needs 2 to 4 players. Press <b>Start</b> on a phone when ready.'
    : `Press <b>Start</b> on any phone (or OK on the remote) to play with ${n}`;
}

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, { max: MAX, hint: lobbyHint() });
  if (next !== 'end') hideResults();
  syncPhones();
}

function start() {
  if (phase === 'play') return;
  const slots = [...hub.players.keys()].sort((a, b) => a - b).slice(0, MAX);
  if (slots.length < 2) { toast('Ludo needs at least 2 players', NEON.yellow); return; }
  players.clear();
  const seats = SEATS_FOR[slots.length];
  seatColors = Array(4).fill('#8a8494'); // empty seats stay grey
  slots.forEach((slot, k) => {
    const p = hub.players.get(slot);
    const seat = seats[k];
    seatColors[seat] = p.color;
    const pl = { slot, name: p.name, color: p.color, seat, tokens: [-1, -1, -1, -1], view: [], queue: [], caps: 0 };
    pl.view = pl.tokens.map((q, i) => ({ ...at(cellOf(seat, q, i)), h: 0 }));
    players.set(slot, pl);
  });
  world.paintBoard(seatColors);
  turns.reset(slots);
  log = [];
  say('Roll a 6 to bring a token out', COLOR);
  sfx.go();
  beginTurn();
  setPhase('play');
}

function beginTurn() { step = 'roll'; turns.left = turns.limit; syncPhones(); }

const current = () => players.get(turns.current);
const options = (pl) => pl.tokens.map((p, i) => (canMove(p, roll) ? i : -1)).filter((i) => i >= 0);

function doRoll(slot, auto = false) {
  const pl = current();
  if (phase !== 'play' || step !== 'roll' || !pl || pl.slot !== slot) return;
  roll = 1 + Math.floor(Math.random() * 6);
  step = 'move';
  world.die.roll(roll);
  sfx.roll();
  hub.send(slot, { t: 'rolled', n: roll });
  if (auto) say(`${pl.name} was too slow, auto-rolled`, NEON.muted);
  syncPhones();
  setTimeout(() => {
    if (current() !== pl) return;
    sixes = roll === 6 ? sixes + 1 : 0;
    if (sixes >= MAX_SIXES) { say(`${pl.name} rolled three 6s. Turn over!`, NEON.orange); sfx.bad(); return endTurn(false); }
    const opts = options(pl);
    if (!opts.length) { say(`${pl.name} rolled ${roll}, no moves`, NEON.muted); return setTimeout(() => endTurn(roll === 6), 700); }
    // Only one real choice (all options are the same square)? Move it straight away.
    const distinct = new Set(opts.map((i) => pl.tokens[i]));
    if (distinct.size === 1) return moveToken(pl, opts[0]);
    step = 'pick';
    turns.left = turns.limit;
    syncPhones();
  }, 650);
}

function pick(slot, i, auto = false) {
  const pl = current();
  if (phase !== 'play' || step !== 'pick' || pl?.slot !== slot || !options(pl).includes(i)) return;
  if (auto) say(`${pl.name} was too slow, moved for them`, NEON.muted);
  moveToken(pl, i);
}

function moveToken(pl, i) {
  step = 'move';
  syncPhones();
  const from = pl.tokens[i];
  const to = advance(from, roll);
  // Hop square by square.
  const path = from < 0 ? [0] : Array.from({ length: to - from }, (_, k) => from + k + 1);
  pl.queue.push({ i, cells: path.map((p) => at(cellOf(pl.seat, p, i))), k: 0, t: 0, done: () => landed(pl, i, to) });
}

function landed(pl, i, to) {
  pl.tokens[i] = to;
  let again = roll === 6;
  const hits = captures([...players.values()], pl.seat, to);
  for (const { player, i: j } of hits) {
    player.tokens[j] = -1;
    const home = at(cellOf(player.seat, -1, j));
    player.queue.push({ i: j, cells: [home], k: 0, t: 0, slow: true });
    world.sparkle(player.view[j].x, player.view[j].z, player.color);
    say(`${pl.name} sent ${player.name} home!`, pl.color);
    hub.send(player.slot, { t: 'buzz', p: [200, 80, 200] });
    sfx.bad();
    pl.caps++;
    again = true;
  }
  if (to === HOME) {
    world.sparkle(pl.view[i].x, pl.view[i].z, pl.color, true);
    sfx.good();
    say(`${pl.name} got a token home!`, pl.color);
    again = true;
    if (pl.tokens.every((p) => p === HOME)) return finish(pl);
  }
  if (again) say(`${pl.name} rolls again`, NEON.yellow);
  endTurn(again);
}

function endTurn(again) {
  if (phase !== 'play') return;
  if (!again) { sixes = 0; turns.next(); }
  beginTurn();
}

function finish(winner) {
  sfx.win();
  world.sparkle(0, 0, winner.color, true);
  const home = (pl) => pl.tokens.filter((p) => p === HOME).length;
  const dist = (pl) => pl.tokens.reduce((s, p) => s + Math.max(0, p), 0);
  const ranked = [...players.values()].sort((a, b) => home(b) - home(a) || dist(b) - dist(a));
  showResults({
    title: `${winner.name} wins!`, color: winner.color,
    columns: ['Home', 'Captures'],
    rows: ranked.map((pl, i) => ({ name: pl.name, color: pl.color, cells: [`${home(pl)}/4`, pl.caps], first: i === 0 })),
  });
  setPhase('end');
  hub.broadcast({ t: 'over', text: `${winner.name} wins!` });
}

function syncPhones() {
  const cur = current();
  for (const slot of hub.players.keys()) {
    const pl = players.get(slot);
    const mine = phase === 'play' && cur && cur.slot === slot;
    hub.send(slot, {
      t: 'state', phase,
      playing: !!pl,
      need: mine ? (step === 'roll' ? 'roll' : step === 'pick' ? 'pick' : null) : null,
      options: mine && step === 'pick' ? options(pl).map((i) => ({ i, label: label(pl.tokens[i]) })) : [],
      turn: cur ? { name: cur.name, color: cur.color } : null,
      home: pl ? pl.tokens.filter((p) => p === HOME).length : 0,
    });
  }
}
const label = (p) => (p < 0 ? 'In the yard' : p >= 51 ? `Home lane ${p - 50}/5` : p === 0 ? 'On start' : `${p} steps along`);

// ---- Players ------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (!quietJoins) toast(phase === 'play' ? `${p.name} is watching` : `${p.name} joined`, p.color);
  setPhase(phase);
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); syncPhones(); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  toast(`${p.name} left`, p.color);
  const pl = players.get(p.slot);
  if (pl && phase === 'play') {
    players.delete(p.slot);
    const wasTurn = turns.remove(p.slot);
    say(`${p.name} left the game`, p.color);
    if (players.size < 2) {
      const last = [...players.values()][0];
      if (last) finish(last); else setPhase('lobby');
      return;
    }
    if (wasTurn) beginTurn();
  }
  setPhase(phase);
});
hub.on('roll', (slot) => doRoll(slot));
hub.on('pick', (slot, m) => pick(slot, Number(m.i)));
hub.on('start', () => start());
addEventListener('keydown', (e) => {
  if (!isOk(e)) return;
  if (phase !== 'play') start();
  else if (step === 'roll') doRoll(turns.current);
});
await world.ready; // the board picture, so it's there when the loading screen goes away
hub.connect();
setPhase('lobby');

// ---- Loop -----------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'play' && (step === 'roll' || step === 'pick') && turns.tick(dt)) {
    if (step === 'roll') doRoll(turns.current, true);
    else { const pl = current(); pick(pl.slot, bestOption(pl), true); }
  }
  for (const pl of players.values()) animate(pl, dt);
  draw(dt, now);
});

/** Auto-move choice: capture if possible, else the token furthest along. */
function bestOption(pl) {
  const opts = options(pl);
  const all = [...players.values()];
  return opts.find((i) => captures(all, pl.seat, advance(pl.tokens[i], roll)).length) ??
    opts.sort((a, b) => pl.tokens[b] - pl.tokens[a])[0];
}

function animate(pl, dt) {
  const job = pl.queue[0];
  if (!job) return;
  const v = pl.view[job.i];
  if (!job.from) job.from = { x: v.x, z: v.z };
  job.t += dt / (job.slow ? 0.45 : 0.15);
  const k = Math.min(1, job.t);
  const to = job.cells[job.k];
  const e = k * k * (3 - 2 * k);
  v.x = lerp(job.from.x, to.x, e);
  v.z = lerp(job.from.z, to.z, e);
  v.h = Math.sin(k * Math.PI) * (job.slow ? 3 : 0.55);
  if (k >= 1) {
    v.x = to.x; v.z = to.z; v.h = 0;
    if (!job.slow) sfx.step();
    job.k++; job.t = 0; job.from = null;
    if (job.k >= job.cells.length) { pl.queue.shift(); job.done?.(); }
  }
}

// ---- Rendering --------------------------------------------------------------------------------

const panel = hudEl('side-panel');
panel.innerHTML = '<h1 class="title">Ludo</h1><div class="box turn" id="turn"></div><div class="players" id="players"></div><div class="box log" id="log"></div>';

function draw(dt, now) {
  const cur = current();
  const movable = phase === 'play' && step === 'pick' && cur ? options(cur) : [];
  // Pawns sharing a square stand side by side.
  const groups = new Map(), pawns = [];
  for (const pl of players.values()) pl.view.forEach((v, i) => {
    const key = `${v.x.toFixed(1)},${v.z.toFixed(1)}`;
    if (!groups.has(key)) groups.set(key, []);
    const p = { x: v.x, z: v.z, h: v.h, color: pl.color, active: cur === pl && phase === 'play', pick: cur === pl && movable.includes(i) ? String(i + 1) : null };
    groups.get(key).push(p); pawns.push(p);
  });
  for (const g of groups.values()) if (g.length > 1) g.forEach((p, i) => { const a = (i / g.length) * 6.283 + 0.6; p.x += Math.cos(a) * 0.24; p.z += Math.sin(a) * 0.24; });
  world.draw(pawns, dt, now, phase);

  panel.classList.toggle('hidden', phase === 'lobby');
  if (phase === 'lobby') return;
  if (cur) {
    const secs = Math.ceil(turns.left);
    const what = step === 'roll' ? 'Roll on your phone' : step === 'pick' ? `Pick a token to move ${roll}` : 'Moving...';
    put(document.getElementById('turn'), `${avatar(cur.name, cur.color)}<span><b>${escapeHtml(cur.name)}'s turn</b><small>${what}</small></span>${step === 'move' ? '' : `<i class="clock${secs < 6 ? ' low' : ''}">${secs}</i>`}`);
  }
  put(document.getElementById('players'), [...players.values()].sort((a, b) => a.seat - b.seat).map((pl) =>
    `<div class="row${cur === pl && phase === 'play' ? ' on' : ''}" style="--c:${pl.color}">${avatar(pl.name, pl.color)}${escapeHtml(pl.name)}
      <span class="num pips">${pl.tokens.map((p) => `<u class="${p === HOME ? 'home' : p < 0 ? '' : 'out'}"></u>`).join('')}</span></div>`).join(''));
  put(document.getElementById('log'), log.map((l) => `<p>${escapeHtml(l.text)}</p>`).join(''));
}

// Ludo, TV side: up to 4 players, dice and token choice on the phones.
// The TV owns the rules and rolls the dice. Classic rules: a 6 to leave the
// yard, 6s and captures and getting home roll again, three 6s end the turn,
// exact roll to get home, start and star squares are safe.

import { Hub } from '/sdk/tv.js';
import {
  NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, drawDie, Turns, lerp,
} from '../kit/tv.js';
import { TRACK, SAFE, HOME, HOME_COLUMN, YARD, SEATS_FOR, MAX_SIXES, cellOf, canMove, advance, captures } from './rules.js';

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

// ---- Geometry ------------------------------------------------------------------------

const B = { x: 60, y: 40, size: 1000 };
const C = B.size / 15;
const px = ([c, r]) => ({ x: B.x + c * C, y: B.y + r * C });

const { ctx } = createStage(document.getElementById('stage'));
const fx = new Particles(400);
const hub = new Hub();
const turns = new Turns({ limit: TURN_SECONDS });

/** Players in the game: slot -> { slot, name, color, seat, tokens: [p x4], view: [{x,y}], queue: [[...]], caps, home } */
const players = new Map();
let seatColors = [NEON.cyan, NEON.green, NEON.pink, NEON.yellow];
let boardImg = drawBoard();
let phase = 'lobby';   // lobby | play | end
let step = 'roll';     // roll | pick | move
let roll = 6, sixes = 0, die = { n: 6, spin: 0, color: COLOR };
let log = [];
let quietJoins = true;

function say(text, color = NEON.text) { log.unshift({ text, color }); log = log.slice(0, 5); }

function drawBoard() {
  const c = backdrop({ tint: COLOR, grid: 0 });
  const g = c.getContext('2d');
  // Base.
  roundRect(g, B.x - 10, B.y - 10, B.size + 20, B.size + 20, 26);
  g.fillStyle = '#0d1226'; g.fill();
  g.strokeStyle = withAlpha(COLOR, 0.3); g.lineWidth = 4; g.stroke();
  // Yards.
  YARD.forEach(([cc, rr], seat) => {
    const col = seatColors[seat];
    const { x, y } = px([cc, rr]);
    roundRect(g, x + 8, y + 8, C * 6 - 16, C * 6 - 16, 22);
    g.fillStyle = withAlpha(col, 0.12); g.fill();
    g.strokeStyle = col; g.lineWidth = 4; g.stroke();
    roundRect(g, x + C, y + C, C * 4, C * 4, 18);
    g.fillStyle = '#0b0f1a'; g.fill();
    g.strokeStyle = withAlpha(col, 0.5); g.lineWidth = 2; g.stroke();
    for (let i = 0; i < 4; i++) {
      const p = px(cellOf(seat, -1, i));
      g.beginPath(); g.arc(p.x, p.y, C * 0.42, 0, Math.PI * 2);
      g.strokeStyle = withAlpha(col, 0.45); g.lineWidth = 3; g.stroke();
    }
  });
  // Track.
  const cell = (cr, fill, stroke = 'rgba(255,255,255,0.12)') => {
    const { x, y } = px(cr);
    g.fillStyle = fill; g.fillRect(x + 2, y + 2, C - 4, C - 4);
    g.strokeStyle = stroke; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, C - 4, C - 4);
  };
  TRACK.forEach((cr, i) => {
    const seat = [0, 13, 26, 39].indexOf(i);
    cell(cr, seat >= 0 ? withAlpha(seatColors[seat], 0.45) : '#141b36', seat >= 0 ? seatColors[seat] : undefined);
    if (SAFE.has(i)) {
      const { x, y } = px(cr);
      g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillStyle = seat >= 0 ? '#05070f' : withAlpha(NEON.text, 0.5);
      g.fillText('★', x + C / 2, y + C / 2 + 12);
    }
  });
  HOME_COLUMN.forEach((col, seat) => col.forEach((cr) => cell(cr, withAlpha(seatColors[seat], 0.3), withAlpha(seatColors[seat], 0.8))));
  // Centre: four triangles.
  const ctr = px([7.5, 7.5]);
  const corners = [px([6, 6]), px([9, 6]), px([9, 9]), px([6, 9])];
  [[3, 0], [0, 1], [1, 2], [2, 3]].forEach(([a, b], seat) => {
    g.beginPath(); g.moveTo(corners[a].x, corners[a].y); g.lineTo(corners[b].x, corners[b].y); g.lineTo(ctr.x, ctr.y); g.closePath();
    g.fillStyle = withAlpha(seatColors[seat], 0.55); g.fill();
    g.strokeStyle = '#0b0f1a'; g.lineWidth = 3; g.stroke();
  });
  return c;
}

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
  seatColors = Array(4).fill('#3a4266'); // empty seats stay grey
  slots.forEach((slot, k) => {
    const p = hub.players.get(slot);
    const seat = seats[k];
    seatColors[seat] = p.color;
    const pl = { slot, name: p.name, color: p.color, seat, tokens: [-1, -1, -1, -1], view: [], queue: [], caps: 0 };
    pl.view = pl.tokens.map((q, i) => px(cellOf(seat, q, i)));
    players.set(slot, pl);
  });
  boardImg = drawBoard();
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
  die = { n: roll, spin: 1, color: pl.color };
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
  pl.queue.push({ i, cells: path.map((p) => px(cellOf(pl.seat, p, i))), k: 0, t: 0, done: () => landed(pl, i, to) });
}

function landed(pl, i, to) {
  pl.tokens[i] = to;
  let again = roll === 6;
  const hits = captures([...players.values()], pl.seat, to);
  for (const { player, i: j } of hits) {
    player.tokens[j] = -1;
    const home = px(cellOf(player.seat, -1, j));
    player.queue.push({ i: j, cells: [home], k: 0, t: 0, slow: true });
    const at = player.view[j];
    fx.burst(at.x, at.y, player.color, 30, 420, 0.7);
    fx.ring(at.x, at.y, pl.color, 120, 0.5);
    say(`${pl.name} sent ${player.name} home!`, pl.color);
    hub.send(player.slot, { t: 'buzz', p: [200, 80, 200] });
    sfx.bad();
    pl.caps++;
    again = true;
  }
  if (to === HOME) {
    const at = pl.view[i];
    fx.burst(at.x, at.y, pl.color, 40, 400, 0.8);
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
  const ctr = px([7.5, 7.5]);
  fx.burst(ctr.x, ctr.y, winner.color, 100, 700, 1.3);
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
hub.connect();
setPhase('lobby');

// ---- Loop -----------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'play' && (step === 'roll' || step === 'pick') && turns.tick(dt)) {
    if (step === 'roll') doRoll(turns.current, true);
    else { const pl = current(); pick(pl.slot, bestOption(pl), true); }
  }
  if (die.spin > 0) die.spin = Math.max(0, die.spin - dt * 1.6);
  for (const pl of players.values()) animate(pl, dt);
  fx.update(dt);
  draw(now);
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
  if (!job.from) job.from = { x: v.x, y: v.y };
  job.t += dt / (job.slow ? 0.45 : 0.15);
  const k = Math.min(1, job.t);
  const to = job.cells[job.k];
  const e = k * k * (3 - 2 * k);
  v.x = lerp(job.from.x, to.x, e);
  v.y = lerp(job.from.y, to.y, e) - Math.sin(k * Math.PI) * (job.slow ? 60 : 14);
  if (k >= 1) {
    v.x = to.x; v.y = to.y;
    if (!job.slow) sfx.step();
    job.k++; job.t = 0; job.from = null;
    if (job.k >= job.cells.length) { pl.queue.shift(); job.done?.(); }
  }
}

// ---- Rendering --------------------------------------------------------------------------------

function draw(now) {
  ctx.drawImage(boardImg, 0, 0);
  const cur = current();
  const movable = phase === 'play' && step === 'pick' && cur ? options(cur) : [];
  // Tokens sharing a square fan out a little.
  const seen = new Map();
  for (const pl of players.values()) {
    pl.view.forEach((v, i) => {
      const key = `${Math.round(v.x)},${Math.round(v.y)}`;
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const x = v.x + n * 9, y = v.y - n * 9;
      const pickable = cur === pl && movable.includes(i);
      if (pickable || (cur === pl && phase === 'play')) glow(ctx, x, y, pl.color, pickable ? 56 + Math.sin(now * 7) * 8 : 34);
      ctx.beginPath(); ctx.arc(x, y, C * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = pl.color; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = pickable ? '#ffffff' : '#05070f'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, C * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#05070f'; ctx.fill();
      if (pickable) {
        ctx.font = '900 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
        ctx.fillText(String(i + 1), x, y - C * 0.45);
      }
    });
  }
  fx.draw(ctx);
  drawSide();
}

function drawSide() {
  const x0 = 1120, w = 740;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillStyle = COLOR;
  ctx.fillText('LUDO', x0, 110);
  const cur = current();
  if (phase === 'play' && cur) {
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillStyle = cur.color;
    ctx.fillText(`${cur.name}'s turn`, x0, 190);
    ctx.font = '500 26px system-ui, sans-serif';
    ctx.fillStyle = turns.left < 6 ? NEON.orange : NEON.muted;
    const what = step === 'roll' ? 'Roll on your phone' : step === 'pick' ? `Pick a token to move ${roll}` : 'Moving...';
    ctx.fillText(step === 'move' ? what : `${what} · ${Math.ceil(turns.left)}s`, x0, 232);
  }
  drawDie(ctx, x0 + w - 100, 170, 120, die.n, die.spin > 0 ? NEON.text : die.color, die.spin > 0.05 ? die.spin * 3 : 0);

  [...players.values()].sort((a, b) => a.seat - b.seat).forEach((pl, k) => {
    const y = 300 + k * 84;
    roundRect(ctx, x0, y, w, 70, 14);
    ctx.fillStyle = cur === pl && phase === 'play' ? withAlpha(pl.color, 0.16) : 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.font = '700 32px system-ui, sans-serif'; ctx.fillStyle = pl.color; ctx.textAlign = 'left';
    ctx.fillText(pl.name, x0 + 24, y + 46);
    // Four pips: filled = home, ring = on the board, dim = yard.
    pl.tokens.forEach((p, i) => {
      const cx = x0 + w - 200 + i * 44, cy = y + 35;
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      if (p === HOME) { ctx.fillStyle = pl.color; ctx.fill(); }
      else { ctx.strokeStyle = p < 0 ? withAlpha(pl.color, 0.3) : pl.color; ctx.lineWidth = 4; ctx.stroke(); }
    });
  });
  ctx.font = '600 26px system-ui, sans-serif';
  log.forEach((l, i) => {
    ctx.globalAlpha = 1 - i * 0.17;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, x0, 720 + i * 42);
  });
  ctx.globalAlpha = 1;
  ctx.font = '500 22px system-ui, sans-serif';
  ctx.fillStyle = NEON.muted;
  ctx.fillText('★ safe squares · 6, capture or home = roll again', x0, 1000);
}

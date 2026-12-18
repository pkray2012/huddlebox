// Snakes & Ladders, TV side. Phones roll the dice; the TV owns the rules,
// rolls the number (so nobody can cheat) and animates every hop.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx, tone,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, drawDie, Turns, escapeHtml, lerp,
} from '../kit/tv.js';
import { SIZE, LADDERS, SNAKES, MAX_SIXES, move } from './board.js';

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

// ---- Board geometry ------------------------------------------------------------

const B = { x: 70, y: 70, size: 940 };
const CELL = B.size / 10;

/** Centre of square n (1..100); square 0 is the start pad left of the board. */
function cellXY(n) {
  if (n <= 0) return { x: B.x - 0 + CELL * 0.5, y: B.y + B.size + 0 };
  const row = Math.floor((n - 1) / 10), k = (n - 1) % 10;
  const col = row % 2 === 0 ? k : 9 - k;
  return { x: B.x + col * CELL + CELL / 2, y: B.y + B.size - row * CELL - CELL / 2 };
}

/** Points along a wavy snake body from head (top) to tail. */
function snakePoints(head, tail, waves = 2.5) {
  const a = cellXY(head), b = cellXY(tail);
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const amp = Math.min(46, len * 0.12);
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const off = Math.sin(t * Math.PI * 2 * waves) * amp * Math.sin(t * Math.PI);
    pts.push({ x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off });
  }
  return pts;
}
const SNAKE_PATHS = Object.fromEntries(Object.entries(SNAKES).map(([h, t]) => [h, snakePoints(+h, t)]));
const SNAKE_COLORS = [NEON.pink, NEON.orange, NEON.red, '#a77bff'];

function drawBoard() {
  const c = backdrop({ tint: COLOR });
  const g = c.getContext('2d');
  // Squares.
  for (let n = 1; n <= SIZE; n++) {
    const { x, y } = cellXY(n);
    const row = Math.floor((n - 1) / 10);
    const shade = (row + (n - 1) % 10) % 2 === 0;
    g.fillStyle = shade ? '#141b36' : '#0f1429';
    g.fillRect(x - CELL / 2, y - CELL / 2, CELL, CELL);
  }
  // Finish square.
  const f = cellXY(SIZE);
  g.strokeStyle = NEON.yellow; g.lineWidth = 4;
  g.strokeRect(f.x - CELL / 2 + 3, f.y - CELL / 2 + 3, CELL - 6, CELL - 6);
  g.font = '900 30px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = NEON.yellow;
  g.fillText('★', f.x, f.y + 22);
  // Frame.
  g.strokeStyle = withAlpha(COLOR, 0.25); g.lineWidth = 14;
  g.strokeRect(B.x - 7, B.y - 7, B.size + 14, B.size + 14);
  g.strokeStyle = COLOR; g.lineWidth = 3;
  g.strokeRect(B.x - 2, B.y - 2, B.size + 4, B.size + 4);

  // Ladders: two rails and rungs.
  for (const [from, to] of Object.entries(LADDERS)) {
    const a = cellXY(+from), b = cellXY(to);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const nx = (-dy / len) * 16, ny = (dx / len) * 16;
    g.lineCap = 'round';
    for (const [w, col] of [[12, withAlpha(NEON.cyan, 0.25)], [4, NEON.cyan]]) {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath();
      g.moveTo(a.x + nx, a.y + ny); g.lineTo(b.x + nx, b.y + ny);
      g.moveTo(a.x - nx, a.y - ny); g.lineTo(b.x - nx, b.y - ny);
      for (let d = 26; d < len - 10; d += 34) {
        const px = a.x + (dx * d) / len, py = a.y + (dy * d) / len;
        g.moveTo(px + nx, py + ny); g.lineTo(px - nx, py - ny);
      }
      g.stroke();
    }
  }
  // Snakes: a tapering wavy body with a head.
  Object.entries(SNAKE_PATHS).forEach(([head, pts], i) => {
    const col = SNAKE_COLORS[i % SNAKE_COLORS.length];
    g.lineCap = 'round';
    for (let k = 1; k < pts.length; k++) {
      const w = lerp(20, 5, k / pts.length);
      g.strokeStyle = withAlpha(col, 0.22); g.lineWidth = w + 12;
      g.beginPath(); g.moveTo(pts[k - 1].x, pts[k - 1].y); g.lineTo(pts[k].x, pts[k].y); g.stroke();
    }
    for (let k = 1; k < pts.length; k++) {
      g.strokeStyle = col; g.lineWidth = lerp(16, 3, k / pts.length);
      g.beginPath(); g.moveTo(pts[k - 1].x, pts[k - 1].y); g.lineTo(pts[k].x, pts[k].y); g.stroke();
    }
    const h = pts[0];
    g.fillStyle = col; g.beginPath(); g.ellipse(h.x, h.y, 17, 14, Math.atan2(pts[1].y - h.y, pts[1].x - h.x), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#05070f';
    g.beginPath(); g.arc(h.x - 6, h.y - 3, 3.5, 0, Math.PI * 2); g.arc(h.x + 6, h.y - 3, 3.5, 0, Math.PI * 2); g.fill();
  });
  // Square numbers on top, so snakes never hide them.
  g.font = '700 22px system-ui, sans-serif';
  g.textAlign = 'left';
  g.lineWidth = 5;
  g.strokeStyle = '#0b0f1a';
  for (let n = 1; n < SIZE; n++) {
    const { x, y } = cellXY(n);
    g.strokeText(String(n), x - CELL / 2 + 8, y - CELL / 2 + 26);
    g.fillStyle = withAlpha(NEON.text, 0.55);
    g.fillText(String(n), x - CELL / 2 + 8, y - CELL / 2 + 26);
  }
  return c;
}

// ---- State -------------------------------------------------------------------------

const { ctx } = createStage(document.getElementById('stage'));
const board = drawBoard();
const fx = new Particles(300);
const hub = new Hub();
const turns = new Turns({ limit: TURN_SECONDS });

/** slot -> token { slot, name, color, sq, x, y, queue: [], hopT, from, sixes, rolls, climbs, bites } */
const tokens = new Map();
let phase = 'lobby';     // lobby | play | end
let busy = false;        // a roll is being animated
let die = { n: 6, spin: 0, color: COLOR };
let log = [];
let quietJoins = true;

function addToken(p) {
  const at = cellXY(0);
  tokens.set(p.slot, { slot: p.slot, name: p.name, color: p.color, sq: 0, x: at.x, y: at.y, queue: [], hopT: 0, from: null, rolls: 0, climbs: 0, bites: 0 });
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
    const at = cellXY(0);
    Object.assign(t, { sq: 0, x: at.x, y: at.y, queue: [], from: null, rolls: 0, climbs: 0, bites: 0 });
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
  die = { n, spin: 1, color: t.color };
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
  const c = cellXY(SIZE);
  fx.burst(c.x, c.y, winner.color, 80, 600, 1.2);
  fx.ring(c.x, c.y, NEON.yellow, 260, 0.9);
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
hub.connect();
setPhase('lobby');

// ---- Loop -----------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'play' && !busy && turns.tick(dt)) roll(turns.current, true);
  if (die.spin > 0) die.spin = Math.max(0, die.spin - dt * 1.6);
  for (const t of tokens.values()) animate(t, dt);
  fx.update(dt);
  draw(now);
});

function animate(t, dt) {
  const step = t.queue[0];
  if (!step) return;
  if (!t.from) { t.from = { x: t.x, y: t.y }; t.hopT = 0; }
  t.hopT += dt / step.dur;
  const k = Math.min(1, t.hopT);
  if (step.jump === 'snake') {
    // Slide down the snake's body, head to tail.
    const pts = SNAKE_PATHS[step.head];
    const p = pts[Math.min(pts.length - 1, Math.floor(k * (pts.length - 1)))];
    t.x = p.x; t.y = p.y;
  } else {
    const to = cellXY(step.to);
    const e = k * k * (3 - 2 * k);
    t.x = lerp(t.from.x, to.x, e);
    t.y = lerp(t.from.y, to.y, e) - (step.jump ? 0 : Math.sin(k * Math.PI) * 26);
  }
  if (k >= 1) {
    const to = cellXY(step.to);
    t.x = to.x; t.y = to.y;
    t.from = null;
    t.queue.shift();
    if (step.jump === 'ladder') { sfx.good(); fx.burst(t.x, t.y, NEON.cyan, 24, 300, 0.6); }
    else if (step.jump === 'snake') { sfx.bad(); fx.burst(t.x, t.y, NEON.red, 24, 300, 0.6); }
    else sfx.step();
    if (!t.queue.length) t.onDone?.();
  }
}

// ---- Rendering --------------------------------------------------------------------------

function draw(now) {
  ctx.drawImage(board, 0, 0);
  // Tokens: share a square by fanning out.
  const bySquare = new Map();
  for (const t of tokens.values()) {
    const key = t.queue.length ? `m${t.slot}` : t.sq;
    if (!bySquare.has(key)) bySquare.set(key, []);
    bySquare.get(key).push(t);
  }
  const cur = turns.current;
  for (const group of bySquare.values()) {
    group.forEach((t, i) => {
      const spread = group.length > 1 ? 18 : 0;
      const a = (i / group.length) * Math.PI * 2;
      const x = t.x + Math.cos(a) * spread, y = t.y + Math.sin(a) * spread;
      const active = phase === 'play' && t.slot === cur;
      glow(ctx, x, y, t.color, active ? 60 + Math.sin(now * 6) * 8 : 40);
      ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.fillStyle = t.color; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = active ? '#ffffff' : '#05070f'; ctx.stroke();
      ctx.fillStyle = '#05070f';
      ctx.font = '900 18px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(t.name[0]?.toUpperCase() ?? '?', x, y + 6);
    });
  }
  fx.draw(ctx);
  drawSide(now);
}

function drawSide(now) {
  const x0 = 1090, w = 770;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillStyle = COLOR;
  ctx.fillText('SNAKES & LADDERS', x0, 120);

  const cur = tokens.get(turns.current);
  if (phase === 'play' && cur) {
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillStyle = cur.color;
    ctx.fillText(busy ? `${cur.name} is moving...` : `${cur.name}'s turn`, x0, 200);
    if (!busy) {
      ctx.font = '500 26px system-ui, sans-serif';
      ctx.fillStyle = turns.left < 6 ? NEON.orange : NEON.muted;
      ctx.fillText(`Roll on your phone · ${Math.ceil(turns.left)}s`, x0, 242);
    }
  }
  drawDie(ctx, x0 + w - 110, 190, 130, die.n, die.spin > 0 ? NEON.text : die.color, die.spin > 0.05 ? die.spin * 3 : 0);

  // Players.
  const list = [...tokens.values()].sort((a, b) => a.slot - b.slot);
  list.forEach((t, i) => {
    const y = 310 + i * 74;
    roundRect(ctx, x0, y, w, 62, 14);
    ctx.fillStyle = t.slot === turns.current && phase === 'play' ? withAlpha(t.color, 0.16) : 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.beginPath(); ctx.arc(x0 + 34, y + 31, 13, 0, Math.PI * 2); ctx.fillStyle = t.color; ctx.fill();
    ctx.font = '700 30px system-ui, sans-serif'; ctx.fillStyle = t.color; ctx.textAlign = 'left';
    ctx.fillText(t.name, x0 + 64, y + 42);
    // Progress bar to 100.
    roundRect(ctx, x0 + 330, y + 26, 300, 10, 5); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    if (t.sq > 0) { roundRect(ctx, x0 + 330, y + 26, 300 * (t.sq / SIZE), 10, 5); ctx.fillStyle = t.color; ctx.fill(); }
    ctx.font = '800 30px system-ui, sans-serif'; ctx.fillStyle = NEON.text; ctx.textAlign = 'right';
    ctx.fillText(t.sq === 0 ? 'Start' : String(t.sq), x0 + w - 20, y + 42);
  });

  // Log.
  ctx.textAlign = 'left';
  ctx.font = '600 26px system-ui, sans-serif';
  log.forEach((l, i) => {
    ctx.globalAlpha = 1 - i * 0.17;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, x0, 830 + i * 40);
  });
  ctx.globalAlpha = 1;
}

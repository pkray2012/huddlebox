// Sketch Clash, TV side: one player draws a secret word on their phone,
// the drawing appears live on the TV, everyone else types guesses.

import { Hub } from '/sdk/tv.js';
import {
  NEON, createStage, loop, backdrop, withAlpha, roundRect, Particles, sfx, tone,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { WORDS } from './words.js';
import { DRAW_SECONDS, PICK_SECONDS, REVEAL_SECONDS, check, pattern, revealFor, guessPoints, DRAWER_POINTS, pickWords } from './rules.js';

const TITLE = 'Sketch Clash';
const COLOR = NEON.pink;

mountTvChrome({
  title: TITLE, color: COLOR,
  how: [
    'Take turns to <b>draw</b> a secret word on your phone',
    'Everyone else <b>types guesses</b>. Faster = more points',
    'The artist scores for every player who gets it',
  ],
});

// Drawing area on the TV, 4:3 like the phone's canvas. Strokes arrive in 1000x750 units.
const A = { x: 60, y: 150, w: 1160, h: 870 };
const UNIT = A.w / 1000;

const { ctx } = createStage(document.getElementById('stage'));
const bg = drawBackground();
const art = document.createElement('canvas');
art.width = A.w; art.height = A.h;
const actx = art.getContext('2d');
const fx = new Particles(300);
const hub = new Hub();

/** slot -> { slot, name, color, score, got (guessed this turn), gotAt } */
const players = new Map();
let phase = 'lobby';   // lobby | pick | draw | reveal | end
let order = [], turn = -1, timer = 0;
let drawer = null, word = '', choices = [], used = new Set(), revealOrder = [], shown = [];
let strokes = [];      // { id, c, w, p: [x, y, ...] }
let feed = [];
let correct = 0;
let quietJoins = true;

function drawBackground() {
  const c = backdrop({ tint: COLOR });
  const g = c.getContext('2d');
  g.fillStyle = withAlpha(COLOR, 0.3);
  roundRect(g, A.x - 10, A.y - 10, A.w + 20, A.h + 20, 22); g.fill();
  g.fillStyle = '#0c1020';
  roundRect(g, A.x, A.y, A.w, A.h, 14); g.fill();
  return c;
}

// ---- Flow -------------------------------------------------------------------------------

function lobbyHint() {
  return hub.players.size < 2 ? 'Needs at least 2 players.' : 'Press <b>Start</b> on any phone (or OK on the remote)';
}

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, { hint: lobbyHint() });
  if (next !== 'end') hideResults();
  sync();
}

function start() {
  if (phase !== 'lobby' && phase !== 'end') return;
  if (hub.players.size < 2) { toast('Sketch Clash needs at least 2 players', NEON.yellow); return; }
  for (const p of players.values()) p.score = 0;
  const slots = [...players.keys()].sort((a, b) => a - b);
  const laps = slots.length <= 4 ? 2 : 1;
  order = Array.from({ length: laps }, () => slots).flat();
  turn = -1;
  used = new Set();
  feed = [];
  sfx.go();
  nextTurn();
}

function nextTurn() {
  // Skip drawers who have left.
  do turn++; while (turn < order.length && !players.has(order[turn]));
  if (turn >= order.length) return finish();
  drawer = order[turn];
  choices = pickWords(WORDS, used, 3);
  word = '';
  timer = PICK_SECONDS;
  clearArt();
  setPhase('pick');
}

function choose(slot, i) {
  if (phase !== 'pick' || slot !== drawer) return;
  word = choices[i] ?? choices[0];
  used.add(word);
  revealOrder = [...word].map((_, k) => k).sort(() => Math.random() - 0.5);
  shown = [];
  correct = 0;
  for (const p of players.values()) { p.got = false; p.gotAt = 0; }
  timer = DRAW_SECONDS;
  say(`${name(drawer)} is drawing`, colorOf(drawer));
  tone(660, { dur: 0.2, vol: 0.06, to: 990 });
  setPhase('draw');
}

function endTurn(why) {
  if (phase !== 'draw' && phase !== 'pick') return;
  timer = REVEAL_SECONDS;
  say(why, NEON.muted);
  if (word) say(`The word was ${word.toUpperCase()}`, NEON.yellow);
  setPhase('reveal');
}

function finish() {
  const ranked = [...players.values()].sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const tie = ranked[1] && ranked[1].score === top.score;
  showResults({
    title: !top ? 'Game over' : tie ? "It's a draw!" : `${top.name} wins!`, color: top && !tie ? top.color : NEON.text,
    columns: ['Points'],
    rows: ranked.map((p, i) => ({ name: p.name, color: p.color, cells: [p.score], first: i === 0 && !tie })),
  });
  sfx.win();
  drawer = null;
  setPhase('end');
  hub.broadcast({ t: 'over', text: !top ? 'Game over' : tie ? "It's a draw!" : `${top.name} wins!` });
}

const name = (slot) => players.get(slot)?.name ?? '?';
const colorOf = (slot) => players.get(slot)?.color ?? NEON.text;
function say(text, color = NEON.text) { feed.unshift({ text, color }); feed = feed.slice(0, 9); }

/** Everyone's phone: role, word or blanks, time. */
function sync() {
  const blanks = word ? pattern(word, shown) : '';
  for (const p of players.values()) {
    const isDrawer = p.slot === drawer;
    let role = 'wait';
    if (phase === 'pick') role = isDrawer ? 'pick' : 'wait';
    if (phase === 'draw') role = isDrawer ? 'draw' : p.got ? 'got' : 'guess';
    if (phase === 'reveal') role = 'reveal';
    hub.send(p.slot, {
      t: 'state', phase, role,
      choices: role === 'pick' ? choices : undefined,
      word: isDrawer || phase === 'reveal' || p.got ? word : undefined,
      blanks, drawer: drawer != null ? name(drawer) : '', time: Math.ceil(timer), score: p.score,
    });
  }
}

// ---- Drawing ------------------------------------------------------------------------------

function clearArt() { strokes = []; actx.clearRect(0, 0, A.w, A.h); }

function redraw() {
  actx.clearRect(0, 0, A.w, A.h);
  for (const s of strokes) paint(s, 0);
}

/** Paint a stroke from point index `from` (in pairs) to its end. */
function paint(s, from) {
  const p = s.p;
  actx.strokeStyle = s.c; actx.fillStyle = s.c;
  actx.lineWidth = s.w * UNIT; actx.lineCap = 'round'; actx.lineJoin = 'round';
  if (p.length === 2) { actx.beginPath(); actx.arc(p[0] * UNIT, p[1] * UNIT, (s.w * UNIT) / 2, 0, Math.PI * 2); actx.fill(); return; }
  actx.beginPath();
  const start = Math.max(0, from - 2);
  actx.moveTo(p[start] * UNIT, p[start + 1] * UNIT);
  for (let i = start + 2; i < p.length; i += 2) actx.lineTo(p[i] * UNIT, p[i + 1] * UNIT);
  actx.stroke();
}

const COLORS = new Set(['#ffffff', '#39f0ff', '#ff4fd8', '#ffd23f', '#7dff6a', '#ff8a3d', '#a77bff', '#ff4f6a', '#0c1020']);

function onStroke(slot, m) {
  if (phase !== 'draw' || slot !== drawer || !Array.isArray(m.p)) return;
  const pts = m.p.slice(0, 400).map((v) => Math.max(0, Math.min(1000, Number(v) || 0)));
  let s = strokes.find((x) => x.id === m.id);
  if (!s) {
    s = { id: m.id, c: COLORS.has(m.c) ? m.c : '#ffffff', w: Math.max(2, Math.min(80, Number(m.w) || 8)), p: [] };
    strokes.push(s);
    if (strokes.length > 600) { strokes.shift(); redraw(); }
  }
  const from = s.p.length;
  s.p.push(...pts);
  paint(s, from);
}

// ---- Guessing ------------------------------------------------------------------------------

function onGuess(slot, m) {
  const p = players.get(slot);
  if (phase !== 'draw' || !p || slot === drawer || p.got) return;
  const text = String(m.text || '').slice(0, 30).trim();
  if (!text) return;
  const result = check(text, word);
  if (result === 'right') {
    p.got = true;
    p.gotAt = timer;
    const pts = guessPoints(timer, correct);
    p.score += pts;
    const d = players.get(drawer);
    if (d) d.score += DRAWER_POINTS;
    correct++;
    say(`${p.name} got it! +${pts}`, p.color);
    sfx.good();
    fx.burst(1550, 300, p.color, 30, 400, 0.7);
    hub.send(slot, { t: 'buzz', p: [40, 40, 120] });
    const guessers = [...players.values()].filter((x) => x.slot !== drawer);
    if (guessers.every((x) => x.got)) { timer = 0; endTurn('Everyone got it!'); return; }
    // Once someone gets it, the clock speeds up for the rest.
    timer = Math.min(timer, Math.max(20, timer * 0.6));
  } else if (result === 'close') {
    say(`${p.name} is close!`, NEON.orange);
    hub.send(slot, { t: 'notice', text: `"${text}" is close!`, color: NEON.orange });
  } else {
    say(`${p.name}: ${text}`, withAlpha(p.color, 0.85));
  }
  sync();
}

// ---- Players -------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  players.set(p.slot, { slot: p.slot, name: p.name, color: p.color, score: 0, got: false, gotAt: 0 });
  if (phase !== 'lobby' && phase !== 'end') order.push(p.slot); // they get a turn to draw too
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  setPhase(phase);
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); sync(); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  players.delete(p.slot);
  toast(`${p.name} left`, p.color);
  if (phase !== 'lobby' && phase !== 'end' && players.size < 2) { finish(); return; }
  if (p.slot === drawer && (phase === 'draw' || phase === 'pick')) { endTurn(`${p.name} left.`); return; }
  setPhase(phase);
});
hub.on('pick', (slot, m) => choose(slot, Number(m.i)));
hub.on('stroke', onStroke);
hub.on('undo', (slot) => { if (slot === drawer && phase === 'draw') { strokes.pop(); redraw(); } });
hub.on('clear', (slot) => { if (slot === drawer && phase === 'draw') clearArt(); });
hub.on('guess', onGuess);
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
hub.connect();
setPhase('lobby');

// ---- Loop ------------------------------------------------------------------------------------

let lastSecond = 0;
loop((dt) => {
  if (phase === 'pick' || phase === 'draw' || phase === 'reveal') {
    timer -= dt;
    if (phase === 'draw') {
      const next = revealFor(word, 1 - timer / DRAW_SECONDS, revealOrder);
      if (next.length !== shown.length) { shown = next; sync(); }
      if (timer < 10 && Math.ceil(timer) !== lastSecond) sfx.tick();
    }
    if (Math.ceil(timer) !== lastSecond) { lastSecond = Math.ceil(timer); sync(); }
    if (timer <= 0) {
      if (phase === 'pick') choose(drawer, Math.floor(Math.random() * choices.length));
      else if (phase === 'draw') endTurn("Time's up!");
      else nextTurn();
    }
  }
  fx.update(dt);
  draw();
});

// ---- Rendering ---------------------------------------------------------------------------------

function draw() {
  ctx.drawImage(bg, 0, 0);
  ctx.drawImage(art, A.x, A.y);
  ctx.textBaseline = 'alphabetic';
  // Top bar: who's drawing, the blanks, the clock.
  if (phase === 'pick' || phase === 'draw' || phase === 'reveal') {
    ctx.textAlign = 'left';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillStyle = colorOf(drawer);
    ctx.fillText(phase === 'pick' ? `${name(drawer)} is choosing a word...` : `${name(drawer)} is drawing`, A.x, 60);
    ctx.font = '800 54px ui-monospace, monospace';
    ctx.fillStyle = phase === 'reveal' ? NEON.yellow : NEON.text;
    ctx.fillText(phase === 'reveal' ? word.toUpperCase() : word ? pattern(word, shown) : '', A.x, 124);
    ctx.textAlign = 'right';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.fillStyle = timer < 10 && phase === 'draw' ? NEON.red : NEON.text;
    ctx.fillText(String(Math.max(0, Math.ceil(timer))), A.x + A.w, 120);
    ctx.font = '600 22px system-ui, sans-serif'; ctx.fillStyle = NEON.muted;
    ctx.fillText(`Turn ${turn + 1} of ${order.length}`, A.x + A.w, 56);
  }
  // Scores.
  const x0 = 1270, w = 610;
  ctx.textAlign = 'left';
  ctx.font = '900 48px system-ui, sans-serif'; ctx.fillStyle = COLOR;
  ctx.fillText('SKETCH CLASH', x0, 100);
  [...players.values()].sort((a, b) => b.score - a.score).forEach((p, i) => {
    const y = 150 + i * 62;
    roundRect(ctx, x0, y, w, 52, 12);
    ctx.fillStyle = p.got ? withAlpha(p.color, 0.22) : 'rgba(255,255,255,0.04)'; ctx.fill();
    ctx.font = '700 28px system-ui, sans-serif'; ctx.fillStyle = p.color; ctx.textAlign = 'left';
    ctx.fillText(`${p.slot === drawer && phase !== 'end' ? '✎ ' : p.got ? '✓ ' : ''}${p.name}`, x0 + 18, y + 36);
    ctx.textAlign = 'right'; ctx.fillStyle = NEON.text; ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText(String(p.score), x0 + w - 18, y + 36);
  });
  // Guess feed.
  ctx.textAlign = 'left';
  ctx.font = '600 26px system-ui, sans-serif';
  const top = 150 + Math.max(4, players.size) * 62 + 30;
  feed.slice(0, Math.floor((1020 - top) / 38)).forEach((f, i) => {
    ctx.globalAlpha = 1 - i * 0.08;
    ctx.fillStyle = f.color;
    ctx.fillText(f.text.length > 38 ? `${f.text.slice(0, 37)}…` : f.text, x0, top + i * 38);
  });
  ctx.globalAlpha = 1;
  fx.draw(ctx);

}

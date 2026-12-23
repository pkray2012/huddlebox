// Sketch Clash, TV side: one player draws a secret word on their phone,
// the drawing appears live on the TV, everyone else types guesses.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, tone, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, escapeHtml,
} from '../kit/tv.js';
import { hudEl, put, avatar, pop } from '../kit/hud.js';
import { buildDesk } from './world.js';
import { WORDS } from './words.js';
import { DRAW_SECONDS, PICK_SECONDS, REVEAL_SECONDS, check, pattern, revealFor, guessPoints, DRAWER_POINTS, pickWords, INKS, ERASER } from './rules.js';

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
const A = { x: 72, y: 172, w: 1120, h: 840 };
const UNIT = A.w / 1000;

buildDesk(A);
const art = document.createElement('canvas');
art.id = 'art';
art.width = A.w; art.height = A.h;
document.body.appendChild(art);
const actx = art.getContext('2d');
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
  say(why, '#a9a1c8');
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
function say(text, color = NEON.text, quiet = false) { feed.unshift({ text, color, quiet }); feed = feed.slice(0, 9); }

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
  actx.globalCompositeOperation = s.c === ERASER ? 'destination-out' : 'source-over';
  actx.strokeStyle = s.c; actx.fillStyle = s.c;
  actx.lineWidth = s.w * UNIT; actx.lineCap = 'round'; actx.lineJoin = 'round';
  if (p.length === 2) { actx.beginPath(); actx.arc(p[0] * UNIT, p[1] * UNIT, (s.w * UNIT) / 2, 0, Math.PI * 2); actx.fill(); return; }
  actx.beginPath();
  const start = Math.max(0, from - 2);
  actx.moveTo(p[start] * UNIT, p[start + 1] * UNIT);
  for (let i = start + 2; i < p.length; i += 2) actx.lineTo(p[i] * UNIT, p[i + 1] * UNIT);
  actx.stroke();
}

const COLORS = new Set([...INKS, ERASER]);

function onStroke(slot, m) {
  if (phase !== 'draw' || slot !== drawer || !Array.isArray(m.p)) return;
  const pts = m.p.slice(0, 400).map((v) => Math.max(0, Math.min(1000, Number(v) || 0)));
  let s = strokes.find((x) => x.id === m.id);
  if (!s) {
    s = { id: m.id, c: COLORS.has(m.c) ? m.c : INKS[0], w: Math.max(2, Math.min(80, Number(m.w) || 8)), p: [] };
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
    pop(1540, 420, `+${pts}`, p.color, 'pts');
    hub.send(slot, { t: 'buzz', p: [40, 40, 120] });
    const guessers = [...players.values()].filter((x) => x.slot !== drawer);
    if (guessers.every((x) => x.got)) { timer = 0; endTurn('Everyone got it!'); return; }
    // Once someone gets it, the clock speeds up for the rest.
    timer = Math.min(timer, Math.max(20, timer * 0.6));
  } else if (result === 'close') {
    say(`${p.name} is close!`, NEON.orange);
    hub.send(slot, { t: 'notice', text: `"${text}" is close!`, color: NEON.orange });
  } else {
    say(`${p.name}: ${text}`, p.color, true);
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
  draw();
});

// ---- Rendering ---------------------------------------------------------------------------------

const top = hudEl('word-bar');
const side = hudEl('sketch-side');
const wait = hudEl('waiting');

/** The word as letter tiles: blanks until the TV gives a letter away. */
const tiles = (text) => [...text].map((c) => (c === ' ' ? '<s></s>' : `<u class="${c === '_' ? '' : 'on'}">${c === '_' ? '' : escapeHtml(c.toUpperCase())}</u>`)).join('');

function draw() {
  const live = phase === 'pick' || phase === 'draw' || phase === 'reveal';
  document.body.classList.toggle('idle', !live);
  if (!live) { put(top, ''); put(side, ''); put(wait, ''); return; }
  const secs = Math.max(0, Math.ceil(timer));
  const shownWord = [...word].map((c, i) => (c === ' ' || phase === 'reveal' || shown.includes(i) ? c : '_')).join('');
  put(top, `<div class="artist">${avatar(name(drawer), colorOf(drawer))}<span><b>${escapeHtml(name(drawer))}</b><small>${phase === 'pick' ? 'is choosing a word' : phase === 'draw' ? 'is drawing' : 'drew this'}</small></span></div>
    <div class="letters${phase === 'reveal' ? ' done' : ''}">${word ? tiles(shownWord) : ''}</div>
    <div class="clock${secs < 10 && phase === 'draw' ? ' low' : ''}">${secs}</div>`);
  put(wait, phase === 'pick' ? `<b>${escapeHtml(name(drawer))} is picking a word</b><p>Get your guesses ready</p>` : '');
  put(side, `<h1 class="title">Sketch Clash</h1><p class="turn-no">Turn ${turn + 1} of ${order.length}</p>
    <div class="players">${[...players.values()].sort((a, b) => b.score - a.score).map((p) => `<div class="row${p.got ? ' on' : ''}" style="--c:${p.color}">${avatar(p.name, p.color)}<span>${escapeHtml(p.name)}</span>${p.slot === drawer ? '<em>Drawing</em>' : p.got ? '<em class="ok">Got it!</em>' : ''}<b class="num">${p.score}</b></div>`).join('')}</div>
    <div class="chat">${feed.slice(0, Math.max(3, 9 - players.size)).map((f) => `<p class="${f.quiet ? 'quiet' : ''}" style="--c:${f.color}">${escapeHtml(f.text)}</p>`).join('')}</div>`);
}

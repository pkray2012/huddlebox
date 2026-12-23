// Drag Duel, TV side: everyone races a quarter mile at once, one lane each.
// Each phone runs its own car (engine.js) so launch and shift timing never suffer
// from Wi-Fi lag; the TV runs the start lights, draws the race and ranks the times.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, tone, noise, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { Chips, Big, hudEl, put, avatar, pop } from '../kit/hud.js';
import { World } from './world.js';
import { artReady } from '../kit/scenery.js';
import { DRAG, Bot } from './engine.js';

const TITLE = 'Drag Duel';
const COLOR = NEON.pink;
const AMBER = 0.55;              // seconds between amber lights
const TIMEOUT = 25;              // seconds after green before the race is called

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    'Watch the lights. Tap <b>GO</b> the moment they turn <b>green</b>',
    'Too early and you get a <b>penalty</b>',
    'Tap <b>SHIFT</b> when the needle hits the <b>green zone</b> on your phone',
    'Fire your <b>NOS</b> once per race. Lowest time wins',
  ],
});

const world = new World();
const hub = new Hub();

const racers = new Map();        // slot -> { slot, name, color, d, v, g, rpm, done, time, foul, rt, pf, at, shown }
const wins = new Map();
let bot = null;                  // solo rival
let phase = 'lobby';             // lobby | staging | race | end
let raceId = 0;
let greenAt = 0;                 // performance.now() seconds when the TV shows green
let treeAt = 0;
let quietJoins = true;
let finishOrder = [];
let lightsShown = 0;

const now = () => performance.now() / 1000;

// ---- Flow -------------------------------------------------------------------------------------

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, {
    hint: hub.players.size === 1 ? 'Solo? You\'ll race the <b>Rival</b>. Press <b>Start</b> on your phone (or OK)' : 'Press <b>Start</b> on any phone (or OK on the remote)',
    note: (p) => (wins.get(p.slot) ? ` <small>${wins.get(p.slot)} 🏆</small>` : ''),
  });
  if (next !== 'end') hideResults();
  hub.broadcast({ t: 'phase', phase: next });
}

function start() {
  if (phase === 'staging' || phase === 'race' || hub.players.size === 0) return;
  raceId++;
  racers.clear();
  finishOrder = [];
  for (const p of hub.players.values()) racers.set(p.slot, newRacer(p));
  bot = racers.size === 1 ? new Bot(0.55 + Math.random() * 0.3) : null;
  // Phones start their lights when the message lands. The TV waits for the slowest phone,
  // so nobody who watches the TV ever sees green before their own phone does.
  const lag = Math.max(0, ...[...hub.players.values()].map((p) => p.lag || 0)) / 1000;
  const hold = 0.5 + Math.random() * 1.1;
  hub.broadcast({ t: 'tree', id: raceId, amber: AMBER, hold });
  treeAt = now() + lag / 2 + 0.03;
  greenAt = treeAt + AMBER * 2 + hold;
  lightsShown = 0;
  setPhase('staging');
}

function newRacer(p) {
  return { slot: p.slot, name: p.name, color: p.color, d: 0, v: 0, g: 0, rpm: DRAG.idle, done: false, time: 0, foul: false, rt: null, pf: 0, at: now(), shown: 0, nosUntil: 0 };
}

function finish() {
  const list = [...racers.values()];
  if (bot) list.push(botRacer());
  list.sort((a, b) => (a.done !== b.done ? (a.done ? -1 : 1) : a.done ? a.time - b.time : b.d - a.d));
  const top = list[0];
  const winner = top?.done ? top : null;
  if (winner && winner.slot >= 0) wins.set(winner.slot, (wins.get(winner.slot) || 0) + 1);
  const title = winner ? `${winner.name} wins!` : 'Nobody finished';
  showResults({
    title, color: winner ? winner.color : NEON.text,
    columns: ['Time', 'Reaction', 'Perfect', 'Wins'],
    rows: list.map((r, i) => ({
      name: r.name, color: r.color, first: i === 0 && !!winner,
      cells: [r.done ? `${r.time.toFixed(3)}s` : 'DNF', r.foul ? 'Jumped!' : r.rt != null ? `${r.rt.toFixed(3)}s` : '—', `${r.pf}/4`, r.slot >= 0 ? String(wins.get(r.slot) || 0) : '—'],
    })),
  });
  setPhase('end');
  hub.broadcast({ t: 'over', text: title });
  if (winner) sfx.win();
}

function botRacer() {
  const c = bot.car;
  return { slot: -1, name: 'Rival', color: '#aab4d8', d: c.d, v: c.v, g: c.gear, rpm: c.rpm, done: c.done, time: c.time, foul: false, rt: bot.react, pf: c.perfects, shown: c.d, nosUntil: c.nosLeft > 0 ? Infinity : 0 };
}

// ---- Players ------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  hub.send(p.slot, { t: 'phase', phase: phase === 'lobby' || phase === 'end' ? phase : 'watch' });
  if (phase === 'lobby') setPhase('lobby');
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase: racers.has(p.slot) ? phase : 'watch' }); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  racers.delete(p.slot);
  wins.delete(p.slot);
  toast(`${p.name} left`, p.color);
  if (hub.players.size === 0 && phase !== 'lobby') setPhase('lobby');
  else if (phase === 'lobby') setPhase('lobby');
});
hub.on('run', (slot, m) => {
  const r = racers.get(slot);
  if (!r || m.id !== raceId || phase === 'end') return;
  const wasDone = r.done;
  Object.assign(r, { d: m.d, v: m.v, g: m.g, rpm: m.rpm, done: !!m.done, time: m.time, foul: !!m.foul, rt: m.rt, pf: m.pf, at: now() });
  if (m.ev === 'perfect') { world.perfect(laneOf(r), lanes().length, r.shown); popOver(r, 'Perfect!', NEON.green); tone(1200, { dur: 0.08, vol: 0.05 }); }
  if (m.ev === 'foul') { toast(`${r.name} jumped the start!`, r.color); sfx.bad(); }
  if (m.ev === 'nos') { r.nosUntil = now() + DRAG.nos; tone(150, { dur: 0.6, vol: 0.07, to: 500, type: 'sawtooth' }); }
  if (r.done && !wasDone) onFinish(r);
});
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
await artReady(); // the drawings, so they're there when the loading screen goes away
hub.connect();
setPhase('lobby');

function onFinish(r) {
  finishOrder.push(r.slot);
  const place = finishOrder.length + (bot?.car.done && bot.car.time < r.time ? 1 : 0);
  world.finish(laneOf(r), lanes().length, r.color);
  if (place === 1) { noise({ dur: 0.3, vol: 0.12 }); sfx.good(); }
  hub.send(r.slot, { t: 'notice', text: `${ordinal(place)} · ${r.time.toFixed(3)}s`, color: r.color, ms: 4000 });
}

// ---- Loop ------------------------------------------------------------------------------------

loop((dt) => {
  const t = now();
  if (phase === 'staging') {
    const n = Math.min(4, Math.floor((t - treeAt) / AMBER) + 1);
    const lights = t >= greenAt ? 4 : Math.min(3, Math.max(0, n));
    if (lights > lightsShown) { lightsShown = lights; lights === 4 ? sfx.go() : sfx.tick(); }
    if (t >= greenAt) setPhase('race');
  }
  if (phase === 'race') {
    if (bot) for (let i = 0; i < 4; i++) bot.update(dt / 4);
    const all = [...racers.values()];
    const done = all.every((r) => r.done) && (!bot || bot.car.done || t - greenAt > 20);
    if (done || t - greenAt > TIMEOUT) finish();
  }
  // Show positions smoothly: extrapolate a little from the last report, then ease toward it.
  for (const r of racers.values()) {
    const target = r.done ? DRAG.length : Math.min(DRAG.length, r.d + r.v * Math.min(0.15, t - r.at));
    r.shown += (target - r.shown) * Math.min(1, dt * 14);
  }
  const list = phase === 'lobby' ? lobbyCars() : lanes();
  world.draw(list.map((r) => ({
    name: r.name, color: r.color, d: r.slot === -1 ? r.d : r.shown, v: r.done ? 0 : r.v, rpm: r.rpm, nos: !r.done && t < r.nosUntil,
  })), { lights: phase === 'race' ? 4 : phase === 'staging' ? lightsShown : 0, phase, dt, now: t });
  drawHud(list, t);
});

/** Cars in lane order (by slot, the solo rival last). */
function lanes() {
  const list = [...racers.values()].sort((a, b) => a.slot - b.slot);
  if (bot) list.push(botRacer());
  return list;
}
const laneOf = (r) => Math.max(0, lanes().findIndex((x) => x.slot === r.slot));
/** Everyone in the room parks on the start line while they wait. */
const lobbyCars = () => [...hub.players.values()].sort((a, b) => a.slot - b.slot).map(newRacer);

// ---- HUD -------------------------------------------------------------------------------------

const big = new Big();
const clock = hudEl('race-clock');
const track = hudEl('track');
const board = new Chips('left');

function popOver(r, text, color) {
  const n = lanes().length, p = world.stage.project({ x: world.x(laneOf(r), n), y: 3.2, z: -r.shown });
  if (!p.behind) pop(p.x, p.y, text, color);
}

function drawHud(list, t) {
  const racing = phase === 'staging' || phase === 'race';
  clock.classList.toggle('hidden', !racing);
  put(clock, `${Math.max(0, phase === 'race' ? t - greenAt : 0).toFixed(2)}<small>s</small>`);
  const order = [...list].sort((a, b) => (a.done && b.done ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.shown - a.shown));
  board.set(!racing ? [] : order.map((r, i) => ({
    rank: i + 1, name: r.name, color: r.color, hot: t < r.nosUntil && !r.done,
    sub: r.foul && !r.done && r.v === 0 ? 'Penalty' : r.done ? `${r.time.toFixed(3)} s` : `Gear ${r.g + 1} · ${Math.round((r.v * 3.6) / 5) * 5} km/h`,
  })));
  // The strip from above: everyone's place on the quarter mile.
  track.classList.toggle('hidden', !racing);
  if (racing) {
    if (track.childElementCount !== list.length) track.innerHTML = list.map((r) => avatar(r.name, r.color)).join('');
    list.forEach((r, i) => { track.children[i].style.transform = `translateX(${(((r.slot === -1 ? r.d : r.shown) / DRAG.length) * 40).toFixed(2)}vw)`; });
  }
  if (phase === 'race' && t - greenAt < 0.9) big.set('GO!', NEON.green);
  else if (phase === 'staging' && lightsShown > 0) big.set('Ready...', NEON.yellow);
  else big.set('');
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

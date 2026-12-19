// Drag Duel, TV side: everyone races a quarter mile at once, one lane each.
// Each phone runs its own car (engine.js) so launch and shift timing never suffer
// from Wi-Fi lag; the TV runs the start lights, draws the race and ranks the times.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx, tone, noise,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { DRAG, Bot } from './engine.js';

const TITLE = 'Drag Duel';
const COLOR = NEON.pink;
const START_X = 230, FINISH_X = 1780, TOP = 230, BOTTOM = 1050;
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

const { ctx } = createStage(document.getElementById('stage'));
const fx = new Particles(400);
const hub = new Hub();
const bg = drawBackground();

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
  return { slot: p.slot, name: p.name, color: p.color, d: 0, v: 0, g: 0, rpm: DRAG.idle, done: false, time: 0, foul: false, rt: null, pf: 0, at: now(), shown: 0, flag: 0 };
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
  return { slot: -1, name: 'Rival', color: '#6b7399', d: c.d, v: c.v, g: c.gear, rpm: c.rpm, done: c.done, time: c.time, foul: false, rt: bot.react, pf: c.perfects, shown: c.d };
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
  if (m.ev === 'perfect') { r.flag = 1; fx.ring(laneX(r.d), laneY(r), NEON.green, 70, 0.35); tone(1200, { dur: 0.08, vol: 0.05 }); }
  if (m.ev === 'foul') { toast(`${r.name} jumped the start!`, r.color); sfx.bad(); }
  if (m.ev === 'nos') { tone(150, { dur: 0.6, vol: 0.07, to: 500, type: 'sawtooth' }); }
  if (r.done && !wasDone) onFinish(r);
});
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
hub.connect();
setPhase('lobby');

function onFinish(r) {
  finishOrder.push(r.slot);
  const place = finishOrder.length + (bot?.car.done && bot.car.time < r.time ? 1 : 0);
  fx.burst(FINISH_X, laneY(r), r.color, 40, 420, 0.8);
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
    r.flag = Math.max(0, r.flag - dt * 2);
    if (phase === 'race' && r.v > 5 && !r.done) fx.burst(laneX(r.shown) - 60, laneY(r) + 18, withAlpha(r.color, 1), 1, 80, 0.3);
  }
  fx.update(dt);
  draw(t);
});

// ---- Drawing ---------------------------------------------------------------------------------

const lanes = () => {
  const list = [...racers.values()].sort((a, b) => a.slot - b.slot);
  if (bot) list.push(botRacer());
  return list;
};
const laneH = () => Math.min(150, (BOTTOM - TOP) / Math.max(1, racers.size + (bot ? 1 : 0)));
function laneY(r) {
  const list = lanes(), i = Math.max(0, list.findIndex((x) => x.slot === r.slot));
  const h = laneH(), total = h * list.length;
  return TOP + (BOTTOM - TOP - total) / 2 + h * (i + 0.6);
}
const laneX = (d) => START_X + (FINISH_X - START_X) * (d / DRAG.length);

function drawBackground() {
  const c = backdrop({ tint: COLOR, grid: 0 });
  const g = c.getContext('2d');
  // Skyline.
  let x = 0, seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#0c1024';
  while (x < W) { const w = 50 + rnd() * 110, h = 60 + rnd() * 150; g.fillRect(x, TOP - 30 - h, w - 6, h); x += w; }
  g.fillStyle = '#10142a';
  g.fillRect(0, TOP - 30, W, BOTTOM - TOP + 60);
  g.fillStyle = withAlpha(COLOR, 0.8); g.fillRect(0, TOP - 32, W, 3);
  // Start and finish lines.
  g.fillStyle = withAlpha(NEON.text, 0.5); g.fillRect(START_X, TOP - 30, 4, BOTTOM - TOP + 60);
  for (let y = TOP - 30, k = 0; y < BOTTOM + 30; y += 18, k++) for (let i = 0; i < 2; i++) {
    g.fillStyle = (k + i) % 2 ? '#ffffff' : '#05070f';
    g.fillRect(FINISH_X + i * 18, y, 18, 18);
  }
  g.font = '800 26px system-ui, sans-serif'; g.fillStyle = withAlpha(NEON.text, 0.5); g.textAlign = 'center';
  g.fillText('402 m', FINISH_X + 18, TOP - 46);
  return c;
}

function draw(t) {
  ctx.drawImage(bg, 0, 0);
  const list = phase === 'lobby' ? [] : lanes();
  const h = laneH();
  // Lane separators and distance marks.
  ctx.fillStyle = withAlpha(NEON.text, 0.08);
  list.forEach((r) => { const y = laneY(r) + h * 0.4; ctx.fillRect(START_X, y, FINISH_X - START_X, 2); });
  for (let m = 100; m < DRAG.length; m += 100) { ctx.fillStyle = withAlpha(NEON.text, 0.1); ctx.fillRect(laneX(m), TOP - 30, 2, BOTTOM - TOP + 60); }
  fx.draw(ctx);
  for (const r of list) drawCar(r, h, t);
  drawTree(t);
  if (phase === 'race' || phase === 'end') {
    const el = Math.max(0, t - greenAt);
    ctx.font = '900 56px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = NEON.text;
    ctx.fillText(phase === 'race' ? `${el.toFixed(2)}s` : '', W - 40, 80);
  }
}

function drawCar(r, h, t) {
  const x = laneX(r.slot === -1 ? r.d : r.shown), y = laneY(r);
  const s = Math.min(1, h / 120);
  // Name and live readout on the left.
  ctx.textAlign = 'right'; ctx.font = `800 ${Math.round(26 * s + 4)}px system-ui, sans-serif`; ctx.fillStyle = r.color;
  ctx.fillText(r.name.slice(0, 10), START_X - 20, y - 4);
  ctx.font = `700 ${Math.round(18 * s + 4)}px system-ui, sans-serif`; ctx.fillStyle = NEON.muted;
  const sub = r.foul && !r.done && r.v === 0 ? 'PENALTY' : r.done ? `${r.time.toFixed(3)}s` : `G${r.g + 1} · ${Math.round(r.v * 3.6)} km/h`;
  ctx.fillText(sub, START_X - 20, y + 22 * s + 4);
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  glow(ctx, -40, 0, r.color, 80);
  // Side profile: low wedge body, cabin, two wheels. Nose points right.
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.moveTo(-90, 6); ctx.lineTo(-90, -14); ctx.lineTo(-60, -18); ctx.lineTo(-38, -34); ctx.lineTo(0, -34);
  ctx.lineTo(18, -18); ctx.lineTo(10, -16); ctx.lineTo(10, 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#05070f';
  ctx.beginPath(); ctx.moveTo(-34, -29); ctx.lineTo(-4, -29); ctx.lineTo(8, -19); ctx.lineTo(-48, -19); ctx.closePath(); ctx.fill();
  ctx.fillRect(-96, -24, 10, 10);                                       // wing
  for (const wx of [-66, -6]) {
    ctx.beginPath(); ctx.arc(wx, 8, 13, 0, Math.PI * 2); ctx.fillStyle = '#05070f'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = withAlpha(NEON.text, 0.6); ctx.stroke();
  }
  if (r.flag > 0) { ctx.globalAlpha = r.flag; ctx.font = '900 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = NEON.green; ctx.fillText('PERFECT', -40, -46); ctx.globalAlpha = 1; }
  ctx.restore();
}

function drawTree(t) {
  if (phase !== 'staging' && !(phase === 'race' && t - greenAt < 1.2)) return;
  const cx = W / 2, cy = 100;
  roundRect(ctx, cx - 250, cy - 60, 500, 120, 30); ctx.fillStyle = '#0b0f1aee'; ctx.fill();
  const lit = phase === 'race' ? 4 : lightsShown;
  for (let i = 0; i < 4; i++) {
    const x = cx - 165 + i * 110;
    const green = i === 3, on = green ? lit === 4 : lit > i && lit < 4;
    const col = green ? NEON.green : NEON.yellow;
    ctx.beginPath(); ctx.arc(x, cy, 38, 0, Math.PI * 2);
    ctx.fillStyle = on ? col : '#1b2140'; ctx.fill();
    if (on) glow(ctx, x, cy, col, 110);
  }
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

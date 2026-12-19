// Tilt Rally, TV side: top-down neon racing on one shared screen.
// Phones are steering wheels (tilt), with Brake and Boost buttons.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx, tone, noise,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { TRACKS } from './tracks.js';
import { RallySim, RULES } from './sim.js';

const TITLE = 'Tilt Rally';
const COLOR = NEON.orange;
const params = new URLSearchParams(location.search);

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    'Hold your phone sideways like a <b>steering wheel</b> and tilt',
    'Your car drives itself. <b>Brake</b> for tight corners',
    '<b>Boost</b> recharges. Hit the ⟫ pads for free speed',
    `First to finish <b>${RULES.laps} laps</b> wins`,
  ],
});

const { ctx } = createStage(document.getElementById('stage'));
const fx = new Particles(500);
const hub = new Hub();

let trackNo = Math.max(0, TRACKS.findIndex((t) => t.name.toLowerCase().startsWith(params.get('track') || '~')));
let sim, trackImg;
let phase = 'lobby';     // lobby | countdown | race | end
let timer = 0;
let quietJoins = true;
let shake = 0;

function loadTrack(k) {
  const old = sim;
  sim = new RallySim(TRACKS[k], onEvent);
  for (const p of hub.players.values()) sim.addCar(p.slot, p.name, p.color);
  if (old) for (const c of old.cars.values()) { const n = sim.cars.get(c.slot); if (n) n.color = c.color; }
  trackImg = drawTrack(sim);
}

function onEvent(e) {
  const car = sim.cars.get(e.slot);
  if (e.type === 'boost') { tone(200, { dur: 0.4, vol: 0.07, to: 700, type: 'sawtooth' }); }
  if (e.type === 'pad') { tone(500, { dur: 0.15, vol: 0.06, to: 900 }); fx.ring(e.x, e.y, NEON.yellow, 60, 0.3); }
  if (e.type === 'bump') { noise({ dur: 0.08, vol: 0.12 }); fx.burst(e.x, e.y, '#ffffff', 8, 250, 0.3); for (const s of e.slots) hub.send(s, { t: 'buzz', p: 40 }); shake = Math.max(shake, 4); }
  if (e.type === 'lap') { hub.send(e.slot, { t: 'notice', text: e.lap === RULES.laps ? 'Final lap!' : `Lap ${e.lap}/${RULES.laps}`, color: car?.color }); if (e.lap === RULES.laps) sfx.good(); }
  if (e.type === 'finish') {
    sfx.win();
    fx.burst(car.x, car.y, car.color, 60, 500, 1);
    hub.send(e.slot, { t: 'notice', text: `Finished ${ordinal(e.place)}!`, color: car.color, ms: 4000 });
    if (e.place === 1) { graceLeft = RULES.finishGrace; toast(`${car.name} wins! ${RULES.finishGrace}s for everyone else`, car.color); }
  }
}
let graceLeft = 0;

const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// ---- Track art, drawn once ----------------------------------------------------------------

function drawTrack(s) {
  const c = backdrop({ tint: s.track.color });
  const g = c.getContext('2d');
  const path = () => { g.beginPath(); s.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };
  g.lineJoin = 'round'; g.lineCap = 'round';
  path(); g.strokeStyle = withAlpha(s.track.color, 0.12); g.lineWidth = s.track.width + 50; g.stroke();
  path(); g.strokeStyle = s.track.color; g.lineWidth = s.track.width + 8; g.stroke();
  path(); g.strokeStyle = '#161c34'; g.lineWidth = s.track.width; g.stroke();
  path(); g.strokeStyle = withAlpha(NEON.text, 0.12); g.lineWidth = 3; g.setLineDash([26, 26]); g.stroke(); g.setLineDash([]);
  // Boost pads: chevrons pointing along the track.
  for (const i of s.pads) {
    const p = s.pts[i];
    g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.ty, p.tx));
    g.strokeStyle = NEON.yellow; g.lineWidth = 6;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(k * 22 - 10, -26); g.lineTo(k * 22 + 6, 0); g.lineTo(k * 22 - 10, 26); g.stroke(); }
    g.restore();
  }
  // Start line: a checkered strip across the road.
  const p = s.pts[0];
  g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.ty, p.tx));
  const half = s.track.width / 2, sq = 10;
  for (let y = -half, r = 0; y < half; y += sq, r++) for (let x = 0; x < 2; x++) {
    g.fillStyle = (r + x) % 2 ? '#ffffff' : '#05070f';
    g.fillRect(-sq + x * sq, y, sq, sq);
  }
  g.restore();
  g.font = '800 34px system-ui, sans-serif'; g.textAlign = 'right'; g.fillStyle = withAlpha(s.track.color, 0.7);
  g.fillText(s.track.name.toUpperCase(), W - 40, H - 36);
  return c;
}

// ---- Flow -------------------------------------------------------------------------------------

function setPhase(next) {
  phase = next;
  sim.racing = next === 'race';
  renderLobby(next === 'lobby', hub.players, { hint: `Track: <b>${TRACKS[trackNo].name}</b>. Press <b>Start</b> on any phone (or OK on the remote)` });
  if (next !== 'end') hideResults();
  hub.broadcast({ t: 'phase', phase: next });
}

function start() {
  if (phase === 'countdown' || phase === 'race' || sim.cars.size === 0) return;
  if (phase === 'end') { trackNo = (trackNo + 1) % TRACKS.length; loadTrack(trackNo); }
  sim.resetRace();
  graceLeft = 0;
  timer = 3.999;
  setPhase('countdown');
}

function finish() {
  const order = sim.standings();
  const fmt = (t) => (Number.isFinite(t) ? `${t.toFixed(1)}s` : '—');
  const top = order[0];
  showResults({
    title: top?.done ? `${top.name} wins!` : 'Race over', color: top?.done ? top.color : NEON.text,
    columns: ['Time', 'Best lap'],
    rows: order.map((c, i) => ({ name: c.name, color: c.color, cells: [c.done ? fmt(c.finishTime) : `Lap ${Math.min(RULES.laps, c.lap + 1)}`, fmt(c.best)], first: i === 0 && c.done })),
    hint: `Next track: <b>${TRACKS[(trackNo + 1) % TRACKS.length].name}</b>. Press <b>Play again</b> on a phone, or OK on the remote.`,
  });
  setPhase('end');
  hub.broadcast({ t: 'over', text: top?.done ? `${top.name} wins!` : 'Race over' });
}

// ---- Players ------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  const car = sim.addCar(p.slot, p.name, p.color);
  if (phase === 'race' || phase === 'countdown') car.out = true; // races from the next start
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  hub.send(p.slot, { t: 'phase', phase });
  renderLobby(phase === 'lobby', hub.players, { hint: `Track: <b>${TRACKS[trackNo].name}</b>. Press <b>Start</b> on any phone` });
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase }); });
hub.on('lost', (p) => { sim.setInput(p.slot, {}); toast(`${p.name} lost connection...`, p.color); });
hub.on('leave', (p) => {
  sim.removeCar(p.slot);
  toast(`${p.name} left`, p.color);
  if (sim.cars.size === 0 && phase !== 'lobby') { setPhase('lobby'); return; }
  renderLobby(phase === 'lobby', hub.players, { hint: `Track: <b>${TRACKS[trackNo].name}</b>` });
});
hub.on('input', (slot, m) => sim.setInput(slot, m));
hub.on('start', () => start());
addEventListener('keydown', (e) => {
  if (isOk(e)) start();
  if (e.key === 'ArrowRight' && (phase === 'lobby')) { trackNo = (trackNo + 1) % TRACKS.length; loadTrack(trackNo); setPhase('lobby'); }
});
loadTrack(trackNo);
hub.connect();
setPhase('lobby');

// Phone dashboard: place, lap, boost charge.
setInterval(() => {
  const order = sim.standings();
  order.forEach((c, i) => hub.send(c.slot, {
    t: 'status', place: i + 1, of: order.length, lap: Math.min(RULES.laps, Math.max(1, c.lap + 1)), laps: RULES.laps,
    charge: +c.charge.toFixed(2), done: c.done,
  }));
}, 150);

// ---- Loop ------------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'countdown') {
    const before = Math.ceil(timer);
    timer -= dt;
    if (Math.ceil(timer) !== before && timer > 0) sfx.tick();
    if (timer <= 0) { sfx.go(); setPhase('race'); }
  }
  const steps = Math.ceil(dt / (1 / 120));
  for (let i = 0; i < steps; i++) sim.update(dt / steps);
  if (phase === 'race') {
    if (graceLeft > 0) { graceLeft -= dt; if (graceLeft <= 0) finish(); }
    if ([...sim.cars.values()].every((c) => c.done || c.out)) finish();
  }
  // Exhaust and drift sparks.
  for (const c of sim.cars.values()) {
    if (c.boost > 0 || c.pad > 0) fx.burst(c.x - Math.cos(c.a) * 22, c.y - Math.sin(c.a) * 22, c.boost > 0 ? NEON.cyan : NEON.yellow, 2, 120, 0.35);
    if (c.drift > 120) fx.burst(c.x, c.y, '#ffffff', 1, 60, 0.25);
  }
  fx.update(dt);
  draw(dt, now);
});

function draw(dt, now) {
  ctx.save();
  if (shake > 0.3) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= Math.pow(0.02, dt); }
  ctx.drawImage(trackImg, 0, 0);
  fx.draw(ctx);
  for (const c of sim.cars.values()) drawCar(c);
  ctx.restore();
  drawHud(now);
}

function drawCar(c) {
  glow(ctx, c.x, c.y, c.color, c.boost > 0 ? 70 : 44);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.a);
  ctx.globalAlpha = (c.done || c.out) && phase === 'race' ? 0.45 : 1;
  roundRect(ctx, -22, -13, 44, 26, 8);
  ctx.fillStyle = c.color; ctx.fill();
  ctx.fillStyle = '#05070f';
  roundRect(ctx, -6, -9, 14, 18, 4); ctx.fill();                       // cockpit
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(18, -11, 4, 6); ctx.fillRect(18, 5, 4, 6);                // headlights
  ctx.restore();
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = c.color;
  ctx.fillText(c.name, c.x, c.y - 30);
}

function drawHud() {
  if (phase === 'lobby') return;
  // Standings strip along the top.
  const order = sim.standings();
  const w = Math.min(230, (W - 80) / Math.max(1, order.length));
  order.forEach((c, i) => {
    const x = 40 + i * w;
    roundRect(ctx, x, 20, w - 12, 64, 12);
    ctx.fillStyle = withAlpha(c.color, 0.14); ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = NEON.text;
    ctx.fillText(String(i + 1), x + 14, 64);
    ctx.font = '700 22px system-ui, sans-serif'; ctx.fillStyle = c.color;
    ctx.fillText(c.name.slice(0, 9), x + 46, 50);
    ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = NEON.muted;
    ctx.fillText(c.out ? 'Next race' : c.done ? 'Finished' : `Lap ${Math.min(RULES.laps, Math.max(1, c.lap + 1))}/${RULES.laps}`, x + 46, 74);
  });
  if (phase === 'countdown') {
    // Start lights.
    const n = Math.ceil(timer) - 1;
    for (let i = 0; i < 3; i++) {
      const on = i < 3 - n;
      ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 110, H / 2 - 60, 40, 0, Math.PI * 2);
      ctx.fillStyle = on ? (n === 0 ? NEON.green : NEON.red) : '#1b2140'; ctx.fill();
      if (on) glow(ctx, W / 2 + (i - 1) * 110, H / 2 - 60, n === 0 ? NEON.green : NEON.red, 90);
    }
    ctx.font = '900 80px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = NEON.text;
    ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 + 90);
  }
  if (phase === 'race' && graceLeft > 0) {
    ctx.font = '800 40px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = NEON.yellow;
    ctx.fillText(`Finish in ${Math.ceil(graceLeft)}s`, W / 2, 140);
  }
}

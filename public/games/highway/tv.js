// Highway Rush, TV side: one shared highway, everyone drives right.
// Phones have Up / Down lane buttons and a Nitro pedal.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, backdrop, glow, withAlpha, roundRect, Particles, sfx, tone, noise,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { HighwaySim, RULES, laneY } from './sim.js';

const TITLE = 'Highway Rush';
const COLOR = NEON.orange;
const ROAD_TOP = RULES.top, ROAD_BOT = RULES.top + RULES.lanes * RULES.laneH;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    'Tap <b>▲ / ▼</b> on your phone to change lanes',
    'Crash into traffic and you get <b>knocked back</b>',
    'Hold <b>Nitro</b> to surge ahead. Grab ⚡ to refill, ◆ for a shield',
    'Fall off the <b>left edge</b> and you\'re out. Last car driving wins',
  ],
});

const { ctx } = createStage(document.getElementById('stage'));
const fx = new Particles(500);
const hub = new Hub();
const sim = new HighwaySim(onEvent);
const wins = new Map();          // slot -> rounds won this session
const bg = drawBackground();

let phase = 'lobby';             // lobby | countdown | race | end
let timer = 0;
let endIn = 0;
let quietJoins = true;
let shake = 0;

function onEvent(e) {
  if (e.type === 'crash') {
    noise({ dur: 0.25, vol: 0.2 }); tone(220, { dur: 0.3, vol: 0.08, to: 60, type: 'sawtooth' });
    fx.burst(e.x, e.y, '#ffffff', 18, 420, 0.5); fx.burst(e.x, e.y, NEON.orange, 14, 300, 0.6);
    hub.send(e.slot, { t: 'buzz', p: [90, 40, 90] });
    shake = Math.max(shake, 10);
  }
  if (e.type === 'shield') { tone(900, { dur: 0.2, vol: 0.08, to: 400 }); fx.ring(e.x, e.y, NEON.cyan, 90, 0.35); hub.send(e.slot, { t: 'buzz', p: 50 }); }
  if (e.type === 'pickup') {
    const col = e.kind === 'shield' ? NEON.cyan : NEON.yellow;
    tone(e.kind === 'shield' ? 700 : 520, { dur: 0.15, vol: 0.06, to: 1100 }); fx.ring(e.x, e.y, col, 60, 0.3);
    hub.send(e.slot, { t: 'buzz', p: 20 });
  }
  if (e.type === 'bump') { noise({ dur: 0.06, vol: 0.1 }); fx.burst(e.x, e.y, '#ffffff', 6, 200, 0.25); for (const s of e.slots) hub.send(s, { t: 'buzz', p: 30 }); }
  if (e.type === 'out') {
    const c = sim.cars.get(e.slot);
    sfx.bad(); noise({ dur: 0.4, vol: 0.22 });
    fx.burst(e.x, e.y, c?.color || '#fff', 50, 520, 0.9); fx.ring(e.x, e.y, c?.color || '#fff', 160, 0.5);
    shake = Math.max(shake, 14);
    if (c) { toast(`${c.name} is out`, c.color); hub.send(e.slot, { t: 'notice', text: 'Wrecked! Watch the rest', color: c.color, ms: 3000 }); }
  }
}

// ---- Flow -------------------------------------------------------------------------------------

const lobbyHint = () => 'Press <b>Start</b> on any phone (or OK on the remote)';

function setPhase(next) {
  phase = next;
  sim.racing = next === 'race';
  renderLobby(next === 'lobby', hub.players, { hint: lobbyHint(), note: (p) => (wins.get(p.slot) ? ` <small>${wins.get(p.slot)} 🏆</small>` : '') });
  if (next !== 'end') hideResults();
  hub.broadcast({ t: 'phase', phase: next });
}

function start() {
  if (phase === 'countdown' || phase === 'race' || sim.cars.size === 0) return;
  sim.reset();
  fx.list.length = 0;
  endIn = 0;
  timer = 3.999;
  setPhase('countdown');
}

function finish() {
  const order = sim.standings().filter((c) => c.place || !c.out);
  const solo = sim.starters < 2;
  const top = order[0];
  const winner = !solo && top && !top.out ? top : null;
  if (winner) wins.set(winner.slot, (wins.get(winner.slot) || 0) + 1);
  const title = solo ? `${Math.round(top?.dist || 0)} m` : winner ? `${winner.name} wins!` : 'Total wreck!';
  showResults({
    title, color: winner ? winner.color : solo && top ? top.color : NEON.text,
    columns: ['Distance', 'Crashes', 'Wins'],
    rows: order.map((c, i) => ({ name: c.name, color: c.color, cells: [`${Math.round(c.dist)} m`, String(c.crashes), String(wins.get(c.slot) || 0)], first: i === 0 && (!!winner || solo) })),
  });
  setPhase('end');
  hub.broadcast({ t: 'over', text: title });
  if (winner) sfx.win();
}

// ---- Players ------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  sim.addCar(p.slot, p.name, p.color);       // out until the next start
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  hub.send(p.slot, { t: 'phase', phase });
  if (phase === 'lobby') { sim.reset(); setPhase('lobby'); }
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase }); });
hub.on('lost', (p) => { sim.setNitro(p.slot, false); toast(`${p.name} lost connection...`, p.color); });
hub.on('leave', (p) => {
  sim.removeCar(p.slot);
  wins.delete(p.slot);
  toast(`${p.name} left`, p.color);
  if (sim.cars.size === 0 && phase !== 'lobby') { setPhase('lobby'); return; }
  if (phase === 'lobby') { sim.reset(); setPhase('lobby'); }
});
hub.on('lane', (slot, m) => { if (phase === 'race') sim.steer(slot, m.d); });
hub.on('nitro', (slot, m) => sim.setNitro(slot, phase === 'race' && m.on));
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
hub.connect();
setPhase('lobby');

// Phone dashboard.
setInterval(() => {
  const order = sim.standings();
  const alive = sim.alive.length;
  order.forEach((c, i) => hub.send(c.slot, {
    t: 'status', place: i + 1, of: order.length, alive, out: c.out, nitro: +c.nitro.toFixed(2),
    shield: c.shield, dist: Math.round(c.dist), danger: !c.out && c.x < 260,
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
    const alive = sim.alive.length;
    const over = sim.starters < 2 ? alive === 0 : alive <= 1;
    if (over && endIn === 0) endIn = 1.6;
    if (endIn > 0) { endIn -= dt; if (endIn <= 0) { endIn = 0; finish(); } }
  }
  for (const c of sim.alive) {
    const boosting = c.nitroOn && c.nitro > 0 && c.stun === 0;
    if (boosting) fx.burst(c.x - RULES.carW / 2 - 6, c.y, Math.random() < 0.5 ? NEON.cyan : '#ffffff', 3, 160, 0.3);
    else if (phase === 'race' && Math.random() < 0.3) fx.burst(c.x - RULES.carW / 2 - 4, c.y + (Math.random() - 0.5) * 20, withAlpha(c.color, 1), 1, 60, 0.25);
  }
  fx.update(dt);
  draw(now);
});

// ---- Drawing ---------------------------------------------------------------------------------

function drawBackground() {
  const c = backdrop({ tint: COLOR, grid: 0 });
  const g = c.getContext('2d');
  // Road surface and neon kerbs.
  g.fillStyle = '#10142a';
  g.fillRect(0, ROAD_TOP, W, ROAD_BOT - ROAD_TOP);
  for (const [y, col] of [[ROAD_TOP, NEON.pink], [ROAD_BOT, NEON.cyan]]) {
    g.fillStyle = withAlpha(col, 0.18); g.fillRect(0, y - 8, W, 16);
    g.fillStyle = col; g.fillRect(0, y - 2, W, 4);
  }
  return c;
}

function draw(now) {
  ctx.save();
  if (shake > 0.3) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.9; }
  ctx.drawImage(bg, 0, 0);
  drawRoadside();
  // Lane dashes, scrolling with the speed.
  const off = sim.scroll % 160;
  ctx.fillStyle = withAlpha(NEON.text, 0.18);
  for (let l = 1; l < RULES.lanes; l++) {
    const y = ROAD_TOP + l * RULES.laneH - 2;
    for (let x = -off; x < W; x += 160) ctx.fillRect(x, y, 80, 4);
  }
  // Danger zone on the left.
  if (phase === 'race') {
    const pulse = 0.12 + 0.06 * Math.sin(now * 6);
    const grad = ctx.createLinearGradient(0, 0, 220, 0);
    grad.addColorStop(0, withAlpha(NEON.red, pulse * 2)); grad.addColorStop(1, withAlpha(NEON.red, 0));
    ctx.fillStyle = grad; ctx.fillRect(0, ROAD_TOP, 220, ROAD_BOT - ROAD_TOP);
  }
  for (const p of sim.pickups) drawPickup(p, now);
  for (const t of sim.traffic) drawTraffic(t);
  fx.draw(ctx);
  for (const c of sim.cars.values()) if (!c.out) drawCar(c, now);
  ctx.restore();
  drawHud();
}

function drawRoadside() {
  // Light posts above and below the road, sliding by faster than the dashes for depth.
  const off = (sim.scroll * 1.2) % 240;
  for (let x = -off; x < W + 20; x += 240) {
    ctx.fillStyle = withAlpha(NEON.pink, 0.5); ctx.fillRect(x, ROAD_TOP - 34, 6, 22);
    ctx.fillStyle = withAlpha(NEON.cyan, 0.5); ctx.fillRect(x + 120, ROAD_BOT + 12, 6, 22);
  }
}

const TRAFFIC = ['#5a6390', '#6f5a90', '#4f7a86', '#8a7a5a'];

function drawTraffic(t) {
  const y = t.y - t.h / 2;
  ctx.fillStyle = TRAFFIC[t.hue];
  if (t.kind === 'truck') {
    roundRect(ctx, t.x, y, t.len - 52, t.h, 6); ctx.fill();               // trailer
    roundRect(ctx, t.x + t.len - 48, y + 4, 48, t.h - 8, 8); ctx.fill();  // cab
    ctx.fillStyle = '#05070f'; ctx.fillRect(t.x + t.len - 22, y + 10, 12, t.h - 20);
  } else {
    roundRect(ctx, t.x, y, t.len, t.h, 10); ctx.fill();
    ctx.fillStyle = '#05070f'; roundRect(ctx, t.x + 30, y + 7, 40, t.h - 14, 6); ctx.fill();
  }
  // Tail lights face us (traffic is ahead of the players).
  ctx.fillStyle = NEON.red;
  ctx.fillRect(t.x - 2, y + 5, 5, 10); ctx.fillRect(t.x - 2, y + t.h - 15, 5, 10);
  glow(ctx, t.x, t.y, NEON.red, 40);
}

function drawPickup(p, now) {
  const col = p.kind === 'shield' ? NEON.cyan : NEON.yellow;
  const bob = Math.sin(now * 5 + p.x * 0.01) * 4;
  glow(ctx, p.x, p.y + bob, col, 60);
  ctx.save(); ctx.translate(p.x, p.y + bob);
  ctx.fillStyle = col;
  ctx.beginPath();
  if (p.kind === 'shield') { ctx.moveTo(0, -20); ctx.lineTo(18, 0); ctx.lineTo(0, 20); ctx.lineTo(-18, 0); }
  else { ctx.moveTo(4, -22); ctx.lineTo(-12, 4); ctx.lineTo(0, 4); ctx.lineTo(-4, 22); ctx.lineTo(12, -4); ctx.lineTo(0, -4); }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCar(c, now) {
  const { carW: w, carH: h } = RULES;
  if (c.ghost > 0 && Math.floor(now * 12) % 2) ctx.globalAlpha = 0.35;
  glow(ctx, c.x, c.y, c.color, c.nitroOn && c.nitro > 0 ? 90 : 60);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.tilt * 0.35 + (c.stun > 0 ? Math.sin(now * 40) * 0.25 : 0));
  roundRect(ctx, -w / 2, -h / 2, w, h, 12); ctx.fillStyle = c.color; ctx.fill();
  ctx.fillStyle = '#05070f';
  roundRect(ctx, -12, -h / 2 + 7, 30, h - 14, 6); ctx.fill();                 // cockpit
  ctx.fillRect(-w / 2 + 6, -h / 2 + 8, 10, h - 16);                            // spoiler
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(w / 2 - 6, -h / 2 + 6, 5, 9); ctx.fillRect(w / 2 - 6, h / 2 - 15, 5, 9);   // headlights
  ctx.restore();
  if (c.shield) { ctx.strokeStyle = withAlpha(NEON.cyan, 0.8); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(c.x, c.y, w * 0.68, h * 0.95, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.font = '800 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = c.color;
  ctx.fillText(c.name.slice(0, 10), c.x, c.y - h / 2 - 10);
}

function drawHud() {
  if (phase === 'lobby') return;
  const order = sim.standings().filter((c) => c.place || !c.out);
  const w = Math.min(230, (W - 360) / Math.max(1, order.length));
  order.forEach((c, i) => {
    const x = 30 + i * w;
    ctx.globalAlpha = c.out ? 0.45 : 1;
    roundRect(ctx, x, 16, w - 12, 64, 12);
    ctx.fillStyle = withAlpha(c.color, 0.14); ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = NEON.text;
    ctx.fillText(String(i + 1), x + 14, 60);
    ctx.font = '700 22px system-ui, sans-serif'; ctx.fillStyle = c.color;
    ctx.fillText(c.name.slice(0, 9), x + 46, 44);
    ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = NEON.muted;
    ctx.fillText(c.out ? 'Wrecked' : `${Math.round(c.dist)} m`, x + 46, 68);
    ctx.globalAlpha = 1;
  });
  // Speedometer.
  ctx.textAlign = 'right';
  ctx.font = '900 54px system-ui, sans-serif'; ctx.fillStyle = NEON.text;
  ctx.fillText(String(Math.round(sim.speed / 5)), W - 110, 68);
  ctx.font = '700 22px system-ui, sans-serif'; ctx.fillStyle = NEON.muted;
  ctx.fillText('km/h', W - 40, 68);
  if (phase === 'countdown') {
    const n = Math.ceil(timer) - 1;
    for (let i = 0; i < 3; i++) {
      const on = i < 3 - n;
      const x = W / 2 + (i - 1) * 110, y = H / 2 - 60;
      ctx.beginPath(); ctx.arc(x, y, 40, 0, Math.PI * 2);
      ctx.fillStyle = on ? (n === 0 ? NEON.green : NEON.red) : '#1b2140'; ctx.fill();
      if (on) glow(ctx, x, y, n === 0 ? NEON.green : NEON.red, 90);
    }
    ctx.font = '900 80px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = NEON.text;
    ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 + 90);
  }
}

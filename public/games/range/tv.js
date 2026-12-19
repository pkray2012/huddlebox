// Holo Range, TV side: everyone points their phone at the TV like a gun and
// shoots targets over a neon skyline. Hit for points, build a combo, avoid the
// decoys. Phones send where they point ('aim'), and 'fire' carries the exact
// aim at the moment the trigger was pulled.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, glow, withAlpha, roundRect, Particles, sfx, tone, noise,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { TYPES, ROUND_SECONDS, CLIP, RELOAD_TIME, spawn, step, schedule } from './targets.js';

const TITLE = 'Holo Range';
const COLOR = NEON.green;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    'Hold your phone like a remote and <b>point it at the TV</b> to aim',
    'Touch the screen to <b>fire</b>. Shoot <b>off the TV</b> to reload',
    'Chain hits for a <b>combo</b> up to x4',
    'Don\'t hit the red <b>decoys</b>!',
  ],
});

const { ctx } = createStage(document.getElementById('stage'));
const sky = drawSkyline();
const fx = new Particles(600);
const hub = new Hub();

/** slot -> shooter { slot, name, color, x, y, tx, ty (aim target), ammo, reload, score, hits, shots, combo, flash, kick, calib } */
const shooters = new Map();
let targets = [];
let popups = [];
let phase = 'lobby';  // lobby | countdown | play | end
let timer = 0, timeLeft = ROUND_SECONDS, spawnClock = 0;
let quietJoins = true;

function drawSkyline() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a0620'); sky.addColorStop(0.65, '#1c0d3a'); sky.addColorStop(1, '#05070f');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // A big neon sun behind the city.
  const sun = g.createLinearGradient(0, 380, 0, 760);
  sun.addColorStop(0, '#ffd23f'); sun.addColorStop(1, '#ff4fd8');
  g.fillStyle = sun;
  g.beginPath(); g.arc(W / 2, 760, 300, Math.PI, 0); g.fill();
  g.fillStyle = '#1c0d3a';
  for (let y = 600; y < 760; y += 26) g.fillRect(W / 2 - 320, y, 640, (y - 590) / 14);
  // Two layers of buildings with lit windows.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [base, tone2, lit] of [[880, '#120b2a', 0.08], [930, '#0a0718', 0.16]]) {
    for (let x = -20; x < W;) {
      const w = 60 + rand() * 110, h = 120 + rand() * (base === 880 ? 360 : 260);
      g.fillStyle = tone2; g.fillRect(x, base - h, w, h + 200);
      g.fillStyle = withAlpha(rand() < 0.5 ? NEON.cyan : NEON.pink, lit);
      for (let wy = base - h + 14; wy < base - 10; wy += 22) for (let wx = x + 10; wx < x + w - 10; wx += 18) if (rand() < 0.5) g.fillRect(wx, wy, 8, 10);
      g.strokeStyle = withAlpha(rand() < 0.5 ? NEON.cyan : NEON.pink, 0.4); g.lineWidth = 2;
      g.strokeRect(x + 1, base - h, w - 2, h);
      x += w + rand() * 20;
    }
  }
  // Grid floor.
  g.fillStyle = '#05070f'; g.fillRect(0, 930, W, 150);
  g.strokeStyle = withAlpha(NEON.pink, 0.35); g.lineWidth = 2;
  for (let i = -20; i <= 20; i++) { g.beginPath(); g.moveTo(W / 2 + i * 40, 930); g.lineTo(W / 2 + i * 260, H); g.stroke(); }
  for (let y = 940, d = 6; y < H; y += d, d *= 1.5) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  return c;
}

// ---- Flow ------------------------------------------------------------------------------

function setPhase(next) {
  phase = next;
  renderLobby(next === 'lobby', hub.players, { hint: 'Aim at the practice targets, then press <b>Start</b> on any phone (or OK on the remote)' });
  if (next !== 'end') hideResults();
  hub.broadcast({ t: 'phase', phase: next });
}

function start() {
  if (phase === 'countdown' || phase === 'play' || shooters.size === 0) return;
  for (const s of shooters.values()) Object.assign(s, { ammo: CLIP, reload: 0, score: 0, hits: 0, shots: 0, combo: 0 });
  targets = []; popups = [];
  timeLeft = ROUND_SECONDS;
  timer = 3.999;
  setPhase('countdown');
}

function finish() {
  const ranked = [...shooters.values()].sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const tie = ranked[1] && ranked[1].score === top.score;
  showResults({
    title: !top ? 'Time!' : tie ? "It's a draw!" : `${top.name} wins!`,
    color: top && !tie ? top.color : NEON.text,
    columns: ['Score', 'Hits', 'Accuracy'],
    rows: ranked.map((s, i) => ({ name: s.name, color: s.color, cells: [s.score, s.hits, s.shots ? `${Math.round((s.hits / s.shots) * 100)}%` : '–'], first: i === 0 && !tie })),
  });
  sfx.win();
  targets = [];
  setPhase('end');
  hub.broadcast({ t: 'over', text: !top ? 'Time!' : tie ? "It's a draw!" : `${top.name} wins!` });
}

// ---- Shooting ---------------------------------------------------------------------------

function fire(slot, m) {
  const s = shooters.get(slot);
  if (!s || phase === 'countdown' || phase === 'end') return;
  if (s.reload > 0) return;
  if (s.ammo <= 0) { s.reload = RELOAD_TIME; return; }
  // The shot goes where the phone pointed when the trigger was pulled.
  if (Number.isFinite(m?.x) && Number.isFinite(m?.y)) { s.x = s.tx = clampAim(m.x, W); s.y = s.ty = clampAim(m.y, H); }
  if (s.x < 0 || s.x > W || s.y < 0 || s.y > H) { startReload(s); return; }
  s.ammo--;
  s.flash = 0.12;
  s.kick = 1;
  if (phase === 'play') s.shots++;
  noise({ dur: 0.09, vol: 0.12 });
  tone(700, { dur: 0.07, vol: 0.05, to: 120, type: 'square' });
  // Hit the closest target under the crosshair (moving ones get a little extra slack).
  let best = null, bd = Infinity;
  for (const t of targets) {
    if (t.hit) continue;
    const d = Math.hypot(t.x - s.x, t.y - s.y);
    if (d < t.r + 16 && d < bd) { best = t; bd = d; }
  }
  if (best) hit(s, best);
  else { s.combo = 0; fx.burst(s.x, s.y, '#ffffff', 6, 160, 0.2); }
  if (s.ammo === 0) startReload(s);
}

function startReload(s) {
  if (s.ammo < CLIP && s.reload <= 0) { s.reload = RELOAD_TIME; tone(500, { dur: 0.05, vol: 0.05, to: 300 }); }
}
const clampAim = (v, max) => Math.max(-max / 2, Math.min(max * 1.5, v));

function hit(s, t) {
  t.hit = true;
  const type = TYPES[t.type];
  const practice = phase !== 'play';
  let pts = type.points;
  if (pts > 0) {
    s.combo = Math.min(s.combo + 1, 12);
    pts *= mult(s);
    s.hits += practice ? 0 : 1;
    sfx.good();
  } else {
    s.combo = 0;
    sfx.bad();
    hub.send(s.slot, { t: 'buzz', p: [200, 60, 200] });
  }
  if (!practice) s.score = Math.max(0, s.score + pts);
  fx.burst(t.x, t.y, type.color, 30, 420, 0.6);
  fx.ring(t.x, t.y, type.color, t.r * 2.4, 0.35);
  if (t.type === 'jet' || t.type === 'orb') noise({ dur: 0.15, vol: 0.15 });
  popups.push({ x: t.x, y: t.y - 30, text: practice ? 'Nice!' : `${pts > 0 ? '+' : ''}${pts}`, color: pts > 0 ? s.color : NEON.red, life: 0.9 });
  hub.send(s.slot, { t: 'hit', pts: practice ? (pts > 0 ? 0 : pts) : pts });
}
const mult = (s) => 1 + Math.min(3, Math.floor(s.combo / 3)); // x2 after 3 hits, up to x4

// ---- Players ------------------------------------------------------------------------------

function addShooter(p) {
  shooters.set(p.slot, { slot: p.slot, name: p.name, color: p.color, x: W / 2 + (shooters.size - 3) * 60, y: H / 2, tx: W / 2 + (shooters.size - 3) * 60, ty: H / 2, kick: 0, calib: false, ammo: CLIP, reload: 0, score: 0, hits: 0, shots: 0, combo: 0, flash: 0 });
}
hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  addShooter(p);
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  hub.send(p.slot, { t: 'phase', phase });
  renderLobby(phase === 'lobby', hub.players, { hint: 'Aim at the practice targets, then press <b>Start</b> on any phone' });
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase }); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  shooters.delete(p.slot);
  toast(`${p.name} left`, p.color);
  if (shooters.size === 0 && phase !== 'lobby') setPhase('lobby');
  renderLobby(phase === 'lobby', hub.players, { hint: 'Press <b>Start</b> on any phone' });
});
// Gun aim: where the phone points, in TV pixels (can be off the screen). Smoothed in the loop.
hub.on('aim', (slot, m) => {
  const s = shooters.get(slot);
  if (!s || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
  s.tx = clampAim(m.x, W); s.ty = clampAim(m.y, H);
});
// Touch aim (phones without a motion sensor): drag deltas.
hub.on('input', (slot, m) => {
  const s = shooters.get(slot);
  if (!s) return;
  s.tx = s.x = Math.max(0, Math.min(W, s.x + (Number(m.dx) || 0)));
  s.ty = s.y = Math.max(0, Math.min(H, s.y + (Number(m.dy) || 0)));
});
hub.on('fire', (slot, m) => fire(slot, m));
hub.on('reload', (slot) => { const s = shooters.get(slot); if (s) startReload(s); });
hub.on('calib', (slot, m) => { const s = shooters.get(slot); if (s) { s.calib = !!m.on; if (s.calib) { s.x = s.tx = W / 2; s.y = s.ty = H / 2; } } });
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
hub.connect();
setPhase('lobby');

setInterval(() => {
  for (const s of shooters.values()) hub.send(s.slot, { t: 'status', ammo: s.ammo, clip: CLIP, reloading: s.reload > 0, score: s.score, mult: mult(s) });
}, 120);

// ---- Loop ----------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'countdown') {
    const before = Math.ceil(timer);
    timer -= dt;
    if (Math.ceil(timer) !== before && timer > 0) sfx.tick();
    if (timer <= 0) { sfx.go(); setPhase('play'); }
  } else if (phase === 'play') {
    timeLeft -= dt;
    const k = 1 - timeLeft / ROUND_SECONDS;
    spawnClock -= dt;
    if (spawnClock <= 0) { spawnClock = 1; for (const type of schedule(k)) targets.push(spawn(type, k)); }
    if (timeLeft <= 0) { timeLeft = 0; finish(); }
  } else if (phase === 'lobby') {
    // Practice: keep three holo discs up.
    if (targets.filter((t) => t.type === 'disc').length < 3) { const t = spawn('disc', 0); t.life = 9999; targets.push(t); }
  }
  targets = targets.filter((t) => step(t, dt));
  const follow = 1 - Math.exp(-dt * 28); // crosshair catches up with the phone in ~40 ms
  for (const s of shooters.values()) {
    s.x += (s.tx - s.x) * follow; s.y += (s.ty - s.y) * follow;
    s.kick = Math.max(0, s.kick - dt * 7);
    s.flash = Math.max(0, s.flash - dt);
    if (s.reload > 0) { s.reload -= dt; if (s.reload <= 0) { s.reload = 0; s.ammo = CLIP; tone(300, { dur: 0.08, vol: 0.05, to: 600 }); } }
  }
  for (const p of popups) { p.life -= dt; p.y -= 50 * dt; }
  popups = popups.filter((p) => p.life > 0);
  fx.update(dt);
  draw(now);
});

// ---- Rendering --------------------------------------------------------------------------------

function draw(now) {
  ctx.drawImage(sky, 0, 0);
  for (const t of targets) drawTarget(t, now);
  fx.draw(ctx);
  ctx.textAlign = 'center';
  ctx.font = '900 40px system-ui, sans-serif';
  for (const p of popups) { ctx.globalAlpha = Math.min(1, p.life * 2); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); }
  ctx.globalAlpha = 1;
  if ([...shooters.values()].some((s) => s.calib)) drawCalibration(now);
  for (const s of shooters.values()) drawCrosshair(s);
  drawHud();
}

function drawTarget(t, now) {
  const type = TYPES[t.type];
  const fade = Math.min(1, t.age * 5, (t.life - t.age) * 2);
  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);
  ctx.translate(t.x, t.y);
  glow(ctx, 0, 0, type.color, t.r * 2.2);
  ctx.strokeStyle = type.color; ctx.fillStyle = withAlpha(type.color, 0.2); ctx.lineWidth = 4;
  switch (t.type) {
    case 'disc': // Hologram bullseye that flickers.
      for (const r of [1, 0.65, 0.3]) { ctx.beginPath(); ctx.arc(0, 0, t.r * r, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillRect(-t.r, -2, t.r * 2, 4);
      if (Math.sin(now * 30 + t.seed) > 0.9) ctx.globalAlpha *= 0.4;
      break;
    case 'drone': { // Body with four spinning rotors.
      roundRect(ctx, -22, -10, 44, 20, 8); ctx.fill(); ctx.stroke();
      for (const [x, y] of [[-30, -16], [30, -16], [-30, 16], [30, 16]]) {
        ctx.beginPath(); ctx.ellipse(x, y, 14, 3, now * 25, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = NEON.red; ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'jet': { // Dart shape pointing where it flies.
      ctx.rotate(Math.atan2(t.vy, t.vx));
      ctx.beginPath(); ctx.moveTo(36, 0); ctx.lineTo(-26, -20); ctx.lineTo(-14, 0); ctx.lineTo(-26, 20); ctx.closePath();
      ctx.fill(); ctx.stroke();
      fx.burst(t.x - Math.cos(Math.atan2(t.vy, t.vx)) * 30, t.y - Math.sin(Math.atan2(t.vy, t.vx)) * 30, NEON.orange, 1, 80, 0.3);
      break;
    }
    case 'orb': { // Pulsing gold-pink orb.
      const r = t.r * (1 + Math.sin(now * 12) * 0.12);
      ctx.fillStyle = type.color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.3, r * 0.25, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'decoy': // Red warning sign: don't shoot.
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; ctx.lineTo(Math.cos(a) * t.r, Math.sin(a) * t.r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(14, 14); ctx.moveTo(14, -14); ctx.lineTo(-14, 14); ctx.stroke();
      break;
  }
  ctx.restore();
}

// Big bullseye in the middle while someone is calibrating ("aim here and pull the trigger").
function drawCalibration(now) {
  const pulse = 1 + Math.sin(now * 5) * 0.08;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  glow(ctx, 0, 0, NEON.text, 160);
  ctx.strokeStyle = NEON.text; ctx.lineWidth = 5;
  for (const r of [90, 55, 20]) { ctx.beginPath(); ctx.arc(0, 0, r * pulse, 0, Math.PI * 2); ctx.stroke(); }
  ctx.font = '800 34px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = NEON.text;
  const names = [...shooters.values()].filter((s) => s.calib).map((s) => s.name).join(', ');
  ctx.fillText('Aim here and pull the trigger', 0, 150);
  ctx.font = '600 24px system-ui, sans-serif'; ctx.fillStyle = withAlpha(NEON.text, 0.7);
  ctx.fillText(names, 0, 190);
  ctx.restore();
}

function drawCrosshair(s) {
  if (s.calib) return;
  const off = s.x < 0 || s.x > W || s.y < 0 || s.y > H;
  if (off) return drawOffscreen(s);
  const r = 26 + s.flash * 80;
  ctx.save();
  ctx.translate(s.x, s.y - s.kick * 26); // recoil: the sight jumps up, then settles
  if (s.flash > 0) { glow(ctx, 0, 0, '#ffffff', 60 + s.flash * 400); }
  ctx.strokeStyle = withAlpha(s.color, 0.35); ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = s.color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(dx * (r - 10), dy * (r - 10)); ctx.lineTo(dx * (r + 12), dy * (r + 12)); }
  ctx.stroke();
  ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
  // Reload ring.
  if (s.reload > 0) {
    ctx.strokeStyle = NEON.text; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + (1 - s.reload / RELOAD_TIME) * Math.PI * 2); ctx.stroke();
  }
  ctx.font = '700 20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = s.color;
  ctx.fillText(s.name, 0, r + 40);
  ctx.restore();
}

// Pointing off the TV: an arrow on the edge, and a hint that shooting now reloads.
function drawOffscreen(s) {
  const x = Math.max(40, Math.min(W - 40, s.x)), y = Math.max(40, Math.min(H - 40, s.y));
  const a = Math.atan2(s.y - y, s.x - x);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = s.color;
  ctx.save(); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-10, -18); ctx.lineTo(-10, 18); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '700 18px system-ui, sans-serif'; ctx.textAlign = 'center';
  const ty = y > H / 2 ? -34 : 44;
  ctx.fillText(s.ammo < CLIP ? `${s.name} · shoot to reload` : s.name, Math.max(120, Math.min(W - 120, 0 + x)) - x, ty);
  ctx.restore();
}

function drawHud() {
  if (phase === 'lobby') return;
  const list = [...shooters.values()].sort((a, b) => b.score - a.score);
  ctx.textAlign = 'center';
  ctx.font = '800 48px system-ui, sans-serif';
  ctx.fillStyle = timeLeft < 10 ? NEON.red : NEON.text;
  ctx.fillText(`${Math.ceil(timeLeft)}`, W / 2, 66);
  const w = Math.min(220, (W - 300) / Math.max(1, list.length));
  list.forEach((s, i) => {
    const x = (i < list.length / 2 ? 40 + i * w : W - 40 - (list.length - i) * w);
    roundRect(ctx, x, 18, w - 12, 68, 12);
    ctx.fillStyle = withAlpha(s.color, 0.14); ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = '700 22px system-ui, sans-serif'; ctx.fillStyle = s.color; ctx.fillText(s.name.slice(0, 9), x + 14, 46);
    ctx.font = '900 26px system-ui, sans-serif'; ctx.fillStyle = NEON.text; ctx.fillText(String(s.score), x + 14, 76);
    if (mult(s) > 1) { ctx.font = '800 20px system-ui, sans-serif'; ctx.fillStyle = NEON.yellow; ctx.textAlign = 'right'; ctx.fillText(`x${mult(s)}`, x + w - 26, 76); }
  });
  if (phase === 'countdown') {
    const n = Math.ceil(timer) - 1;
    ctx.textAlign = 'center'; ctx.font = '900 200px system-ui, sans-serif'; ctx.fillStyle = COLOR;
    ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, 620);
  }
}

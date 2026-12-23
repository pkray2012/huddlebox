// Holo Range, TV side: everyone points their phone at the TV like a gun and
// shoots targets over a night city. Hit for points, build a combo, avoid the
// decoys. Phones send where they point ('aim'), and 'fire' carries the exact
// aim at the moment the trigger was pulled.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, loop, sfx, tone, noise, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, escapeHtml,
} from '../kit/tv.js';
import { Chips, Big, countWord, hudEl, put, pop } from '../kit/hud.js';
import { World } from './world.js';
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

const world = new World();
const hub = new Hub();

/** slot -> shooter { slot, name, color, x, y, tx, ty (aim target), ammo, reload, score, hits, shots, combo, flash, kick, calib } */
const shooters = new Map();
let targets = [];
let phase = 'lobby';  // lobby | countdown | play | end
let timer = 0, timeLeft = ROUND_SECONDS, spawnClock = 0;
let quietJoins = true;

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
  targets = [];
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
  world.shoot(s.x, s.y, s.color, s.slot - 3.5);
  if (best) hit(s, best);
  else { s.combo = 0; world.miss(s.x, s.y); }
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
  world.shatter(t);
  if (t.type === 'jet' || t.type === 'orb') noise({ dur: 0.15, vol: 0.15 });
  pop(t.x, t.y - 30, practice ? 'Nice!' : `${pts > 0 ? '+' : ''}${pts}`, pts > 0 ? s.color : NEON.red);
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
await world.stage.ready; // the city picture, so it's there when the loading screen goes away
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
  world.draw(targets, dt, now);
  for (const s of shooters.values()) drawSight(s);
  for (const [slot, el] of sights) if (!shooters.has(slot)) { el.remove(); sights.delete(slot); }
  drawHud();
});

// ---- Crosshairs and HUD ----------------------------------------------------------------------

/** slot -> element. Moved with transforms only, so aiming stays instant. */
const sights = new Map();
const vw = (v) => `${(v / 19.2).toFixed(3)}vw`;

function drawSight(s) {
  let el = sights.get(s.slot);
  if (!el) {
    el = hudEl('sight');
    el.style.setProperty('--c', s.color);
    el.innerHTML = `<svg viewBox="-60 -60 120 120"><circle class="reload" r="46" pathLength="100"/><g class="ret"><circle r="30"/><path d="M0-42V-20M0 42V20M-42 0H-20M42 0H20"/></g><circle class="dot" r="4"/><path class="arrow" d="M46 0L14-24V24Z"/></svg><b>${escapeHtml(s.name)}</b><i>Shoot to reload</i>`;
    sights.set(s.slot, el);
  }
  const off = s.x < 0 || s.x > W || s.y < 0 || s.y > H;
  const x = off ? Math.max(70, Math.min(W - 70, s.x)) : s.x, y = off ? Math.max(70, Math.min(H - 90, s.y)) : s.y - s.kick * 26;
  el.style.transform = `translate(${vw(x)}, ${vw(y)})`;
  el.classList.toggle('hidden', s.calib);
  el.classList.toggle('off', off);
  el.classList.toggle('empty', off && s.ammo < CLIP);
  el.classList.toggle('flash', s.flash > 0);
  el.classList.toggle('loading', s.reload > 0);
  if (off) el.style.setProperty('--turn', `${Math.atan2(s.y - y, s.x - x)}rad`);
  if (s.reload > 0) el.style.setProperty('--load', String(Math.round((1 - s.reload / RELOAD_TIME) * 100)));
}

const chips = new Chips('bottom');
const big = new Big();
const clock = hudEl('clock-pill');
const calib = hudEl('calibrate');

function drawHud() {
  const playing = phase !== 'lobby';
  clock.classList.toggle('hidden', !playing);
  clock.classList.toggle('low', timeLeft < 10);
  put(clock, String(Math.ceil(timeLeft)));
  chips.set(!playing ? [] : [...shooters.values()].sort((a, b) => b.score - a.score).map((s, i) => ({
    rank: i + 1, name: s.name, color: s.color, sub: `${s.score} points`, hot: mult(s) > 1, extra: mult(s) > 1 ? `<em class="mult">x${mult(s)}</em>` : '',
  })));
  const aiming = [...shooters.values()].filter((s) => s.calib).map((s) => s.name).join(', ');
  calib.classList.toggle('hidden', !aiming);
  put(calib, `<span></span><b>Aim here and pull the trigger</b><small>${escapeHtml(aiming)}</small>`);
  if (phase === 'countdown') { const w = countWord(timer); big.set(w, w === 'GO!' ? NEON.green : COLOR); } else big.set('');
}

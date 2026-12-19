// Jetstorm, TV side: runs inside the hub and talks to phones through the SDK.
// Match flow: lobby (warm-up) -> countdown -> play -> results -> countdown ...

import { Hub } from '/sdk/tv.js';
import { JetpackGame, MATCH } from './game.js';
import { MAPS } from './map.js';
import { Renderer } from './render.js';
import { playEvent, unlockAudio } from './sound.js';

const GAME_TITLE = 'Jetstorm';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const MAX_STEP = 1 / 60; // physics never steps more than this at once
const IDLE_KICK = Number(params.get('idle')) || 60; // seconds without touching the controls before removal
const IDLE_WARN = IDLE_KICK - 15;                     // ...and before a warning
const LOST_KICK = 30;   // seconds a dropped phone has to reconnect (Wi-Fi glitches)

document.title = GAME_TITLE;
$('title').textContent = GAME_TITLE;
// ?low=1 renders at 720p for slower TVs. Otherwise quality adapts on its own (see frame()).
let renderer = new Renderer($('game'), { scale: params.has('low') ? 2 / 3 : 1 });
const hub = new Hub();
const killFeed = [];

const game = new JetpackGame((e) => {
  renderer.effect(e, game.players);
  playEvent(e);
  if (e.type === 'hit') hub.send(e.slot, { t: 'hit', big: e.big });
  if (e.type === 'gun-expired') hub.send(e.slot, { t: 'notice', text: `${e.weapon} ran out. Back to Blaster`, color: '#8a93b8' });
  if (e.type === 'pickup') hub.send(e.slot, { t: 'notice', text: `${e.label}!`, color: game.players.get(e.slot)?.color });
  if (e.type === 'kill') {
    const killer = game.players.get(e.killer), victim = game.players.get(e.victim);
    hub.send(e.victim, { t: 'dead', by: killer && killer !== victim ? killer.name : null });
    killFeed.push({ text: killer === victim ? `${victim?.name} blew themselves up` : `${killer?.name ?? '?'} got ${victim?.name ?? '?'}`, color: killer?.color ?? '#fff', t: 4 });
    if (killFeed.length > 4) killFeed.shift();
    if (phase === 'play' && killer && killer !== victim && killer.kills >= MATCH.killsToWin) endMatch();
  }
});

// ---- Phases ---------------------------------------------------------------------

let phase = 'lobby';
let nextMap = Math.max(0, MAPS.findIndex((m) => m.id === params.get('arena'))); // arenas rotate every match
game.setMap(MAPS[nextMap]); // ?arena=lava-core starts on a given arena
let countdown = 0;
let timeLeft = MATCH.seconds;

function setPhase(next, extra = {}) {
  phase = next;
  $('lobby').classList.toggle('hidden', next !== 'lobby');
  $('results').classList.toggle('hidden', next !== 'end');
  hub.broadcast({ t: 'phase', phase: next === 'countdown' ? 'play' : next, ...extra });
}

function startCountdown() {
  if (game.players.size === 0 || phase === 'countdown' || phase === 'play') return;
  unlockAudio();
  game.scoring = true;
  game.setMap(MAPS[nextMap]);
  nextMap = (nextMap + 1) % MAPS.length;
  game.resetMatch();
  hub.broadcast({ t: 'notice', text: `Arena: ${game.map.name}`, color: game.map.theme.edge });
  timeLeft = MATCH.seconds;
  countdown = 3.999;
  killFeed.length = 0;
  departed.clear();
  startedWith = game.players.size;
  setPhase('countdown');
}

/** Scores of players who left mid-match, so they still appear on the results. */
const departed = new Map();
let startedWith = 0;

function endMatch(reason = '') {
  if (phase === 'end') return;
  const here = (p) => (game.players.has(p.slot) ? 1 : 0);
  const everyone = [...game.players.values(), ...[...departed.values()].filter((d) => !game.players.has(d.slot))];
  // Most kills wins; on equal kills, players still here beat those who left, then fewer deaths.
  const ranked = everyone.sort((a, b) => b.kills - a.kills || here(b) - here(a) || a.deaths - b.deaths);
  const top = ranked[0];
  const tie = ranked[1] && ranked[1].kills === top.kills && here(ranked[1]) === here(top) && ranked[1].deaths === top.deaths;
  const text = !top ? 'Match over' : tie ? "It's a draw!" : `${top.name} wins!`;

  $('results-reason').textContent = reason;
  $('winner').textContent = text;
  $('winner').style.color = tie || !top ? '#e8ecff' : top.color;
  $('winner').style.textShadow = tie || !top ? 'none' : `0 0 30px ${top.color}`;
  $('trophy').style.color = tie || !top ? '#8a93b8' : top.color;
  $('board').innerHTML = '<tr><th></th><th></th><th>Kills</th><th>Deaths</th></tr>' + ranked.map((p, i) => {
    const gone = departed.has(p.slot) && !game.players.has(p.slot);
    return `<tr class="${i === 0 && !tie ? 'first' : ''}${gone ? ' gone' : ''}">
      <td class="rank">${i + 1}</td>
      <td style="color:${p.color}">${escapeHtml(p.name)}${gone ? ' <small>(left)</small>' : ''}</td>
      <td>${p.kills}</td><td>${p.deaths}</td></tr>`;
  }).join('');
  game.scoring = false;
  const upcoming = MAPS[nextMap];
  $('next-arena').innerHTML = `Next arena: <b style="color:${upcoming.theme.edge}">${upcoming.name}</b>`;
  announceArena();
  setPhase('end', { text });
  playEvent({ type: 'countdown', go: true });

  // Nobody left to press Rematch: go back to the lobby so new players can scan in.
  if (game.players.size === 0) setTimeout(() => { if (phase === 'end' && game.players.size === 0) backToLobby(); }, 12000);
}

/** Move on to the following arena before the next match starts. */
function skipArena(by) {
  if (phase !== 'lobby' && phase !== 'end') return;
  nextMap = (nextMap + 1) % MAPS.length;
  const m = MAPS[nextMap];
  if (phase === 'lobby') game.setMap(m); // in the lobby, warm up on it right away
  $('next-arena').innerHTML = `Next arena: <b style="color:${m.theme.edge}">${m.name}</b>`;
  renderSlots();
  announceArena();
  toast(by ? `${by} skipped to ${m.name}` : `Next arena: ${m.name}`, m.theme.edge);
}

function announceArena() {
  const m = MAPS[nextMap];
  hub.broadcast({ t: 'arena', name: m.name, color: m.theme.edge });
}

function backToLobby() {
  departed.clear();
  game.scoring = false;
  setPhase('lobby');
  renderSlots();
}

/** End early when there's nobody left to play against. */
function checkEnoughPlayers() {
  if (phase !== 'play' && phase !== 'countdown') return;
  const present = game.players.size; // a dropped phone still counts until its 20s grace runs out
  if (present === 0) endMatch('Everyone left the arena');
  else if (startedWith >= 2 && present === 1) endMatch('Everyone else left the arena');
}

// ---- Hub events -----------------------------------------------------------------

function onJoin(p, again) {
  const existing = game.players.get(p.slot);
  if (existing) { existing.name = p.name; existing.connected = true; existing.lostAt = null; existing.lastActive = game.time; }
  else { game.addPlayer(p.slot, p.name, p.color); departed.delete(p.slot); }
  toast(again ? `${p.name} is back` : `${p.name} joined`, p.color);
  const m = MAPS[nextMap];
  hub.send(p.slot, { t: 'arena', name: m.name, color: m.theme.edge });
  hub.send(p.slot, { t: 'phase', phase: phase === 'countdown' ? 'play' : phase, text: $('winner').textContent });
  renderSlots();
}
hub.on('join', (p) => onJoin(p, false));
hub.on('rejoin', (p) => onJoin(p, true));

// Phone dropped (screen locked, Wi-Fi blip): keep them and their score for a while.
hub.on('lost', (p) => {
  const gp = game.players.get(p.slot);
  if (gp) { gp.input = { mx: 0, my: 0, ax: 0, ay: 0, f: 0, n: 0, s: 0 }; gp.connected = false; gp.lostAt = game.time; }
  toast(`${p.name} lost connection...`, p.color);
  renderSlots();
});

// Pressed Exit, or removed for being idle / not coming back.
hub.on('leave', (p, reason) => {
  const gp = game.players.get(p.slot);
  if (gp && (phase === 'play' || phase === 'countdown' || phase === 'end')) {
    departed.set(p.slot, { slot: gp.slot, name: gp.name, color: gp.color, kills: gp.kills, deaths: gp.deaths });
  }
  game.removePlayer(p.slot);
  checkEnoughPlayers();
  // Results screen with nobody left: go back to the lobby so new players can scan in.
  if (phase === 'end' && game.players.size === 0) setTimeout(() => { if (phase === 'end' && game.players.size === 0) backToLobby(); }, 8000);
  const why = { quit: 'left the game', idle: 'was removed (inactive)', timeout: 'was removed (disconnected)' }[reason] || 'left';
  toast(`${p.name} ${why}`, p.color);
  renderSlots();
});
hub.on('lag', renderSlots);
hub.on('config', () => { $('join-url').textContent = hub.joinUrl; renderSlots(); });
hub.on('input', (slot, input) => {
  if (phase === 'countdown') return; // freeze until GO
  game.setInput(slot, input);
});
hub.on('start', () => startCountdown());
hub.on('skip', (slot) => skipArena(game.players.get(slot)?.name));
hub.connect();
unlockAudio(); // works straight away in the TV app; browsers wait for the first key press

// TV remote: OK / Enter starts or restarts. Any key also enables sound.
addEventListener('keydown', (e) => {
  unlockAudio();
  if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 23) startCountdown();
  if (e.key === 'ArrowRight') skipArena(); // remote: right = next arena
});
addEventListener('pointerdown', unlockAudio);

// ---- Lobby list ----------------------------------------------------------------------

function renderSlots() {
  const items = [];
  for (let slot = 0; slot < hub.maxPlayers; slot++) {
    const p = hub.players.get(slot);
    if (!p) { items.push('<li class="empty"><span class="dot" style="background:#262d48"></span><span class="name">Open slot</span></li>'); continue; }
    const lag = p.lag == null ? '' : `<span class="lag ${p.lag < 60 ? 'good' : p.lag < 120 ? 'ok' : 'bad'}">${p.lag} ms</span>`;
    items.push(`<li class="${p.connected ? '' : 'lost'}"><span class="dot" style="background:${p.color};box-shadow:0 0 12px ${p.color}"></span><span class="name" style="color:${p.color}">${escapeHtml(p.name)}</span>${lag}</li>`);
  }
  $('slots').innerHTML = items.join('');
  const upcoming = MAPS[nextMap];
  $('lobby-hint').innerHTML = (hub.players.size
    ? 'Warm up, then press <b>Start match</b> on any phone'
    : 'Waiting for players...') + `<br>Arena: <b style="color:${upcoming.theme.edge}">${upcoming.name}</b> · <b>Skip arena</b> on a phone to change it`;
}
renderSlots();

// ---- Phone status updates ---------------------------------------------------------------

setInterval(() => {
  for (const p of game.players.values()) hub.send(p.slot, { t: 'status', ...game.statusFor(p) });
}, 100);

// ---- Idle and disconnected players --------------------------------------------------------

setInterval(() => {
  if (phase === 'countdown') return;
  for (const p of [...game.players.values()]) {
    if (!p.connected) {
      if (p.lostAt != null && game.time - p.lostAt > LOST_KICK) hub.kick(p.slot, 'timeout');
      continue;
    }
    const idle = game.time - p.lastActive;
    if (phase === 'end') { p.lastActive = game.time; continue; } // nobody plays on the results screen
    if (idle > IDLE_KICK) hub.kick(p.slot, 'idle');
    else if (idle > IDLE_WARN && !p.warned) {
      p.warned = true;
      hub.send(p.slot, { t: 'notice', text: `Still there? Move to stay in (${IDLE_KICK - IDLE_WARN}s)`, color: '#ffd23f', long: true });
    } else if (idle < IDLE_WARN) p.warned = false;
  }
}, 1000);

// ---- Toasts (join / leave notices) --------------------------------------------------------

function toast(text, color = '#e8ecff') {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<i style="background:${color};box-shadow:0 0 10px ${color}"></i>${escapeHtml(text)}`;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.classList.add('out'), 3500);
  setTimeout(() => el.remove(), 4000);
}

// ---- Main loop ---------------------------------------------------------------------------

let last = performance.now();

// Smoothness first: if this TV can't keep up at 1080p, drop to 720p once.
// Frame times are sampled during play, when the screen is busiest.
const slowFrames = { n: 0, total: 0 };
function watchFrameRate(dt) {
  if (phase !== 'play' || renderer.scale < 1 || params.has('hq')) return;
  slowFrames.n++;
  slowFrames.total += dt;
  if (slowFrames.n < 180) return;
  const avg = slowFrames.total / slowFrames.n;
  slowFrames.n = 0; slowFrames.total = 0;
  if (avg > 1 / 45) renderer = new Renderer($('game'), { scale: 2 / 3 });
}

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  watchFrameRate(dt);

  if (phase === 'countdown') {
    const before = Math.ceil(countdown);
    countdown -= dt;
    if (Math.ceil(countdown) !== before && countdown > 0) playEvent({ type: 'countdown' });
    if (countdown <= 0) { playEvent({ type: 'countdown', go: true }); phase = 'play'; }
  } else if (phase === 'play') {
    timeLeft -= dt;
    if (timeLeft <= 0) { timeLeft = 0; endMatch(); }
  }

  // Step the game by exactly the time since the last frame (split into small steps),
  // so motion stays smooth on 50, 60, 120 or 144 Hz screens with no judder.
  if (phase !== 'countdown') {
    const steps = Math.ceil(dt / MAX_STEP);
    for (let i = 0; i < steps; i++) game.update(dt / steps);
  }
  for (const k of killFeed) k.t -= dt;
  while (killFeed.length && killFeed[0].t <= 0) killFeed.shift();

  renderer.draw(game, dt, drawHud);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- HUD drawn on the canvas ------------------------------------------------------------

function drawHud(ctx) {
  ctx.textBaseline = 'alphabetic';
  if (phase === 'play' || phase === 'countdown') {
    // Timer.
    const m = Math.floor(timeLeft / 60), s = Math.floor(timeLeft % 60);
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = timeLeft < 15 ? '#ff5d7a' : '#e8ecff';
    ctx.fillText(`${m}:${String(s).padStart(2, '0')}`, 960, 56);

    // Scores, split on both sides of the timer.
    const list = [...game.players.values()].sort((a, b) => a.slot - b.slot);
    const xs = scoreSlots(list.length);
    list.forEach((p, i) => {
      const x = xs[i];
      ctx.globalAlpha = p.connected ? 1 : 0.4;
      ctx.font = `600 ${list.length > 4 ? 18 : 22}px system-ui, sans-serif`;
      ctx.fillStyle = p.color;
      ctx.fillText(p.name, x, 40);
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.fillStyle = '#e8ecff';
      ctx.fillText(`${p.kills}`, x, 74);
      ctx.globalAlpha = 1;
    });
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillStyle = '#8a93b8';
    ctx.fillText(`first to ${MATCH.killsToWin}`, 960, 80);
  }

  // Kill feed.
  ctx.textAlign = 'right';
  ctx.font = '600 22px system-ui, sans-serif';
  killFeed.forEach((k, i) => {
    ctx.globalAlpha = Math.min(1, k.t);
    ctx.fillStyle = k.color;
    ctx.fillText(k.text, 1890, 130 + i * 32);
  });
  ctx.globalAlpha = 1;

  // Countdown.
  if (phase === 'countdown') {
    ctx.fillStyle = 'rgba(5,7,15,0.45)';
    ctx.fillRect(0, 0, 1920, 1080);
    const n = Math.ceil(countdown) - 1;
    ctx.textAlign = 'center';
    ctx.font = '900 220px system-ui, sans-serif';
    ctx.fillStyle = '#39f0ff';
    ctx.fillText(n > 0 ? String(n) : 'GO!', 960, 620);
    // Arena name and its twist.
    ctx.font = '800 56px system-ui, sans-serif';
    ctx.fillStyle = game.map.theme.edge;
    ctx.fillText(game.map.name.toUpperCase(), 960, 330);
    if (game.map.twist) {
      ctx.font = '500 30px system-ui, sans-serif';
      ctx.fillStyle = '#e8ecff';
      ctx.fillText(game.map.twist, 960, 380);
    }
  }

}

/** x positions for n score columns: half left of the timer, half right. */
function scoreSlots(n) {
  const left = Math.ceil(n / 2), right = n - left;
  const spread = (count, from, to) => Array.from({ length: count }, (_, i) => from + ((i + 0.5) * (to - from)) / count);
  return [...spread(left, 120, 820), ...spread(right, 1100, 1800)];
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Jetstorm, TV side: runs inside the hub and talks to phones through the SDK.
// Match flow: lobby (warm-up) -> countdown -> play -> results -> countdown ...

import { Hub } from '/sdk/tv.js';
import { JetpackGame, MATCH } from './game.js';
import { MAPS } from './map.js';
import { World } from './world.js';
import { Big, avatar, countWord, hudEl, put } from '../kit/hud.js';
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
const world = new World();
const hub = new Hub();
const killFeed = [];

const game = new JetpackGame((e) => {
  world.effect(e, game.players);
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
  $('board').innerHTML = '<tr><th></th><th></th><th>Kills</th><th>Deaths</th></tr>' + ranked.map((p, i) => {
    const gone = departed.has(p.slot) && !game.players.has(p.slot);
    return `<tr class="${i === 0 && !tie ? 'first' : ''}${gone ? ' gone' : ''}">
      <td class="rank">${i + 1}</td>
      <td>${avatar(p.name, p.color)}${escapeHtml(p.name)}${gone ? ' <small>(left)</small>' : ''}</td>
      <td>${p.kills}</td><td>${p.deaths}</td></tr>`;
  }).join('');
  game.scoring = false;
  const upcoming = MAPS[nextMap];
  $('next-arena').innerHTML = `Next arena: <b style="color:${upcoming.theme.edge}">${upcoming.name}</b>`;
  announceArena();
  setPhase('end', { text });
  setTimeout(() => world.prepare(upcoming), 900); // build it while the results are up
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
  setTimeout(() => world.prepare(MAPS[(nextMap + 1) % MAPS.length]), 300);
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
await world.prepare(MAPS[nextMap]).ready; // the first arena's picture, so it's there when the loading screen goes away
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
    if (!p) { items.push('<li class="empty"><span class="dot"></span><span class="name">Open slot</span></li>'); continue; }
    const lag = p.lag == null ? '' : `<span class="lag ${p.lag < 60 ? 'good' : p.lag < 120 ? 'ok' : 'bad'}">${p.lag} ms</span>`;
    items.push(`<li class="${p.connected ? '' : 'lost'}">${avatar(p.name, p.color)}<span class="name">${escapeHtml(p.name)}</span>${lag}</li>`);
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
  el.innerHTML = `<i style="background:${color}"></i>${escapeHtml(text)}`;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.classList.add('out'), 3500);
  setTimeout(() => el.remove(), 4000);
}

// ---- Main loop ---------------------------------------------------------------------------

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
  last = now;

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

  world.draw(game, dt);
  drawHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- HUD ------------------------------------------------------------------------------

const big = new Big();
const clock = hudEl('clock-box');
const wings = [hudEl('scores left'), hudEl('scores right')];
const feedEl = hudEl('feed');
const title = hudEl('arena-title');

const scoreChip = (p, lead) => `<div class="score${p.connected ? '' : ' dim'}${lead ? ' lead' : ''}" style="--c:${p.color}">${avatar(p.name, p.color)}<b>${escapeHtml(p.name)}</b><i>${p.kills}</i></div>`;

function drawHud() {
  const live = phase === 'play' || phase === 'countdown';
  const m = Math.floor(timeLeft / 60), s = String(Math.floor(timeLeft % 60)).padStart(2, '0');
  put(clock, live ? `<b class="${timeLeft < 15 ? 'low' : ''}">${m}:${s}</b><small>First to ${MATCH.killsToWin}</small>` : '');
  // Scores sit on both sides of the clock.
  const list = live ? [...game.players.values()].sort((a, b) => a.slot - b.slot) : [];
  const best = Math.max(1, ...list.map((p) => p.kills)), half = Math.ceil(list.length / 2);
  put(wings[0], list.slice(0, half).map((p) => scoreChip(p, p.kills === best)).join(''));
  put(wings[1], list.slice(half).map((p) => scoreChip(p, p.kills === best)).join(''));
  put(feedEl, killFeed.map((k) => `<p style="--c:${k.color}">${escapeHtml(k.text)}</p>`).join(''));

  const counting = phase === 'countdown';
  if (counting) { const w = countWord(countdown); big.set(w, w === 'GO!' ? '#7dff6a' : game.map.theme.edge); } else big.set('');
  put(title, counting ? `<h2 style="--c:${game.map.theme.edge}">${game.map.name}</h2>${game.map.twist ? `<p>${game.map.twist}</p>` : ''}` : '');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Phone hub: join the room, follow the TV's games menu, and run each game's
// controller in an iframe. The connection to the TV lives here, so it survives
// switching games.

import { APP_NAME } from '/config.js';

const $ = (id) => document.getElementById(id);
document.title = APP_NAME;
document.querySelectorAll('.app-name').forEach((el) => { el.textContent = APP_NAME; });

// Moving to the HTTPS address (for motion sensors) carries the player over in the
// URL hash, so they keep their slot: #t=<token>&n=<name>.
const carried = new URLSearchParams(location.hash.slice(1));
if (carried.get('t')) {
  localStorage.setItem('hub-token', carried.get('t').slice(0, 64));
  localStorage.setItem('hub-name', (carried.get('n') || '').slice(0, 12));
  history.replaceState(null, '', location.pathname);
}
const token = localStorage.getItem('hub-token') || crypto.randomUUID?.() || String(Math.random()).slice(2);
localStorage.setItem('hub-token', token);
$('name').value = localStorage.getItem('hub-name') || '';

let ws = null;
let joined = false;
let me = null;        // { slot, name, color, host }
let lobby = null;     // last games list from the TV
let current = null;   // running game { id, url, orientation }
let frameReady = false;
let pending = [];     // game messages that arrived before the controller loaded

// ---- Connection --------------------------------------------------------------

function connect(name) {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/?role=phone`);
  ws.onopen = () => { send({ t: 'hello', token, name }); $('connecting').classList.add('hidden'); };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handle(msg);
  };
  ws.onclose = (e) => {
    // 4001 another tab took over, 4002 removed by the TV, 4003 left
    if (!joined || e.code >= 4001) return;
    $('connecting').classList.remove('hidden');
    setTimeout(() => { if (joined) connect(name); }, 1000);
  };
}

function send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); }

function handle(msg) {
  switch (msg.t) {
    case 'welcome':
      joined = true;
      $('join').classList.add('hidden');
      break;
    case 'full':
      $('join-error').textContent = 'The room is full right now. Try again in a moment.';
      break;
    case 'kicked':
      leave(msg.reason === 'idle'
        ? 'You were removed for not moving for a while. Tap Join to play again.'
        : 'You were disconnected for too long. Tap Join to play again.');
      break;
    case 'pong':
      if (msg.id === pingId) showPing(performance.now() - pingSent);
      break;
    case 'you':
      me = { slot: msg.slot, name: msg.name, color: msg.color, host: !!msg.host };
      document.documentElement.style.setProperty('--me', me.color);
      $('me-name').textContent = me.name;
      toGame({ hub: 'me', me });
      renderMenu();
      break;
    case 'lobby':
      lobby = msg;
      closeGame();
      showMenu();
      break;
    case 'sel':
      if (lobby) { lobby.selected = msg.id; renderMenu(); }
      break;
    case 'launch':
      picked = null;
      openGame(msg);
      showLoader(msg);
      break;
    case 'up':
      tvLoading = false;
      hideLoaderWhenReady();
      break;
    case 'g':
      if (!msg.m || typeof msg.m !== 'object') break;
      if (frameReady) toGame({ hub: 'msg', msg: msg.m });
      else if (current) pending.push(msg.m);
      break;
  }
}

// ---- Menu ------------------------------------------------------------------------

function showMenu() {
  if (!joined) return;
  $('menu').classList.remove('hidden');
  renderMenu();
}

function renderMenu() {
  if (!lobby) return;
  const host = me?.host;
  $('menu-status').innerHTML = host
    ? '<b>You are the host.</b> Pick a game to play.'
    : 'The host picks the game. Get ready!';
  $('games').innerHTML = lobby.games.map((g) => `
    <div class="game${g.id === lobby.selected ? ' sel' : ''}" style="--c:${g.color}">
      ${g.card ? `<img src="${encodeURI(g.card)}" alt="">` : ''}
      <div class="text"><h3>${escapeHtml(g.title)}</h3>
      <p>${g.minPlayers === g.maxPlayers ? g.maxPlayers : `${g.minPlayers}-${g.maxPlayers}`} players</p></div>
      ${host ? `<button data-id="${escapeHtml(g.id)}" aria-label="Play ${escapeHtml(g.title)}"${picked ? ' disabled' : ''}>${picked === g.id ? 'Starting' : 'Play'}</button>` : ''}
    </div>`).join('');
}

$('games').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.id;
  if (!id || picked) return;
  send({ t: 'pick', id });
  // Show the tap was heard. If the TV can't start the game (it says why), offer it again.
  picked = id;
  renderMenu();
  setTimeout(() => { if (picked === id) { picked = null; renderMenu(); } }, 3000);
});

// ---- Loading screen ------------------------------------------------------------------

let picked = null;      // the game the host just tapped
let tvLoading = false;  // the TV is still building the game

function showLoader(msg) {
  tvLoading = !!msg.loading;
  $('loader').style.setProperty('--c', msg.color || '#39f0ff');
  $('l-title').textContent = msg.title || '';
  $('loader').classList.toggle('hidden', !tvLoading && frameReady);
}

/** The controller appears once it has loaded and the game is up on the TV. */
function hideLoaderWhenReady() {
  if (frameReady && !tvLoading) $('loader').classList.add('hidden');
}

// ---- Game controller ---------------------------------------------------------------

function openGame(msg) {
  if (current?.id === msg.id && current.url === msg.url) return; // already running (reconnect)
  closeGame();
  current = msg;
  frameReady = false;
  pending = [];
  $('menu').classList.add('hidden');
  const frame = $('game');
  frame.src = msg.url;
  frame.classList.remove('hidden');
  if (msg.orientation === 'landscape' || msg.orientation === 'portrait') {
    screen.orientation?.lock?.(msg.orientation).catch(() => {});
  }
}

function closeGame() {
  $('loader').classList.add('hidden');
  if (!current) return;
  current = null;
  frameReady = false;
  pending = [];
  const frame = $('game');
  frame.classList.add('hidden');
  frame.src = 'about:blank';
  screen.orientation?.unlock?.();
}

function toGame(data) {
  if (frameReady) $('game').contentWindow?.postMessage(data, location.origin);
}

// Messages from the game's controller (see /sdk/phone.js).
addEventListener('message', (e) => {
  if (!current || e.source !== $('game').contentWindow || !e.data || typeof e.data.hub !== 'string') return;
  const d = e.data;
  switch (d.hub) {
    case 'ready':
      frameReady = true;
      if (me) toGame({ hub: 'me', me });
      for (const m of pending) toGame({ hub: 'msg', msg: m });
      pending = [];
      hideLoaderWhenReady();
      break;
    case 'send':
      if (d.msg && typeof d.msg === 'object') send({ t: 'g', m: d.msg });
      break;
    case 'menu':
      send({ t: 'menu' });
      break;
    case 'leave':
      send({ t: 'bye' });
      leave('You left the game.');
      break;
    case 'secure':
      goSecure();
      break;
  }
});

// A game that needs motion sensors asked for the HTTPS address. The phone shows a
// one-time certificate warning there (the TV's certificate is self-made), then
// rejoins with the same token, so it keeps its slot.
async function goSecure() {
  if (window.isSecureContext) return;
  let url = null;
  try { url = (await (await fetch('/join.json', { cache: 'no-store' })).json()).secureUrl; } catch { /* old server */ }
  if (!url) { toGame({ hub: 'secure-off' }); return; }
  const name = localStorage.getItem('hub-name') || '';
  location.href = `${url}#t=${encodeURIComponent(token)}&n=${encodeURIComponent(name)}`;
}

// ---- Leaving -------------------------------------------------------------------------

function leave(message = '') {
  joined = false;
  const old = ws;
  setTimeout(() => old?.close(), 200); // let a final message (bye) go out first
  closeGame();
  lobby = null;
  $('menu').classList.add('hidden');
  $('connecting').classList.add('hidden');
  $('join').classList.remove('hidden');
  $('join-error').textContent = message;
  document.exitFullscreen?.().catch(() => {});
}

$('btn-leave').addEventListener('click', () => {
  send({ t: 'bye' });
  leave('You left the room.');
});

// iPhones can't go full screen from Safari; offer the home-screen app instead.
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
if (isIOS && !standalone) $('ios-tip').classList.remove('hidden');

// ---- Lag meter ------------------------------------------------------------------------

let pingId = 0, pingSent = 0;
const samples = [];
setInterval(() => {
  if (!joined) return;
  pingId++;
  pingSent = performance.now();
  send({ t: 'ping', id: pingId });
}, 1000);

function showPing(rtt) {
  samples.push(rtt);
  if (samples.length > 5) samples.shift();
  const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length);
  $('ping').textContent = `${avg} ms`;
  toGame({ hub: 'lag', ms: avg });
  send({ t: 'lag', ms: avg }); // so the TV can show everyone's lag
}

// ---- Join --------------------------------------------------------------------------------

// Arrived from the plain address with the player carried over: join straight away.
if (carried.get('t')) connect(localStorage.getItem('hub-name') || 'Player');

$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name').value.trim() || 'Player';
  localStorage.setItem('hub-name', name);
  document.documentElement.requestFullscreen?.().catch(() => {});
  connect(name);
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

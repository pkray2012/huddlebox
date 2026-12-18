// Phone controller: two floating thumb sticks plus buttons.
// Sends input to the TV ~30 times a second and measures round-trip lag.

import { GAME_TITLE } from '/config.js';

const $ = (id) => document.getElementById(id);
$('title').textContent = GAME_TITLE;
document.title = `${GAME_TITLE} controller`;
const SEND_HZ = 30;
const STICK_RADIUS = 60;   // px the knob can travel
const FIRE_THRESHOLD = 0.6; // aim stick pushed this far = firing

const token = localStorage.getItem('jp-token') || crypto.randomUUID?.() || String(Math.random()).slice(2);
localStorage.setItem('jp-token', token);
$('name').value = localStorage.getItem('jp-name') || '';

let ws = null;
let joined = false;
const input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, nade: false, swap: false };

// ---- Connection ----------------------------------------------------------

function connect(name) {
  ws = new WebSocket(`ws://${location.host}/?role=phone`);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token, name }));
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = (e) => {
    // 4001 another tab took over, 4002 removed by the TV, 4003 pressed Exit
    if (!joined || e.code >= 4001) return;
    showOverlay('Reconnecting...', false);
    setTimeout(() => { if (joined) connect(name); }, 1000);
  };
}

function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

function handle(msg) {
  switch (msg.t) {
    case 'welcome':
      joined = true;
      $('join').classList.add('hidden');
      $('pad').classList.remove('hidden');
      document.body.classList.add('playing');
      break;
    case 'full':
      $('join-error').textContent = 'The game is full right now. Try again in a moment.';
      break;
    case 'kicked':
      leave(msg.reason === 'idle'
        ? 'You were removed for not moving for a while. Tap Join to play again.'
        : 'You were disconnected for too long. Tap Join to play again.');
      break;
    case 'notice':
      showNotice(msg.text, msg.color, msg.long ? 5000 : 1600);
      if (msg.long) navigator.vibrate?.([80, 80, 80]);
      break;
    case 'dead':
      $('dead-by').textContent = msg.by ? `by ${msg.by}` : 'Careful with those grenades!';
      $('dead').classList.remove('hidden');
      navigator.vibrate?.(250);
      break;
    case 'pong':
      if (msg.id === pingId) showPing(performance.now() - pingSent);
      break;
    case 'you':
      document.documentElement.style.setProperty('--me', msg.color);
      $('me-name').textContent = msg.name;
      break;
    case 'status':
      $('hp').style.width = `${Math.max(0, msg.hp)}%`;
      $('armor').style.width = `${msg.armor * 2}%`;
      $('buffs').innerHTML = msg.buffs.map(([k, t]) => `<span class="chip" style="background:${BUFF[k].color}">${BUFF[k].label} ${t}</span>`).join('');
      $('dead').classList.toggle('hidden', msg.alive);
      if (!msg.alive) $('dead-timer').textContent = `back in ${msg.respawnIn}`;
      $('fuel').style.width = `${Math.round(msg.fuel * 100)}%`;
      $('weapon').textContent = msg.weapon + (msg.gunTime ? ` · ${msg.gunTime}s` : '');
      $('nades').textContent = `x${msg.nades}`;
      $('score').textContent = `${msg.kills} kill${msg.kills === 1 ? '' : 's'}`;
      break;
    case 'hit':
      navigator.vibrate?.(msg.big ? 120 : 35);
      break;
    case 'phase':
      if (msg.phase === 'play') hideOverlay();
      else if (msg.phase === 'lobby') showOverlay('Move around to warm up.<br>Start when everyone has joined.', true, 'Start match');
      else if (msg.phase === 'end') {
        navigator.vibrate?.([60, 60, 60]);
        showOverlay(msg.text || 'Match over', true, 'Rematch');
      }
      break;
  }
}

const BUFF = {
  speed: { label: 'SPEED', color: '#f2f5ff' },
  power: { label: '2x DMG', color: '#ff4f4f' },
  fuel: { label: 'FUEL', color: '#ffb547' },
  shield: { label: 'SHIELD', color: '#4f8bff' },
};

let noticeTimer = 0;
function showNotice(text, color = '#e8ecff', ms = 1600) {
  const el = $('notice');
  el.textContent = text;
  el.style.color = color;
  el.classList.remove('hidden');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// ---- Exit ---------------------------------------------------------------------

function leave(message = '') {
  joined = false;
  const old = ws;
  setTimeout(() => old?.close(), 200); // let a final message (Exit) go out first
  $('pad').classList.add('hidden');
  $('confirm-exit').classList.add('hidden');
  $('join').classList.remove('hidden');
  document.body.classList.remove('playing');
  $('join-error').textContent = message;
  document.exitFullscreen?.().catch(() => {});
}

$('btn-exit').addEventListener('click', () => $('confirm-exit').classList.remove('hidden'));
$('btn-exit').addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });
$('exit-no').addEventListener('click', () => $('confirm-exit').classList.add('hidden'));
$('exit-yes').addEventListener('click', () => {
  send({ t: 'bye' });
  leave('You left the game.');
});

// iPhones can't go full screen from Safari; offer the home-screen app instead.
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
if (isIOS && !standalone) $('ios-tip').classList.remove('hidden');

// ---- Lag meter -------------------------------------------------------------

let pingId = 0, pingSent = 0;
const samples = [];
setInterval(() => {
  pingId++;
  pingSent = performance.now();
  send({ t: 'ping', id: pingId });
}, 1000);

function showPing(rtt) {
  samples.push(rtt);
  if (samples.length > 5) samples.shift();
  const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length);
  $('ping').textContent = `${avg} ms`;
  send({ t: 'lag', ms: avg }); // so the TV can show everyone's lag
}

// ---- Overlay ------------------------------------------------------------------

let overlayVisible = false;
function showOverlay(html, withButton, label) {
  overlayVisible = true;
  $('overlay-text').innerHTML = html;
  $('btn-start').classList.toggle('hidden', !withButton);
  if (label) $('btn-start').textContent = label;
  $('overlay').classList.remove('hidden');
}
function hideOverlay() { overlayVisible = false; $('overlay').classList.add('hidden'); }

$('btn-start').addEventListener('click', () => send({ t: 'start' }));
// In the lobby, let players close the overlay to move around and warm up.
$('overlay').addEventListener('click', (e) => {
  if (e.target === $('overlay') && joined && ws?.readyState === 1) hideOverlay();
});

// ---- Join -------------------------------------------------------------------

$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name').value.trim() || 'Player';
  localStorage.setItem('jp-name', name);
  document.documentElement.requestFullscreen?.().catch(() => {});
  screen.orientation?.lock?.('landscape').catch(() => {});
  connect(name);
});

// ---- Thumb sticks ---------------------------------------------------------------

/** A stick appears where the thumb lands and follows it. */
function makeStick(zoneEl, stickEl, onMove) {
  let id = null, cx = 0, cy = 0;
  const knob = stickEl.firstElementChild;

  zoneEl.addEventListener('touchstart', (e) => {
    if (id !== null) return;
    const t = e.changedTouches[0];
    id = t.identifier; cx = t.clientX; cy = t.clientY;
    stickEl.style.left = `${cx}px`; stickEl.style.top = `${cy}px`;
    stickEl.classList.remove('hidden');
    move(t);
    e.preventDefault();
  }, { passive: false });

  function move(t) {
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > STICK_RADIUS) { dx *= STICK_RADIUS / d; dy *= STICK_RADIUS / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(dx / STICK_RADIUS, dy / STICK_RADIUS);
  }
  function find(e) { return [...e.changedTouches].find((t) => t.identifier === id); }

  window.addEventListener('touchmove', (e) => { const t = find(e); if (t) move(t); }, { passive: false });
  const end = (e) => {
    if (!find(e)) return;
    id = null;
    stickEl.classList.add('hidden');
    knob.style.transform = '';
    onMove(0, 0);
  };
  window.addEventListener('touchend', end);
  window.addEventListener('touchcancel', end);
}

makeStick($('left-zone'), $('stick-l'), (x, y) => { input.mx = x; input.my = y; });
makeStick($('right-zone'), $('stick-r'), (x, y) => {
  input.ax = x; input.ay = y;
  input.fire = Math.hypot(x, y) >= FIRE_THRESHOLD;
});

function holdButton(el, key) {
  const down = (e) => { e.preventDefault(); e.stopPropagation(); input[key] = true; el.classList.add('down'); sendInput(); };
  const up = (e) => { e.preventDefault(); input[key] = false; el.classList.remove('down'); };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
}
holdButton($('btn-nade'), 'nade');
holdButton($('btn-swap'), 'swap');

// Keyboard fallback, handy for testing on a laptop: WASD to move, arrows to aim+fire, Q swap, E grenade.
const keys = new Set();
addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); keyInput(); });
addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); keyInput(); });
function keyInput() {
  if (!joined) return;
  const k = (a) => (keys.has(a) ? 1 : 0);
  input.mx = k('d') - k('a'); input.my = k('s') - k('w');
  const ax = k('arrowright') - k('arrowleft'), ay = k('arrowdown') - k('arrowup');
  if (ax || ay) { const d = Math.hypot(ax, ay); input.ax = ax / d; input.ay = ay / d; }
  input.fire = !!(ax || ay);
  input.swap = keys.has('q'); input.nade = keys.has('e');
}

// ---- Send loop ------------------------------------------------------------------

function sendInput() {
  if (!joined) return;
  send({
    t: 'in',
    mx: +input.mx.toFixed(2), my: +input.my.toFixed(2),
    ax: +input.ax.toFixed(2), ay: +input.ay.toFixed(2),
    f: input.fire ? 1 : 0, n: input.nade ? 1 : 0, s: input.swap ? 1 : 0,
  });
}
setInterval(sendInput, 1000 / SEND_HZ);

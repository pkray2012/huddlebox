// Jetstorm, phone side: two floating thumb sticks plus buttons.
// Runs inside the hub's phone page and sends input to the TV ~30 times a second.

import { Phone } from '/sdk/phone.js';

const $ = (id) => document.getElementById(id);
const SEND_HZ = 30;
const STICK_RADIUS = 60;   // px the knob can travel
const FIRE_THRESHOLD = 0.6; // aim stick pushed this far = firing

let joined = false;
let isHost = false;
const input = { mx: 0, my: 0, ax: 0, ay: 0, fire: false, nade: false, swap: false };

// ---- Connection to the TV game -------------------------------------------------

const phone = new Phone();
const send = (msg) => phone.send(msg);

phone.on('me', (me) => {
  joined = true;
  isHost = me.host;
  document.documentElement.style.setProperty('--me', me.color);
  $('me-name').textContent = me.name;
  if (overlayVisible && !$('btn-start').classList.contains('hidden')) $('btn-menu').classList.toggle('hidden', !isHost);
});
phone.on('lag', (ms) => { $('ping').textContent = `${ms} ms`; });
for (const t of ['notice', 'dead', 'status', 'arena', 'hit', 'phase']) phone.on(t, (msg) => handle(msg));

function handle(msg) {
  switch (msg.t) {
    case 'notice':
      showNotice(msg.text, msg.color, msg.long ? 5000 : 1600);
      if (msg.long) navigator.vibrate?.([80, 80, 80]);
      break;
    case 'dead':
      $('dead-by').textContent = msg.by ? `by ${msg.by}` : 'Careful with those grenades!';
      $('dead').classList.remove('hidden');
      navigator.vibrate?.(250);
      break;
    case 'status':
      renderStatus(msg);
      break;
    case 'arena':
      $('arena-name').textContent = msg.name;
      $('arena-name').style.color = msg.color;
      if (overlayVisible && !$('btn-start').classList.contains('hidden')) $('arena-line').classList.remove('hidden');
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

// ---- Status display ------------------------------------------------------------

// Small icons, matching the pickups on the TV.
const ICONS = {
  health: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
  shield: '<path d="M12 2l8 3.5v6c0 5-3.6 9-8 10.5C7.6 20.5 4 16.5 4 11.5v-6z"/>',
  fuel: '<path d="M12 2c4 5 7 8.6 7 12a7 7 0 0 1-14 0c0-3.4 3-7 7-12z"/>',
  speed: '<path d="M14 1L4 14h7l-2 9 11-14h-7z"/>',
  power: '<text x="12" y="17" text-anchor="middle" font-size="14" font-weight="900" font-family="system-ui">2x</text>',
  blaster: '<path d="M3 9h13l3-2h2v6h-2l-3-1H10l-1 5H6l1-5H3z"/>',
  shotgun: '<path d="M1 8h15v2H1zm0 3h15v2H1zm15-3l7 2v7h-4l-3-4z"/><path d="M8 13h3v4H8z"/>',
  sniper: '<path d="M1 11h17v2H1zM8 7h7v3H8zm10 4l5 1v6h-4l-1-5z"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="currentColor">${ICONS[name] || ''}</svg>`;
document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });

const POWER = {
  speed: { label: 'SPEED', color: '#f2f5ff' },
  power: { label: 'DOUBLE DMG', color: '#ff4f4f' },
  fuel: { label: 'ENDLESS FUEL', color: '#ffb547' },
};
const GUN_COLOR = { blaster: '#39f0ff', shotgun: '#ff4fd8', sniper: '#39f0ff' };

function meter(id, value, max, text) {
  const el = $(id);
  el.querySelector('i').style.width = `${Math.max(0, Math.min(1, value / max)) * 100}%`;
  el.querySelector('b').textContent = text;
}

function renderStatus(m) {
  // Health, shield, fuel
  meter('m-hp', m.hp, 100, m.hp);
  $('m-hp').classList.toggle('low', m.alive && m.hp <= 30);
  const shield = m.buffs.find(([k]) => k === 'shield');
  $('m-shield').classList.toggle('hidden', !shield);
  if (shield) meter('m-shield', m.armor, 50, `${Math.ceil(shield[1])}s`);
  const endless = m.buffs.some(([k]) => k === 'fuel');
  meter('m-fuel', endless ? 1 : m.fuel, 1, endless ? '∞' : `${Math.round(m.fuel * 100)}`);

  // Power-ups with a bar that runs down
  $('powers').innerHTML = m.buffs.filter(([k]) => POWER[k]).map(([k, t, max]) =>
    `<div class="power${t < 2.5 ? ' ending' : ''}" style="color:${POWER[k].color}">
       <span class="ic">${icon(k)}</span><span>${POWER[k].label} ${Math.ceil(t)}s</span>
       <span class="bar"><i style="width:${(t / max) * 100}%"></i></span>
     </div>`).join('');

  // Gun card: what's in hand, plus the picked-up gun's ammo and time left
  const gun = $('gun');
  gun.style.color = GUN_COLOR[m.weaponId] || 'var(--accent)';
  $('gun-icon').innerHTML = icon(m.weaponId);
  $('gun-name').textContent = m.weapon;
  if (m.extra) {
    const inHand = m.weaponId === m.extra.id;
    $('gun-info').textContent = inHand
      ? `${m.extra.ammo} shots · ${Math.ceil(m.extra.time)}s left`
      : `SWAP for ${m.extra.name} (${Math.ceil(m.extra.time)}s)`;
    $('gun-time').style.width = `${(m.extra.time / m.extra.maxTime) * 100}%`;
    $('gun-time').parentElement.classList.remove('hidden');
    gun.classList.add('special');
  } else {
    $('gun-info').textContent = 'Default gun · unlimited';
    $('gun-time').parentElement.classList.add('hidden');
    gun.classList.remove('special');
  }

  $('nades').textContent = `x${m.nades}`;
  $('score').textContent = `${m.kills} kill${m.kills === 1 ? '' : 's'}`;
  $('dead').classList.toggle('hidden', m.alive);
  if (!m.alive) $('dead-timer').textContent = `back in ${m.respawnIn}`;
}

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

$('btn-exit').addEventListener('click', () => $('confirm-exit').classList.remove('hidden'));
$('btn-exit').addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });
$('exit-no').addEventListener('click', () => $('confirm-exit').classList.add('hidden'));
$('exit-yes').addEventListener('click', () => phone.leave());

// ---- Overlay ------------------------------------------------------------------

let overlayVisible = false;
function showOverlay(html, withButton, label) {
  overlayVisible = true;
  $('overlay-text').innerHTML = html;
  $('btn-start').classList.toggle('hidden', !withButton);
  // Between matches anyone can skip the upcoming arena.
  $('btn-skip').classList.toggle('hidden', !withButton);
  // The host can go back to the games menu between matches.
  $('btn-menu').classList.toggle('hidden', !withButton || !isHost);
  $('arena-line').classList.toggle('hidden', !withButton || !$('arena-name').textContent);
  if (label) $('btn-start').textContent = label;
  $('overlay').classList.remove('hidden');
}
function hideOverlay() { overlayVisible = false; $('overlay').classList.add('hidden'); }

$('btn-start').addEventListener('click', () => send({ t: 'start' }));
$('btn-skip').addEventListener('click', () => send({ t: 'skip' }));
$('btn-menu').addEventListener('click', () => phone.exitToMenu());
// In the lobby, let players close the overlay to move around and warm up.
$('overlay').addEventListener('click', (e) => {
  if (e.target === $('overlay') && joined) hideOverlay();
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
phone.connect();

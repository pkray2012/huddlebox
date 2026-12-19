// Holo Range phone: the phone is the gun.
//
// Hold the phone like a TV remote, top edge pointing at the screen. Its
// orientation sensor tells us where it points; one calibration (aim at the
// middle of the TV, pull the trigger) maps that to the TV. Touching anywhere
// on the trigger fires, with a gunshot sound, a vibration kick and a flash.
// Shooting off the screen reloads, like an arcade light gun.
//
// Browsers only give motion sensors to secure pages, so the first time the
// phone moves to the hub's HTTPS address (see phone.useMotion in /sdk/phone.js).
// Phones without a sensor, or players who prefer it, can aim by dragging.

import { PhoneShell, $, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const W = 1920, H = 1080;                // TV stage size
const SENS = [                           // degrees of turn from the middle of the TV to its edge
  { name: 'Low', span: 28 },
  { name: 'Normal', span: 20 },
  { name: 'High', span: 13 },
];
let sens = Math.min(2, Math.max(0, Number(localStorage.getItem('range-sens') ?? 1)));
const DRAG_GAIN = 3.2;                   // touch aim: TV pixels per finger pixel
const DEG = Math.PI / 180;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let mode = '';            // secure | allow | nosensor | calib | gun | touch
let ammo = 6, reloading = false;
let phase = 'lobby';

// ---- Pointing ---------------------------------------------------------------------------------
// deviceorientation gives the phone's rotation as alpha/beta/gamma (Z-X'-Y'').
// The direction the top edge points is R * (0,1,0) = (-sinA cosB, cosA cosB, sinB),
// so roll (gamma) doesn't move the aim, just like twisting a real gun doesn't.

/** One Euro filter: smooth when the hand is still, no lag when it moves fast. */
class OneEuro {
  constructor(minCutoff = 1.4, beta = 0.25, dCutoff = 1) { Object.assign(this, { minCutoff, beta, dCutoff }); this.x = null; this.dx = 0; }
  static a(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  filter(x, dt) {
    if (this.x === null || dt <= 0) { this.x = x; return x; }
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.a(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

const yawF = new OneEuro(), pitchF = new OneEuro();
let yaw = 0, pitch = 0;        // filtered pointing direction, degrees
let yaw0 = 0, pitch0 = 0;      // where the middle of the TV is
let lastT = 0, sensorSeen = false;
let aimX = W / 2, aimY = H / 2;

addEventListener('deviceorientation', (e) => {
  if (e.alpha == null || e.beta == null) return;
  sensorSeen = true;
  if (mode === 'nosensor' || mode === 'allow') setMode('calib'); // the sensor woke up late
  const a = e.alpha * DEG, b = e.beta * DEG;
  const vx = -Math.sin(a) * Math.cos(b), vy = Math.cos(a) * Math.cos(b), vz = Math.sin(b);
  let rawYaw = Math.atan2(-vx, vy) / DEG;                       // turning left = bigger
  const rawPitch = Math.asin(Math.max(-1, Math.min(1, vz))) / DEG; // top edge up = bigger
  // Keep yaw continuous so the filter never sees a jump from 359 to 0.
  rawYaw = yaw + wrap(rawYaw - yaw);
  const now = e.timeStamp || performance.now();
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
  lastT = now;
  yaw = yawF.filter(rawYaw, dt);
  pitch = pitchF.filter(rawPitch, dt);
  if (mode === 'gun') updateAim();
});

const wrap = (d) => ((d + 540) % 360) - 180;

function updateAim() {
  const k = (W / 2) / Math.tan(SENS[sens].span * DEG);
  const dy = Math.max(-75, Math.min(75, wrap(yaw - yaw0)));
  const dp = Math.max(-75, Math.min(75, pitch - pitch0));
  aimX = Math.max(-W / 2, Math.min(W * 1.5, W / 2 - Math.tan(dy * DEG) * k));
  aimY = Math.max(-H / 2, Math.min(H * 1.5, H / 2 - Math.tan(dp * DEG) * k));
}
const onScreen = () => aimX >= 0 && aimX <= W && aimY >= 0 && aimY <= H;

let sentX = -1, sentY = -1;
setInterval(() => {
  if (mode !== 'gun') return;
  const x = Math.round(aimX), y = Math.round(aimY);
  if (x === sentX && y === sentY) return;
  sentX = x; sentY = y;
  ui.send({ t: 'aim', x, y });
}, 25);

// ---- Setup steps ----------------------------------------------------------------------------

function setMode(next) {
  mode = next;
  for (const id of ['secure', 'allow', 'nosensor', 'calib']) $(`step-${id}`).classList.toggle('hidden', id !== next);
  $('setup').classList.toggle('hidden', !['secure', 'allow', 'nosensor', 'calib'].includes(next));
  document.body.classList.toggle('touch', next === 'touch');
  $('touchpad').classList.toggle('hidden', next !== 'touch');
  $('recenter').classList.toggle('hidden', next !== 'gun');
  $('sens').classList.toggle('hidden', next !== 'gun');
  $('trigger-hint').textContent = next === 'touch' ? 'Tap to shoot' : 'Shoot off the screen to reload';
  ui.send({ t: 'calib', on: next === 'calib' });
  if (next === 'gun' || next === 'touch') keepAwake();
}

async function begin() {
  if (!ui.phone.motionReady) return setMode('secure');
  // Give the sensor a moment to report. iPhones only report after a tap grants permission.
  if (!sensorSeen) await new Promise((r) => setTimeout(r, 700));
  if (sensorSeen) return setMode('calib');
  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) return setMode('allow');
  setTimeout(() => { if (!sensorSeen && mode !== 'touch') setMode('nosensor'); else if (sensorSeen && mode !== 'touch') setMode('calib'); }, 900);
}

$('go-secure').addEventListener('click', () => ui.phone.useMotion());
ui.on('motion-off', () => { ui.notice('Gun mode is not available on this TV'); setMode('touch'); });
$('allow').addEventListener('click', async () => {
  try {
    const res = await DeviceOrientationEvent.requestPermission();
    await DeviceMotionEvent?.requestPermission?.().catch(() => {});
    if (res !== 'granted') return setMode('nosensor');
  } catch { return setMode('nosensor'); }
  setTimeout(() => setMode(sensorSeen ? 'calib' : 'nosensor'), 500);
});
for (const id of ['use-touch', 'use-touch2', 'use-touch3']) $(id).addEventListener('click', () => setMode('touch'));

// Calibrate: wherever the phone points now is the middle of the TV.
$('calib-trigger').addEventListener('touchstart', (e) => { e.preventDefault(); calibrate(); }, { passive: false });
$('calib-trigger').addEventListener('mousedown', calibrate);
function calibrate() {
  yaw0 = yaw; pitch0 = pitch;
  aimX = W / 2; aimY = H / 2;
  setMode('gun');
  kick([15, 40, 15]);
  sound.rack();
}
$('recenter').addEventListener('click', () => setMode('calib'));
$('sens').addEventListener('click', () => {
  sens = (sens + 1) % SENS.length;
  localStorage.setItem('range-sens', sens);
  showSens();
});
const showSens = () => { $('sens').textContent = `Sensitivity: ${SENS[sens].name}`; };
showSens();

// ---- Trigger ------------------------------------------------------------------------------

function pull(e) {
  e.preventDefault();
  fullScreen();
  sound.unlock();
  if (mode !== 'gun' && mode !== 'touch') return;
  if (mode === 'gun' && !onScreen()) { reload(); return; }
  if (reloading || ammo <= 0) { sound.click(); kick(8); if (!reloading) ui.send({ t: 'reload' }); return; }
  ammo--;
  if (mode === 'gun') ui.send({ t: 'fire', x: Math.round(aimX), y: Math.round(aimY) });
  else { flushDrag(); ui.send({ t: 'fire' }); }
  sound.shot();
  kick(35);
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  $('trigger').classList.remove('recoil'); void $('trigger').offsetWidth; $('trigger').classList.add('recoil');
  drawAmmo(6);
}
$('trigger').addEventListener('touchstart', pull, { passive: false });
$('trigger').addEventListener('mousedown', pull);

function reload() {
  if (reloading) return;
  ui.send({ t: 'reload' });
  sound.rack();
  kick([20, 50, 20]);
}

// Vibration "kick". Android vibrates; iPhones get a light tap from a hidden switch (iOS 18+).
function kick(p) {
  if (navigator.vibrate) navigator.vibrate(p);
  else if (isIOS) $('haptic').click();
}

// Screen stays on while you aim (no touches for a while would otherwise dim it).
let wakeLock = null;
async function keepAwake() {
  if (wakeLock || !navigator.wakeLock) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch { /* not allowed */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (mode === 'gun' || mode === 'touch')) keepAwake(); });

let askedFull = false;
function fullScreen() {
  if (askedFull) return;
  askedFull = true;
  try { (window.parent.document.documentElement).requestFullscreen?.().catch(() => {}); } catch { /* not same origin */ }
}

// ---- Sound: a gunshot in your hand ------------------------------------------------------------

const sound = (() => {
  let ac = null;
  const ctx = () => {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  function burst(dur, vol, from, to, at = 0) {
    const a = ctx(); if (!a) return;
    const t = a.currentTime + at;
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.value = vol;
    src.connect(f).connect(g).connect(a.destination);
    src.start(t);
  }
  function thump(at = 0) {
    const a = ctx(); if (!a) return;
    const t = a.currentTime + at;
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.16);
  }
  return {
    unlock: () => ctx(),
    shot() { burst(0.22, 0.9, 6000, 250); thump(); },
    click() { burst(0.02, 0.5, 8000, 3000); },
    rack() { burst(0.03, 0.6, 5000, 1500); burst(0.04, 0.7, 3500, 900, 0.12); },
  };
})();

// ---- Touch aim (fallback) -------------------------------------------------------------------

let dx = 0, dy = 0, last = null;
$('touchpad').addEventListener('touchstart', (e) => { const t = e.touches[0]; last = { x: t.clientX, y: t.clientY }; $('touchpad').classList.add('active'); e.preventDefault(); }, { passive: false });
$('touchpad').addEventListener('touchmove', (e) => {
  const t = e.touches[0];
  if (!last) return;
  dx += (t.clientX - last.x) * DRAG_GAIN; dy += (t.clientY - last.y) * DRAG_GAIN;
  last = { x: t.clientX, y: t.clientY };
  e.preventDefault();
}, { passive: false });
$('touchpad').addEventListener('touchend', () => { last = null; $('touchpad').classList.remove('active'); });
function flushDrag() {
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  ui.send({ t: 'in', dx: Math.round(dx), dy: Math.round(dy) });
  dx -= Math.round(dx); dy -= Math.round(dy);
}
setInterval(() => { if (mode === 'touch') flushDrag(); }, 33);

// ---- From the TV ----------------------------------------------------------------------------

function drawAmmo(clip) {
  $('ammo').innerHTML = Array.from({ length: clip }, (_, i) => `<i class="${i < ammo ? '' : 'spent'}"></i>`).join('');
  $('ammo').classList.toggle('reloading', reloading);
}
ui.on('status', (m) => {
  $('score').textContent = m.score;
  $('mult').textContent = m.mult > 1 ? `x${m.mult} combo` : '';
  if (m.reloading && !reloading) $('trigger-hint').textContent = 'Reloading...';
  if (!m.reloading && reloading) $('trigger-hint').textContent = mode === 'touch' ? 'Tap to shoot' : 'Shoot off the screen to reload';
  ammo = m.ammo; reloading = m.reloading;
  drawAmmo(m.clip);
  ui.info(`${m.score} pts`);
});
ui.on('hit', (m) => {
  const el = $('ring');
  el.dataset.pts = m.pts > 0 ? `+${m.pts}` : String(m.pts);
  el.classList.remove('hit', 'miss'); void el.offsetWidth;
  el.classList.add(m.pts > 0 ? 'hit' : 'miss');
});
function syncButtons() {
  const between = phase === 'lobby' || phase === 'end';
  $('start').classList.toggle('hidden', !between);
  $('games').classList.toggle('hidden', !(between && ui.isHost));
}
ui.on('me', syncButtons);
ui.on('phase', (m) => {
  phase = m.phase;
  if (phase !== 'end') ui.hideOverlay();
  syncButtons();
});
ui.on('over', (m) => { kick([80, 60, 80]); ui.overlay(`${m.text}<small>Tap outside this box to keep practising.</small>`, { button: 'Play again' }); });
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });
$('start').addEventListener('click', () => { buzz(20); ui.send({ t: 'start' }); });
$('games').addEventListener('click', () => ui.phone.exitToMenu());
ui.connect();
drawAmmo(6);
begin();

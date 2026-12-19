// Tilt Rally phone: hold it sideways like a steering wheel.
// Tilt steers (touch-drag on the wheel works too), plus Brake and Boost.
import { PhoneShell, $, holdButton, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'landscape' });
const input = { t: 'in', s: 0, br: 0, bo: 0 };
let useTouch = false;
let lastMotion = 0;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---- Tilt ---------------------------------------------------------------------------------
// Sideways, the phone's y axis runs along the long edge, so gravity on y says how far it's
// turned. iOS reports acceleration with the opposite sign from Android.
addEventListener('devicemotion', (e) => {
  const a = e.accelerationIncludingGravity;
  if (!a || a.y == null) return;
  lastMotion = performance.now();
  if (useTouch) return;
  const angle = screen.orientation?.angle ?? window.orientation ?? 90;
  let g = (angle === 270 || angle === -90 ? -a.y : a.y) * (isIOS ? -1 : 1);
  g /= 6; // about 35 degrees of tilt = full lock
  if (Math.abs(g) < 0.06) g = 0;
  setSteer(g);
});

async function askMotion() {
  // iOS needs a tap before it shares motion data.
  if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
    try { await DeviceMotionEvent.requestPermission(); } catch { /* falls back to touch */ }
  }
}
addEventListener('click', askMotion, { once: true });

// No motion data after a while (laptop, permission refused)? Switch to touch.
setInterval(() => {
  if (!useTouch && performance.now() - lastMotion > 2500) setTouch(true);
}, 1000);

function setTouch(on) {
  useTouch = on;
  $('mode').textContent = on ? 'Drag the wheel left and right' : 'Tilt to steer';
  $('touch-mode').textContent = on ? 'Use tilt steering' : 'Use touch steering';
  setSteer(0);
}
$('touch-mode').addEventListener('click', () => { askMotion(); setTouch(!useTouch); });

// Touch steering: drag anywhere in the middle area.
let dragX = null;
$('dash').addEventListener('touchstart', (e) => { if (useTouch && e.target.id !== 'touch-mode') { dragX = e.touches[0].clientX; e.preventDefault(); } }, { passive: false });
$('dash').addEventListener('touchmove', (e) => { if (useTouch && dragX !== null) setSteer((e.touches[0].clientX - dragX) / 90); }, { passive: true });
$('dash').addEventListener('touchend', () => { if (useTouch) { dragX = null; setSteer(0); } });

function setSteer(v) {
  input.s = Math.max(-1, Math.min(1, +v.toFixed(2)));
  $('wheel').style.transform = `rotate(${input.s * 90}deg)`;
}

holdButton($('brake'), (d) => { input.br = d ? 1 : 0; });
holdButton($('boost'), (d) => { input.bo = d ? 1 : 0; if (d) buzz(20); });

setInterval(() => ui.send(input), 33);

ui.on('status', (m) => {
  $('pos').textContent = m.done ? `${ordinal(m.place)}` : `${ordinal(m.place)}/${m.of}`;
  $('lap').textContent = m.done ? 'Finished' : `Lap ${m.lap}/${m.laps}`;
  $('charge').style.height = `${m.charge * 100}%`;
  $('boost').classList.toggle('ready', m.charge >= 1);
  ui.info(`${ordinal(m.place)} place`);
});
ui.on('phase', (m) => {
  if (m.phase === 'lobby') ui.overlay('Hold your phone sideways like a steering wheel.<small>Tap anywhere first so tilt can turn on.</small>', { button: 'Start' });
  else if (m.phase === 'countdown' || m.phase === 'race') ui.hideOverlay();
});
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Next race' }); });
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
ui.connect();

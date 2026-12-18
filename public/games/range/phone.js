// Holo Range phone: an air-mouse. Turning the phone moves your crosshair
// (gyroscope), or drag on the pad. Big FIRE button underneath.
import { PhoneShell, $, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const PX_PER_DEG = 32;   // crosshair pixels (on the 1920-wide TV) per degree of turn
const DRAG_GAIN = 3.2;   // crosshair pixels per finger pixel
let dx = 0, dy = 0;
let motion = false, lastMotion = 0, lastT = 0;
let wantMotion = true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---- Gyro aim -----------------------------------------------------------------------------
// Turning left/right is rotation around the real-world vertical, whatever angle the phone
// is held at, so we project the rotation rate onto the "up" direction from gravity.
// Tipping the top edge up/down is rotation around the phone's own x axis.
addEventListener('devicemotion', (e) => {
  const r = e.rotationRate, g = e.accelerationIncludingGravity;
  if (!r || r.alpha == null || !g) return;
  const now = performance.now();
  const dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0;
  lastT = now;
  lastMotion = now;
  if (!motion) { motion = true; updateMode(); }
  if (!wantMotion || !dt) return;
  const sign = isIOS ? -1 : 1;
  const len = Math.hypot(g.x, g.y, g.z) || 1;
  const ux = (sign * g.x) / len, uy = (sign * g.y) / len, uz = (sign * g.z) / len;
  const yaw = r.beta * ux + r.gamma * uy + r.alpha * uz;  // deg/s, positive = turning left
  const pitch = r.beta;                                    // deg/s, positive = top edge up
  if (Math.abs(yaw) > 1.2) dx -= yaw * dt * PX_PER_DEG;
  if (Math.abs(pitch) > 1.2) dy -= pitch * dt * PX_PER_DEG;
});

setInterval(() => { if (motion && performance.now() - lastMotion > 2000) { motion = false; updateMode(); } }, 1000);

async function askMotion() {
  if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
    try { await DeviceMotionEvent.requestPermission(); } catch { /* touch aim still works */ }
  }
}
addEventListener('click', askMotion, { once: true });

function updateMode() {
  const on = motion && wantMotion;
  $('aim-hint').innerHTML = on ? 'Point your phone at the TV<br><small>or drag here to aim</small>' : 'Drag here to aim';
  $('aim-mode').textContent = on ? 'Touch aim' : 'Motion aim';
  $('aim-mode').classList.toggle('hidden', !motion);
}
$('aim-mode').addEventListener('click', () => { wantMotion = !wantMotion; updateMode(); });
updateMode();

// ---- Touch aim (trackpad) -----------------------------------------------------------------
let last = null;
$('track').addEventListener('touchstart', (e) => { const t = e.touches[0]; last = { x: t.clientX, y: t.clientY }; $('track').classList.add('active'); e.preventDefault(); }, { passive: false });
$('track').addEventListener('touchmove', (e) => {
  const t = e.touches[0];
  if (!last) return;
  dx += (t.clientX - last.x) * DRAG_GAIN; dy += (t.clientY - last.y) * DRAG_GAIN;
  last = { x: t.clientX, y: t.clientY };
  e.preventDefault();
}, { passive: false });
$('track').addEventListener('touchend', () => { last = null; $('track').classList.remove('active'); });

function flush() {
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
  ui.send({ t: 'in', dx: Math.round(dx), dy: Math.round(dy) });
  dx -= Math.round(dx); dy -= Math.round(dy);
}
setInterval(flush, 33);

// ---- Buttons -----------------------------------------------------------------------------
const fireBtn = $('fire');
const shoot = (e) => { e.preventDefault(); flush(); ui.send({ t: 'fire' }); fireBtn.classList.add('down'); buzz(12); };
fireBtn.addEventListener('touchstart', shoot, { passive: false });
fireBtn.addEventListener('mousedown', shoot);
const up = () => fireBtn.classList.remove('down');
fireBtn.addEventListener('touchend', up);
fireBtn.addEventListener('mouseup', up);
$('reload').addEventListener('click', () => ui.send({ t: 'reload' }));
$('center').addEventListener('click', () => { dx = dy = 0; ui.send({ t: 'center' }); });

ui.on('status', (m) => {
  $('score').textContent = m.score;
  $('mult').textContent = m.mult > 1 ? `x${m.mult} combo` : '';
  $('ammo').innerHTML = Array.from({ length: m.clip }, (_, i) => `<i class="${i < m.ammo ? '' : 'spent'}"></i>`).join('');
  $('ammo').classList.toggle('reloading', m.reloading);
  ui.info(`${m.score} pts`);
});
ui.on('phase', (m) => {
  if (m.phase === 'lobby') ui.overlay('Aim by pointing your phone at the TV.<small>Press Center if your crosshair drifts. Tap outside this box to practise.</small>', { button: 'Start' });
  else if (m.phase === 'countdown' || m.phase === 'play') ui.hideOverlay();
});
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });
ui.connect();

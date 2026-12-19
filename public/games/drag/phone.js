// Drag Duel phone: your car runs right here, so launch and shift timing are exact
// no matter how slow the Wi-Fi is. The TV gets your distance and times to draw and rank.
import { PhoneShell, $, buzz } from '../kit/phone.js';
import { DRAG, DragCar } from './engine.js';

const ui = new PhoneShell({ orientation: 'landscape' });
const car = new DragCar();
let raceId = 0;
let green = Infinity;            // performance.now() seconds of our green light
let lightsAt = 0, amber = 0.55;
let racing = false;              // lights running or car on the strip
let ev = null;
let lastSend = 0;
const now = () => performance.now() / 1000;

// ---- Buttons ---------------------------------------------------------------------------------

function press(el, fn) {
  const down = (e) => { e.preventDefault(); el.classList.add('down'); fn(); };
  const up = () => el.classList.remove('down');
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
}
press($('go'), main);
press($('nos'), nitrous);
addEventListener('keydown', (e) => { if (e.repeat) return; if (e.key === ' ' || e.key === 'Enter') main(); if (e.key === 'n') nitrous(); });

function main() {
  unlockAudio();
  if (!racing || car.done) return;
  if (!car.launched) {
    const r = car.launch(now() - green);
    if (r === 'foul') { call('JUMPED! +0.8s', '#ff4f6a'); buzz([200]); ev = 'foul'; }
    else { call(car.rt < 0.2 ? 'GREAT START' : 'GO GO GO', '#7dff6a'); buzz(30); }
    send(true);
    return;
  }
  const k = car.shift();
  if (!k) return;
  if (k === 'perfect') { call('PERFECT SHIFT', '#7dff6a'); buzz(25); ev = 'perfect'; }
  else if (k === 'early') { call('TOO EARLY', '#ffd23f'); buzz([20, 30, 20]); }
  else { call('TOO LATE', '#ff8a3d'); buzz([20, 30, 20]); }
  send(true);
}
function nitrous() {
  if (racing && car.nos()) { call('NOS!', '#39f0ff'); buzz(60); ev = 'nos'; $('nos').disabled = true; send(true); }
}

let callTimer;
function call(text, color) {
  $('call').textContent = text; $('call').style.color = color;
  clearTimeout(callTimer); callTimer = setTimeout(() => { $('call').textContent = ''; }, 1100);
}

// ---- TV messages ------------------------------------------------------------------------------

ui.on('tree', (m) => {
  raceId = m.id; amber = m.amber;
  car.reset();
  lightsAt = now();
  green = lightsAt + amber * 2 + m.hold;
  racing = true;
  $('nos').disabled = false;
  $('go').textContent = 'GO';
  $('go').classList.remove('shift');
  ui.hideOverlay();
  ui.info('Staging');
});
ui.on('phase', (m) => {
  if (m.phase === 'lobby') ui.overlay('Hold your phone sideways.<small>Tap GO on green, then SHIFT when the needle hits the green zone.</small>', { button: 'Start' });
  if (m.phase === 'watch') ui.overlay('Race in progress.<small>You\'re in the next one.</small>');
  if (m.phase === 'end') racing = false;
});
ui.on('over', (m) => { racing = false; engine(0); buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Race again' }); });
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });
$('kit-start').addEventListener('click', unlockAudio);

function send(force = false) {
  const t = now();
  if (!force && t - lastSend < 0.06) return;
  lastSend = t;
  ui.send({ t: 'run', id: raceId, d: +car.d.toFixed(2), v: +car.v.toFixed(2), g: car.gear, rpm: Math.round(car.rpm),
    done: car.done ? 1 : 0, time: +car.time.toFixed(3), foul: car.foul ? 1 : 0, rt: car.rt == null ? null : +car.rt.toFixed(3), pf: car.perfects, ev });
  ev = null;
}

// ---- Engine sound ----------------------------------------------------------------------------

let audio = null, osc = null, gain = null;
function unlockAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio = new AC();
  osc = audio.createOscillator(); osc.type = 'sawtooth';
  const lp = audio.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  gain = audio.createGain(); gain.gain.value = 0;
  osc.connect(lp).connect(gain).connect(audio.destination);
  osc.start();
}
function engine(rpm, vol = 0.05) {
  if (!osc) return;
  const t = audio.currentTime;
  osc.frequency.setTargetAtTime(30 + rpm / 60, t, 0.02);
  gain.gain.setTargetAtTime(rpm ? vol : 0, t, 0.05);
}

// ---- Loop -------------------------------------------------------------------------------------

const tach = $('tach');
const g = tach.getContext('2d');
let buzzedZone = false;

function frame() {
  requestAnimationFrame(frame);
  const t = now();
  if (racing) {
    const raceT = t - green;
    if (raceT > car.time && !car.done) {
      let left = raceT - car.time;
      while (left > 1e-6 && !car.done) { const s = Math.min(1 / 120, left); car.update(s); left -= s; }
      if (car.done) { buzz([60, 40, 60]); ui.info(`${car.time.toFixed(3)}s`); send(true); }
    }
    if (car.moving && !car.done) {
      $('go').textContent = car.gear < DRAG.gearTop.length - 1 ? 'SHIFT' : 'TOP GEAR';
      const inZone = car.rpm >= DRAG.perfect[0] && car.rpm <= DRAG.perfect[1];
      $('go').classList.toggle('shift', inZone && car.gear < DRAG.gearTop.length - 1);
      if (inZone && !buzzedZone && car.gear < DRAG.gearTop.length - 1) { buzz(15); buzzedZone = true; }
      if (!inZone) buzzedZone = false;
      ui.info(`${Math.round(car.v * 3.6)} km/h`);
    }
    // Lights.
    const n = t >= green ? 4 : Math.min(3, Math.floor((t - lightsAt) / amber) + 1);
    document.querySelectorAll('#tree i').forEach((el, i) => el.classList.toggle('on', i === 3 ? n === 4 : n > i && n < 4));
    engine(car.done ? 0 : car.moving ? car.rpm : car.launched ? 4000 : 2200 + 1200 * Math.random(), car.limiter ? 0.03 : 0.05);
    if (car.done) { if (t - lastSend > 0.3) send(true); } else send();
  }
  drawTach();
}

function drawTach() {
  const dpr = devicePixelRatio || 1, w = tach.clientWidth, h = tach.clientHeight;
  if (tach.width !== Math.round(w * dpr) || tach.height !== Math.round(h * dpr)) { tach.width = Math.round(w * dpr); tach.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const r = Math.max(20, Math.min(w / 2 - 12, (h - 12) / 1.82)), cx = w / 2, cy = 8 + r;
  const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, max = 10000;
  const ang = (rpm) => a0 + (a1 - a0) * Math.min(1, rpm / max);
  const arc = (from, to, col, wdt) => { g.beginPath(); g.arc(cx, cy, r, ang(from), ang(to)); g.strokeStyle = col; g.lineWidth = wdt; g.stroke(); };
  arc(0, max, '#1b2140', 16);
  arc(DRAG.perfect[0], DRAG.perfect[1], '#7dff6a', 16);
  arc(DRAG.redline, max, '#ff4f6a', 16);
  g.fillStyle = '#8a93b8'; g.font = `700 ${Math.max(11, r * 0.11)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0; k <= 10; k++) { const a = ang(k * 1000); g.fillText(String(k), cx + Math.cos(a) * (r - 26), cy + Math.sin(a) * (r - 26)); }
  // Needle.
  const a = ang(car.rpm + (car.limiter ? Math.random() * 300 : 0));
  g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); g.stroke();
  // Gear and speed.
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--me') || '#39f0ff';
  g.font = `900 ${r * 0.5}px system-ui`; g.fillText(car.moving ? String(car.gear + 1) : 'N', cx, cy + r * 0.32);
  g.fillStyle = '#e8ecff'; g.font = `800 ${r * 0.15}px system-ui`;
  g.fillText(car.done ? `${car.time.toFixed(3)}s` : `${Math.round(car.v * 3.6)} km/h`, cx, cy + r * 0.7);
}

requestAnimationFrame(frame);
ui.connect();

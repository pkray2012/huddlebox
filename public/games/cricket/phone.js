// Sixer Smash phone. Bowling: drag the spot where the ball lands, pick a ball, then stop the
// needle in the green. Batting: swipe where you want to hit it, or tap to block.
// The needle runs here on the phone, so Wi-Fi never spoils a release.

import { PhoneShell, $, buzz, escapeHtml } from '../kit/phone.js';
import { AIM, BALLS, FIELD, fieldersOf } from './engine.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const SWEEP = 1.35, GREEN = [0.72, 0.86], NO_BALL = 0.91;
const aim = { x: 0.05, z: -5.5 };
let kind = 'fast', setting = 'normal', loft = false, role = '', phase = '';
let needle = null;               // when the needle started, or null
let sent = false;                // already bowled this ball
let marks = [];                  // swipe trail
const now = () => performance.now() / 1000;

// ---- What the TV says ---------------------------------------------------------------------------

ui.on('role', (m) => {
  const was = role;
  role = m.role; phase = m.phase; setting = m.setting || setting;
  if (role === 'lobby') ui.overlay('Hold your phone upright.<small>Swipe to bat. Aim and time your release to bowl. Two overs each.</small>', { button: 'Start' });
  else if (role !== 'end') ui.hideOverlay();
  for (const [id, on] of Object.entries({ bowl: role === 'bowl', bat: role === 'bat', toss: role === 'toss', watch: role === 'watch' || role === 'wait' })) $(id).classList.toggle('hidden', !on);
  if (role === 'wait') $('watching').textContent = `${m.name} won the toss...`;
  if (role === 'watch') $('watching').innerHTML = 'You\'re up soon.<br>Watch the TV!';
  if (role === 'toss' && was !== 'toss') buzz([40, 60, 40]);
  $('line').innerHTML = m.score ? (role === 'bowl' ? `You bowl to ${escapeHtml(m.foe)} · ${m.score}` : role === 'bat' ? `${m.free ? 'FREE HIT · ' : ''}${m.need != null ? `${m.need} to win, ${m.balls} balls` : `${m.score} · ${m.balls} balls left`}` : '') : '';
  if (phase === 'ready') { sent = false; needle = null; if (role === 'bowl' && was !== 'bowl') buzz(40); }
  const busy = role === 'bowl' && phase !== 'ready' && needle === null;
  $('kinds').classList.toggle('off', busy); $('fields').classList.toggle('off', busy); $('ball').classList.toggle('off', busy);
  if (needle === null) { $('ball').textContent = 'BOWL'; $('ball').classList.remove('release'); }
  $('run').disabled = !m.run;
  $('run').textContent = m.run ? (m.run === 1 ? 'RISK A RUN' : `RISK RUN ${m.run}`) : 'RUN';
  tip();
  sync();
});
ui.on('coming', () => { buzz(20); $('tip').textContent = 'Here it comes!'; });
ui.on('result', (m) => { ui.notice(m.text, m.color, 1500); if (/!/.test(m.text)) buzz([60, 40, 90]); });
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(escapeHtml(m.text), { button: 'Play again' }); });

function tip() { $('tip').textContent = phase === 'ready' ? 'Dots are fielders: find a gap' : phase === 'runup' || phase === 'flight' ? 'Swipe to hit, tap to block' : ''; }
function sync() {
  for (const b of document.querySelectorAll('[data-kind]')) b.classList.toggle('on', b.dataset.kind === kind);
  for (const b of document.querySelectorAll('[data-field]')) b.classList.toggle('on', b.dataset.field === setting);
  for (const b of document.querySelectorAll('[data-loft]')) b.classList.toggle('on', (b.dataset.loft === '1') === loft);
}
const tap = (sel, fn) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('pointerdown', () => { buzz(12); fn(b.dataset); sync(); }));
tap('[data-kind]', (d) => { kind = d.kind; });
tap('[data-field]', (d) => { setting = d.field; ui.send({ t: 'field', field: setting }); });
tap('[data-loft]', (d) => { loft = d.loft === '1'; });
tap('[data-pick]', (d) => ui.send({ t: 'toss', pick: d.pick }));
$('run').addEventListener('pointerdown', () => { if ($('run').disabled) return; buzz(30); ui.send({ t: 'run' }); $('run').disabled = true; });

// ---- Bowling ----------------------------------------------------------------------------------------

$('ball').addEventListener('pointerdown', () => {
  if (role !== 'bowl') return;
  if (needle !== null) { release((now() - needle) / SWEEP); return; }
  if (phase !== 'ready' || sent) return;
  sent = true; needle = now();
  ui.send({ t: 'runup', kind, x: +aim.x.toFixed(2), z: +aim.z.toFixed(2) });
  $('ball').textContent = 'RELEASE'; $('ball').classList.add('release');
  buzz(20);
});
function release(k) {
  needle = null;
  const no = k >= NO_BALL && k < 1, mid = (GREEN[0] + GREEN[1]) / 2, off = Math.max(0, Math.abs(k - mid) - (GREEN[1] - GREEN[0]) / 2);
  const q = k >= 1 ? 0.15 : Math.max(0.1, 1 - off / 0.45);
  ui.send({ t: 'release', q: +q.toFixed(2), no });
  if (no) { ui.notice('Overstepped: no ball!', '#ff4f6a'); buzz([120]); } else buzz(q === 1 ? [20, 20, 40] : 25);
  $('ball').textContent = 'BOWL'; $('ball').classList.remove('release'); $('ball').classList.add('off');
  $('meter').querySelector('.now').style.left = `${Math.min(1, k) * 100}%`;
}

function fit(c) {
  const d = Math.min(3, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  return [g, w, h];
}
const grass = (g, w, h, n) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#3f9a35' : '#4bab3c'; g.fillRect((w / n) * i, 0, w / n + 1, h); } };

// The pitch as the TV shows it: the bowler at the top, the batter at the bottom.
const FAR = -13.2, NEAR = 1.1;
let box = { w: 1, h: 1 };
const px = (x) => box.w / 2 + (x - 0.1) * box.w * 0.42, pz = (z) => ((z - FAR) / (NEAR - FAR)) * box.h;
function drawPitch() {
  const [g, w, h] = fit($('pitch'));
  box = { w, h };
  grass(g, w, h, 7);
  const l = px(-1.0), r = px(1.2);
  g.fillStyle = '#d3ae76'; g.fillRect(l, 0, r - l, h);
  for (const [z0, z1, text, c] of [[-13.2, -8, 'SHORT', 'rgba(120,70,30,.12)'], [-8, -4.4, 'GOOD LENGTH', 'rgba(60,150,60,.2)'], [-4.4, -2.4, 'FULL', 'rgba(120,70,30,.12)'], [-2.4, -1.2, 'YORKER', 'rgba(230,60,50,.2)']]) {
    g.fillStyle = c; g.fillRect(l, pz(z0), r - l, pz(z1) - pz(z0) - 2);
    g.fillStyle = 'rgba(70,36,14,.62)'; g.font = '700 13px "Baloo 2"'; g.textAlign = 'left'; g.fillText(text, l + 8, pz(z0) + (z0 < -13 ? 22 : 17));
  }
  g.fillStyle = '#fff'; g.fillRect(l - 8, pz(-1.22) - 1.5, r - l + 16, 3); g.fillRect(l, pz(0) - 1.5, r - l, 3);
  for (const x of [-0.105, 0, 0.105]) { g.fillStyle = '#ff5a2a'; g.beginPath(); g.arc(px(x), pz(0), 5.5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  // The batter, so you can see which side is which.
  g.fillStyle = 'rgba(20,30,60,.8)'; g.beginPath(); g.ellipse(px(-0.5), pz(-1.15), 13, 17, 0, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = '700 12px "Baloo 2"'; g.textAlign = 'center'; g.fillText('BAT', px(-0.5), pz(-1.15) + 5);
  // Rough path of the ball, curved for swing.
  const s = BALLS[kind].swing, sx = px(0.22), sy = -10, ex = px(aim.x), ey = pz(aim.z), bend = -s * w * 0.13;
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.setLineDash([9, 8]);
  g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + ex) / 2 + bend, (sy + ey) / 2, ex, ey); g.lineTo(ex + s * w * 0.1, pz(0) + 12); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(255,210,63,.35)'; g.beginPath(); g.arc(ex, ey, 27, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.strokeStyle = '#d8402a'; g.lineWidth = 3; g.beginPath(); g.arc(ex, ey, 13, 0, 7); g.fill(); g.stroke();
}
let dragging = false;
$('pitch').addEventListener('pointerdown', (e) => { dragging = true; place(e); });
addEventListener('pointermove', (e) => { if (dragging) place(e); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { dragging = false; });
function place(e) {
  if (needle !== null) return;
  const b = $('pitch').getBoundingClientRect(), clamp = (v, a, z) => Math.min(z, Math.max(a, v));
  aim.x = clamp((e.clientX - b.left - box.w / 2) / (box.w * 0.42) + 0.1, AIM.x0, AIM.x1);
  aim.z = clamp(((e.clientY - b.top) / box.h) * (NEAR - FAR) + FAR, AIM.z0, AIM.z1);
}

// ---- Batting -------------------------------------------------------------------------------------------

function drawOval() {
  const [g, w, h] = fit($('oval'));
  g.fillStyle = '#17543c'; g.fillRect(0, 0, w, h);
  const k = Math.min(w, h) / (FIELD.r * 2 + 5), cx = w / 2, cy = h / 2, X = (x) => cx + (x - FIELD.x) * k, Y = (z) => cy + (z - FIELD.z) * k;
  g.save(); g.beginPath(); g.arc(cx, cy, FIELD.r * k, 0, 7); g.clip(); grass(g, w, h, 11); g.restore();
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, FIELD.r * k, 0, 7); g.stroke();
  g.fillStyle = '#d9b67e'; g.fillRect(X(-1.6), Y(-21), 3.2 * k, 22 * k);
  for (const [x, z] of fieldersOf(setting)) { g.fillStyle = '#17233f'; g.beginPath(); g.arc(X(x), Y(z), 7.5, 0, 7); g.fill(); g.strokeStyle = '#ffd23f'; g.lineWidth = 2.5; g.stroke(); }
  const bx = X(0), by = Y(-1.5);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, 8, 0, 7); g.fill();
  const t = now();
  marks = marks.filter((m) => t - m.t < 0.9);
  for (const m of marks) {
    const a = 1 - (t - m.t) / 0.9, L = m.loft ? FIELD.r * k * 0.95 : FIELD.r * k * 0.7, r = (m.a * Math.PI) / 180, ex = bx + Math.sin(r) * L, ey = by - Math.cos(r) * L;
    g.strokeStyle = `rgba(255,210,63,${a})`; g.lineWidth = 9; g.lineCap = 'round'; g.setLineDash(m.loft ? [2, 16] : []); g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
  }
}
let touch = null;
$('oval').addEventListener('pointerdown', (e) => { touch = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', (e) => {
  if (!touch || e.pointerId !== touch.id) return;
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.hypot(dx, dy) < 26) return;   // the hit counts as soon as the direction is clear
  touch = null;
  const a = (Math.atan2(dx, -dy) * 180) / Math.PI;
  marks.push({ a, loft, t: now() });
  ui.send({ t: 'swing', a: Math.round(a), loft });
  buzz(15);
});
addEventListener('pointerup', (e) => { if (touch && e.pointerId === touch.id) { touch = null; ui.send({ t: 'swing', block: true }); } });
addEventListener('pointercancel', () => { touch = null; });

// ---- Loop -------------------------------------------------------------------------------------------------

function frame() {
  requestAnimationFrame(frame);
  if (role === 'bowl') {
    drawPitch();
    if (needle !== null) { const k = (now() - needle) / SWEEP; if (k >= 1) release(1); else document.querySelector('#meter .now').style.left = `${k * 100}%`; } else if (phase === 'ready') document.querySelector('#meter .now').style.left = '0%';
  } else if (role === 'bat') drawOval();
}
requestAnimationFrame(frame);
sync();
ui.connect();

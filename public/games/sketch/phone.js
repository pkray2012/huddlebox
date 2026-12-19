// Sketch Clash phone: pick a word and draw it, or type guesses.
import { PhoneShell, $, buzz, escapeHtml } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const COLORS = ['#ffffff', '#39f0ff', '#ff4fd8', '#ffd23f', '#7dff6a', '#ff8a3d', '#a77bff', '#ff4f6a'];
const ERASER = '#0c1020'; // the canvas colour
let role = null;

// ---- Drawing ------------------------------------------------------------------------------
const canvas = $('canvas');
const g = canvas.getContext('2d');
let color = COLORS[0], size = 6;
let stroke = null, sent = 0, strokeNo = 0;
const strokes = []; // local copy for undo

$('palette').innerHTML = COLORS.map((c, i) => `<button style="background:${c}" data-c="${c}" class="${i ? '' : 'sel'}" aria-label="colour"></button>`).join('') +
  `<button class="eraser" data-c="${ERASER}" aria-label="eraser"></button>`;
$('palette').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  color = b.dataset.c;
  $('palette').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
});
document.querySelectorAll('.size').forEach((b) => b.addEventListener('click', () => {
  size = Number(b.dataset.size);
  document.querySelectorAll('.size').forEach((x) => x.classList.toggle('sel', x === b));
}));

/** Pointer position in canvas units (1000 x 750). */
function point(e) {
  const r = canvas.getBoundingClientRect();
  return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 750)];
}
canvas.addEventListener('pointerdown', (e) => {
  if (role !== 'draw') return;
  canvas.setPointerCapture(e.pointerId);
  stroke = { id: `${Date.now().toString(36)}${strokeNo++}`, c: color, w: color === ERASER ? size * 2.5 : size, p: point(e) };
  strokes.push(stroke);
  sent = 0;
  paint(stroke, 0);
});
canvas.addEventListener('pointermove', (e) => {
  if (!stroke) return;
  const [x, y] = point(e), p = stroke.p;
  if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 4) return; // skip tiny moves
  const from = p.length;
  p.push(x, y);
  paint(stroke, from);
});
const end = () => { if (stroke) { flush(); stroke = null; } };
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', end);

function paint(s, from) {
  g.strokeStyle = s.c; g.fillStyle = s.c; g.lineWidth = s.w; g.lineCap = 'round'; g.lineJoin = 'round';
  const p = s.p;
  if (p.length === 2) { g.beginPath(); g.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); g.fill(); return; }
  const a = Math.max(0, from - 2);
  g.beginPath(); g.moveTo(p[a], p[a + 1]);
  for (let i = a + 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
}
function repaint() { g.clearRect(0, 0, 1000, 750); for (const s of strokes) paint(s, 0); }

/** Send new points of the current stroke, ~20 times a second. */
function flush() {
  if (!stroke || sent >= stroke.p.length) return;
  ui.send({ t: 'stroke', id: stroke.id, c: stroke.c, w: stroke.w, p: stroke.p.slice(sent) });
  sent = stroke.p.length;
}
setInterval(flush, 50);

$('undo').addEventListener('click', () => { strokes.pop(); repaint(); ui.send({ t: 'undo' }); });
$('clear').addEventListener('click', () => { strokes.length = 0; repaint(); ui.send({ t: 'clear' }); });

// ---- Picking and guessing --------------------------------------------------------------------
$('pick').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  ui.send({ t: 'pick', i: Number(b.dataset.i) });
  buzz(20);
});
$('guess').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('guess-text').value.trim();
  if (!text) return;
  ui.send({ t: 'guess', text });
  $('mine').insertAdjacentHTML('afterbegin', `<li>${escapeHtml(text)}</li>`);
  while ($('mine').children.length > 5) $('mine').lastChild.remove();
  $('guess-text').value = '';
});
ui.on('notice', () => { $('mine').firstElementChild?.classList.add('close'); buzz(30); });

// ---- State from the TV ----------------------------------------------------------------------
ui.on('state', (m) => {
  const was = role;
  role = m.role;
  if (m.phase === 'lobby') { ui.overlay('Draw and guess!<small>Start when everyone has joined.</small>', { button: 'Start' }); return; }
  ui.hideOverlay();
  ui.info(`${m.score} pts`);
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  show('pick', role === 'pick');
  show('draw', role === 'draw');
  show('guess', role === 'guess');
  show('mine', role === 'guess' || role === 'got');
  const title = $('title'), sub = $('sub');
  title.style.color = '';
  if (role === 'pick') {
    title.textContent = 'Your turn to draw!'; sub.textContent = `Pick a word · ${m.time}s`;
    if (was !== 'pick') {
      $('pick').innerHTML = m.choices.map((w, i) => `<button data-i="${i}">${escapeHtml(w)}</button>`).join('');
      buzz([60, 40, 60]);
    }
  } else if (role === 'draw') {
    title.textContent = `Draw: ${m.word.toUpperCase()}`; sub.textContent = `${m.time}s left`;
    if (was !== 'draw') { strokes.length = 0; repaint(); }
  } else if (role === 'guess') {
    title.textContent = `${m.drawer} is drawing`; sub.textContent = `${m.blanks}   ${m.time}s`;
    if (was !== 'guess') { $('mine').innerHTML = ''; }
  } else if (role === 'got') {
    title.textContent = 'You got it!'; title.style.color = '#7dff6a'; sub.textContent = m.word.toUpperCase();
    if (was === 'guess') { $('mine').firstElementChild?.classList.add('right'); buzz([40, 40, 120]); }
  } else if (role === 'reveal') {
    title.textContent = 'The word was'; sub.textContent = m.word.toUpperCase();
  } else {
    title.textContent = `${m.drawer} is picking a word...`; sub.textContent = '';
  }
});
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
ui.connect();

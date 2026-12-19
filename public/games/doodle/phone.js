// Doodle Board phone: the screen is your pen. Everyone's strokes show here and on the TV.
import { PhoneShell, $, buzz } from '../kit/phone.js';
import { BW, BH, COLORS, SIZES, ERASER, paint, repaint, addPiece } from './board.js';

const ui = new PhoneShell({ orientation: 'landscape' });
const canvas = $('canvas');
const g = canvas.getContext('2d', { alpha: false });
let strokes = [];
let color = COLORS[0], size = SIZES[1];
let mine = null, sent = 0, n = 0, pointer = null;
let pending = [];   // board parts arriving for a late join

repaint(g, strokes);

// ---- Tools ---------------------------------------------------------------------------------
$('palette').innerHTML = COLORS.map((c, i) => `<button style="background:${c}" data-c="${c}" class="${i ? '' : 'sel'}" aria-label="colour ${c}"></button>`).join('') +
  `<button class="eraser" data-c="${ERASER}" aria-label="eraser">⌫</button>`;
$('palette').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  color = b.dataset.c;
  $('palette').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
});
$('sizes').innerHTML = SIZES.map((s, i) => {
  const dot = [5, 9, 15, 22][i];
  return `<button class="ghost${s === size ? ' sel' : ''}" data-s="${s}" aria-label="brush ${s}"><i style="width:${dot}px;height:${dot}px"></i></button>`;
}).join('');
$('sizes').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  size = Number(b.dataset.s);
  $('sizes').querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
});

$('undo').addEventListener('click', () => {
  if (!ui.me) return;
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].s === ui.me.slot) { strokes.splice(i, 1); repaint(g, strokes); break; }
  }
  ui.send({ t: 'undo' });
});

// Clear wipes everyone's drawing, so it asks for a second tap.
let armTimer = 0;
$('clear').addEventListener('click', () => {
  const b = $('clear');
  if (!b.classList.contains('armed')) {
    b.classList.add('armed'); b.textContent = 'Sure?';
    clearTimeout(armTimer);
    armTimer = setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Clear'; }, 3000);
    return;
  }
  clearTimeout(armTimer);
  b.classList.remove('armed'); b.textContent = 'Clear';
  strokes = []; repaint(g, strokes);
  ui.send({ t: 'clear' });
  buzz(30);
});

$('save').addEventListener('click', () => {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `doodle-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ui.notice('Saved to your phone');
  }, 'image/png');
});
$('games').addEventListener('click', () => ui.phone.exitToMenu());

// ---- Drawing -------------------------------------------------------------------------------
function point(e) {
  const r = canvas.getBoundingClientRect();
  const x = Math.round(((e.clientX - r.left) / r.width) * BW);
  const y = Math.round(((e.clientY - r.top) / r.height) * BH);
  return [Math.max(0, Math.min(BW, x)), Math.max(0, Math.min(BH, y))];
}
canvas.addEventListener('pointerdown', (e) => {
  if (pointer !== null || !ui.me) return; // one finger at a time
  pointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  const local = `${Date.now().toString(36).slice(-5)}${n++}`;
  mine = { local, id: `${ui.me.slot}.${local}`, s: ui.me.slot, c: color, w: color === ERASER ? Math.min(80, size * 2) : size, p: point(e) };
  strokes.push(mine);
  sent = 0;
  paint(g, mine, 0);
});
canvas.addEventListener('pointermove', (e) => {
  if (!mine || e.pointerId !== pointer) return;
  for (const ev of e.getCoalescedEvents?.() ?? [e]) {
    const [x, y] = point(ev), p = mine.p;
    if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 4) continue; // skip tiny moves
    const from = p.length;
    p.push(x, y);
    paint(g, mine, from);
  }
});
const end = (e) => { if (e.pointerId !== pointer) return; flush(); mine = null; pointer = null; };
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', end);

/** Send new points of the current stroke, 25 times a second. */
function flush() {
  if (!mine || sent >= mine.p.length) return;
  ui.send({ t: 'stroke', id: mine.local, c: mine.c, w: mine.w, p: mine.p.slice(sent) });
  sent = mine.p.length;
}
setInterval(flush, 40);

// ---- From the TV ---------------------------------------------------------------------------
ui.on('stroke', (m) => {
  if (ui.me && m.s === ui.me.slot) return;
  const { stroke, from } = addPiece(strokes, { id: m.id, s: m.s, c: m.c, w: m.w, p: m.p });
  paint(g, stroke, from);
});
ui.on('undo', (m) => {
  const i = strokes.findIndex((s) => s.id === m.id);
  if (i >= 0) { strokes.splice(i, 1); repaint(g, strokes); }
});
ui.on('clear', () => { strokes = []; repaint(g, strokes); });
ui.on('board', (m) => {
  if (m.part === 0) pending = [];
  pending.push(...(m.strokes || []));
  if (m.part !== m.of - 1) return;
  const next = [];
  for (const piece of pending) addPiece(next, piece, { overlap: true });
  pending = [];
  if (mine) next.push(mine); // keep a stroke that is being drawn right now
  strokes = next;
  repaint(g, strokes);
});
ui.on('me', (me) => $('games').classList.toggle('hidden', !me.host));
ui.connect();

// Shared TV-side kit for the hub's party games: a 1920x1080 neon canvas,
// cheap glow sprites, particles, synthesized sounds and small DOM helpers.
// Everything here is plain Canvas 2D and Web Audio, so it stays light on TV hardware.
// Not a game: it has no game.json and is not listed in games/index.json.

export const W = 1920, H = 1080;
export const NEON = {
  bg: '#05070f', panel: '#0b0f1a', text: '#e8ecff', muted: '#8a93b8',
  cyan: '#39f0ff', pink: '#ff4fd8', yellow: '#ffd23f', green: '#7dff6a', orange: '#ff8a3d', red: '#ff4f6a',
};

const params = new URLSearchParams(location.search);

/**
 * Size a canvas to a fixed 1920x1080 world (720p with ?low for slow TVs).
 * Draw in world units; the returned ctx is already scaled.
 */
export function createStage(canvas, { low = params.has('low') } = {}) {
  const scale = low ? 2 / 3 : 1;
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { ctx, scale };
}

/** Run fn(dt) every frame with dt in seconds, capped so a hiccup never teleports things. */
export function loop(fn) {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    fn(dt, now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---- Glow -------------------------------------------------------------------

const glowCache = new Map();

/** A soft radial glow, drawn once per color and size and reused (shadowBlur is slow on TVs). */
export function glowSprite(color, r) {
  const key = color + r;
  let c = glowCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = r * 2;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, withAlpha(color, 0.55));
  grad.addColorStop(0.4, withAlpha(color, 0.18));
  grad.addColorStop(1, withAlpha(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, r * 2, r * 2);
  glowCache.set(key, c);
  return c;
}

/** Additive glow under a shape at (x, y). */
export function glow(ctx, x, y, color, r) {
  const s = glowSprite(color, Math.round(r));
  const op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(s, x - s.width / 2, y - s.height / 2);
  ctx.globalCompositeOperation = op;
}

/** '#rrggbb' + alpha -> 'rgba(...)'. */
export function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Neon line: a wide faint stroke under a thin bright one. Call after building a path. */
export function neonStroke(ctx, color, width = 3) {
  ctx.strokeStyle = withAlpha(color, 0.25);
  ctx.lineWidth = width * 4;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Dark gradient backdrop with a faint grid, drawn once to an offscreen canvas. */
export function backdrop({ tint = NEON.cyan, grid = 80 } = {}) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(W / 2, H * 0.45, 100, W / 2, H / 2, W * 0.7);
  grad.addColorStop(0, '#141a33');
  grad.addColorStop(1, NEON.bg);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  if (grid) {
    g.strokeStyle = withAlpha(tint, 0.05);
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= W; x += grid) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += grid) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();
  }
  return c;
}

// ---- Particles -----------------------------------------------------------------

export class Particles {
  constructor(max = 400) { this.max = max; this.list = []; this.rings = []; }

  burst(x, y, color, n = 12, speed = 300, life = 0.5) {
    for (let i = 0; i < n && this.list.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: 2 + Math.random() * 3 });
    }
  }

  ring(x, y, color, max = 120, life = 0.4) { this.rings.push({ x, y, color, r: 4, max, life, t: 0 }); }

  update(dt) {
    for (const p of this.list) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 2.5 * dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.life);
  }

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    for (const r of this.rings) {
      const k = r.t / r.life;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + (r.max - r.r) * easeOut(k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export const easeOut = (k) => 1 - (1 - k) * (1 - k);
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---- Sound -----------------------------------------------------------------------
// Synthesized blips, so games ship no audio files.

let audio = null;

export function unlockAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
  }
  if (audio.state === 'suspended') audio.resume();
}
addEventListener('keydown', unlockAudio);
addEventListener('pointerdown', unlockAudio);

/** One tone: freq in Hz, optional slide to `to` Hz. */
export function tone(freq, { dur = 0.12, type = 'square', vol = 0.12, to = null, delay = 0 } = {}) {
  if (!audio) unlockAudio();
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime + delay;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Short noise burst for hits and crashes. */
export function noise({ dur = 0.15, vol = 0.15, delay = 0 } = {}) {
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime + delay;
  const buf = audio.createBuffer(1, Math.ceil(audio.sampleRate * dur), audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = audio.createBufferSource(), g = audio.createGain();
  s.buffer = buf;
  g.gain.value = vol;
  s.connect(g).connect(audio.destination);
  s.start(t);
}

export const sfx = {
  tick: () => tone(660, { dur: 0.08, vol: 0.08 }),
  go: () => tone(880, { dur: 0.3, vol: 0.1, to: 1320 }),
  good: () => { tone(660, { dur: 0.1, vol: 0.08 }); tone(990, { dur: 0.15, vol: 0.08, delay: 0.08 }); },
  bad: () => tone(300, { dur: 0.3, vol: 0.1, to: 120, type: 'sawtooth' }),
  hit: () => noise({ dur: 0.12, vol: 0.18 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { dur: 0.25, vol: 0.09, delay: i * 0.12 })),
  roll: () => { for (let i = 0; i < 6; i++) tone(300 + Math.random() * 400, { dur: 0.04, vol: 0.05, delay: i * 0.06, type: 'triangle' }); },
  step: () => tone(520, { dur: 0.06, vol: 0.06, type: 'triangle' }),
};

// ---- DOM helpers -------------------------------------------------------------------

export const $ = (id) => document.getElementById(id);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** OK / Enter on a TV remote (Android TV sends keyCode 23 for the D-pad centre). */
export const isOk = (e) => e.key === 'Enter' || e.key === ' ' || e.keyCode === 23;

/** Small join/leave notices at the bottom of the TV. Needs an element with id="toasts". */
export function toast(text, color = NEON.text) {
  const box = $('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<i style="background:${color};box-shadow:0 0 10px ${color}"></i>${escapeHtml(text)}`;
  box.prepend(el);
  while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => el.classList.add('out'), 3500);
  setTimeout(() => el.remove(), 4000);
}

/**
 * Results card. rows: [{ name, color, cells: [..], first?, note? }], columns: header labels.
 * Needs the markup from kit/tv.css: #results with #winner, #board, #results-hint.
 */
export function showResults({ title, color = NEON.text, columns = [], rows = [], hint = '' }) {
  $('winner').textContent = title;
  $('winner').style.color = color;
  $('board').innerHTML = `<tr><th></th><th></th>${columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>` +
    rows.map((r, i) => `<tr class="${r.first ? 'first' : ''}${r.gone ? ' gone' : ''}">
      <td class="rank">${i + 1}</td>
      <td>${badge(r.name, r.color)}${escapeHtml(r.name)}${r.gone ? ' <small>(left)</small>' : ''}</td>
      ${r.cells.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  $('results-hint').innerHTML = hint || 'Press <b>Play again</b> on a phone, or OK on the remote. Back twice for the games menu.';
  $('results').classList.remove('hidden');
}
export function hideResults() { $('results')?.classList.add('hidden'); }

/** Glossy round badge with a player's initial. */
const badge = (name, color) => `<span class="avatar" style="--c:${color}">${escapeHtml(([...String(name).trim()][0] || '?').toUpperCase())}</span>`;

/** Player chips (name + color) for a lobby panel. */
export function rosterHtml(players, { max = 8, empty = 'Open slot', note = () => '' } = {}) {
  const list = [...players.values()].sort((a, b) => a.slot - b.slot);
  const items = list.map((p) => `<li class="${p.connected === false ? 'lost' : ''}">${badge(p.name, p.color)}<span class="name">${escapeHtml(p.name)}</span>${note(p)}</li>`);
  for (let i = list.length; i < max; i++) items.push(`<li class="empty"><span class="dot"></span><span class="name">${empty}</span></li>`);
  return items.join('');
}

/**
 * Add the shared TV overlays to the page: a lobby card (title, how to play,
 * players), the results card and the toast area. Style comes from kit/tv.css.
 */
export function mountTvChrome({ title, color = NEON.cyan, how = [], side = false }) {
  document.title = title;
  document.documentElement.style.setProperty('--game', color);
  document.body.insertAdjacentHTML('beforeend', `
    <aside id="lobby" class="panel${side ? ' side' : ''}">
      <h1>${escapeHtml(title)}</h1>
      <ul class="how">${how.map((h) => `<li>${h}</li>`).join('')}</ul>
      <ul id="roster"></ul>
      <p class="hint" id="lobby-hint"></p>
    </aside>
    <section id="results" class="panel hidden">
      <svg id="trophy" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="tg" x1="0" x2="1"><stop offset="0" stop-color="#b86a10"/><stop offset=".3" stop-color="#ffe9a0"/><stop offset=".55" stop-color="#ffc53d"/><stop offset="1" stop-color="#a9590b"/></linearGradient></defs><path fill="none" stroke="url(#tg)" stroke-width="4" d="M18 12H9c0 10 4 16 12 17M46 12h9c0 10-4 16-12 17"/><path fill="url(#tg)" d="M16 6h32v12c0 12-6 20-13 22v7h-6v-7C22 38 16 30 16 18z"/><rect x="21" y="46" width="22" height="5" rx="2" fill="url(#tg)"/><rect x="17" y="51" width="30" height="8" rx="2.5" fill="#3a2350"/><path fill="#fff" opacity=".85" d="M32 13l2.4 5 5.4.7-4 3.7 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.7 5.4-.7z"/></svg>
      <h2 id="winner"></h2>
      <table id="board"></table>
      <p class="hint" id="results-hint"></p>
    </section>
    <div id="toasts"></div>`);
}

/** Show or hide the lobby card and fill in its player list and hint. */
export function renderLobby(show, players, { max = 8, hint = '', note } = {}) {
  $('lobby').classList.toggle('hidden', !show);
  if (!show) return;
  $('roster').innerHTML = rosterHtml(players, { max, note });
  $('lobby-hint').innerHTML = hint;
}

// ---- Dice on the TV ------------------------------------------------------------------

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** A neon die centred at (x, y). `spin` (0..1) tilts and blurs it while rolling. */
export function drawDie(ctx, x, y, size, n, color = NEON.text, spin = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (spin) ctx.rotate(spin * Math.PI * 2);
  glow(ctx, 0, 0, color, size * 1.1);
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
  ctx.fillStyle = '#121a33';
  ctx.fill();
  ctx.lineWidth = Math.max(3, size * 0.04);
  ctx.strokeStyle = color;
  ctx.stroke();
  const step = size * 0.28, r = size * 0.085;
  ctx.fillStyle = color;
  for (const i of PIPS[n] || []) {
    const cx = ((i % 3) - 1) * step, cy = (Math.floor(i / 3) - 1) * step;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/**
 * Turn order for board games: who's up, and a timer that auto-plays for
 * players who wander off so the game never stalls.
 */
export class Turns {
  constructor({ limit = 25 } = {}) { this.order = []; this.i = 0; this.limit = limit; this.left = limit; }
  get current() { return this.order[this.i] ?? null; }
  add(slot) { if (!this.order.includes(slot)) this.order.push(slot); }
  /** Remove a player; returns true if it was their turn. */
  remove(slot) {
    const k = this.order.indexOf(slot);
    if (k === -1) return false;
    const wasCurrent = k === this.i;
    this.order.splice(k, 1);
    if (k < this.i) this.i--;
    if (this.i >= this.order.length) this.i = 0;
    return wasCurrent;
  }
  next() { this.i = this.order.length ? (this.i + 1) % this.order.length : 0; this.left = this.limit; return this.current; }
  reset(order) { this.order = [...order]; this.i = 0; this.left = this.limit; }
  /** Count down; returns true once when the time runs out. */
  tick(dt) { const before = this.left; this.left -= dt; return before > 0 && this.left <= 0; }
}

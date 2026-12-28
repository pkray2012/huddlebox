// TV hub: the screen the app opens on.
//
// It owns the connection to the local server and the room: who is playing,
// their colors, who the host is, and each phone's lag. It shows the games menu,
// and runs the chosen game in an iframe. Players stay joined between games.
//
// Messages on the wire (all JSON with a type `t`):
//   phone -> TV:  ping, lag, pick {id}, menu, g {m}   (g wraps a game's own message)
//   TV -> phone:  pong, you, lobby, sel, launch, up (the game is on screen), g {m}

import { APP_NAME } from '/config.js';
import { noGraphicsChip } from '/games/kit/gpu.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#39f0ff', '#ff4fd8', '#ffd23f', '#7dff6a', '#ff8a3d', '#a77bff', '#ff4f6a', '#f2f5ff'];
const COLUMNS = 4; // cards per row in the menu (keep in sync with #cards in shell.css)
const LOST_GRACE = 30000; // ms a dropped phone has to come back before its slot is freed

document.title = APP_NAME;
$('app-name').textContent = APP_NAME;

/** slot -> { slot, name, color, lag, connected, order } */
const players = new Map();
let maxPlayers = 8;
let joinCount = 0;
let hostSlot = -1;

/** Game manifests from /games/<id>/game.json, in menu order. */
let games = [];
let selected = 0;
/** The game that is running, or null in the menu. */
let current = null;
let frameReady = false;
let joinUrl = '';

// ---- Server connection --------------------------------------------------------

let ws = null;

function connect() {
  ws = new WebSocket(`ws://${location.host}/?role=tv`);
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handle(msg);
  };
  ws.onclose = (e) => {
    if (e.code === 4000) { showNotice('The hub was opened on another screen'); return; }
    setTimeout(connect, 1000);
  };
}

function wire(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); }
const toPhone = (slot, msg) => wire({ ...msg, to: slot });
const toAll = (msg) => wire(msg);

function handle(msg) {
  const { slot } = msg;
  switch (msg.t) {
    case 'config':
      maxPlayers = msg.maxPlayers;
      renderPlayers();
      return;
    case 'join': return onJoin(slot, msg.name);
    case 'leave': return onLeave(slot, msg.reason);
  }
  if (!players.has(slot)) return;
  switch (msg.t) {
    case 'ping': toPhone(slot, { t: 'pong', id: msg.id }); break;
    case 'lag': {
      const p = players.get(slot);
      p.lag = Number(msg.ms) || 0;
      toGame({ hub: 'lag', slot, ms: p.lag });
      renderPlayers();
      break;
    }
    case 'pick': if (slot === hostSlot && !current) launch(msg.id); break;
    case 'menu': if (slot === hostSlot && current) toMenu(); break;
    case 'g': if (msg.m && typeof msg.m === 'object') toGame({ hub: 'msg', slot, msg: msg.m }); break;
  }
}

function onJoin(slot, name) {
  const again = players.get(slot);
  const p = again || { slot, color: COLORS[slot % COLORS.length], lag: null, order: joinCount++ };
  p.name = name;
  p.connected = true;
  p.lostAt = 0;
  players.set(slot, p);
  updateHost();
  sendYou(p);
  if (current) toPhone(slot, launchMsg(current));
  else toPhone(slot, lobbyMsg());
  toGame({ hub: 'join', player: publicPlayer(p) });
  if (!current) toast(again ? `${p.name} is back` : `${p.name} joined`, p.color);
  renderPlayers();
}

function onLeave(slot, reason) {
  const p = players.get(slot);
  if (!p) return;
  if (reason === 'lost') {
    // Phone dropped (screen locked, Wi-Fi blip). The game decides how long to wait.
    p.connected = false;
    p.lostAt = performance.now();
    toGame({ hub: 'lost', slot });
  } else {
    players.delete(slot);
    toGame({ hub: 'leave', slot, reason });
    updateHost();
    if (!current) toast(`${p.name} left`, p.color);
  }
  renderPlayers();
}

const publicPlayer = (p) => ({ slot: p.slot, name: p.name, color: p.color, lag: p.lag });

function sendYou(p) {
  toPhone(p.slot, { t: 'you', slot: p.slot, name: p.name, color: p.color, host: p.slot === hostSlot, app: APP_NAME });
}

/** The host is whoever joined first and is still here. They pick games from their phone. */
function updateHost() {
  let next = -1, best = Infinity;
  for (const p of players.values()) if (p.order < best) { best = p.order; next = p.slot; }
  if (next === hostSlot) return;
  const old = players.get(hostSlot);
  hostSlot = next;
  if (old) sendYou(old);
  const now = players.get(hostSlot);
  if (now) sendYou(now);
  renderMenuHint();
}

// ---- Games library --------------------------------------------------------------

async function loadGames() {
  const ids = await fetch('/games/index.json').then((r) => r.json());
  const list = await Promise.all(ids.map(async (id) => {
    try {
      const m = await fetch(`/games/${id}/game.json`).then((r) => r.json());
      return { minPlayers: 1, maxPlayers: 8, color: '#39f0ff', tv: 'tv.html', phone: 'phone.html', ...m, id };
    } catch { return null; } // a broken game folder shouldn't take the menu down
  }));
  games = list.filter(Boolean);
  buildCards();
  renderCards();
  for (const g of games) queueArt(() => paintCover(g));
  toAll(lobbyMsg());
}

const gameById = (id) => games.find((g) => g.id === id);

function lobbyMsg() {
  return {
    t: 'lobby',
    selected: games[selected]?.id,
    games: games.map((g) => ({
      id: g.id, title: g.title, tagline: g.tagline, color: g.color,
      minPlayers: g.minPlayers, maxPlayers: g.maxPlayers,
      card: g.card ? `/games/${g.id}/${g.card}` : null,
    })),
  };
}

function launchMsg(game) {
  return {
    t: 'launch', id: game.id, url: `/games/${game.id}/${game.phone}`, orientation: game.orientation || 'any',
    title: game.title, color: game.color, loading,
  };
}

function canStart(g) { return players.size >= g.minPlayers; }

function launch(id) {
  const g = gameById(id);
  if (!g || current) return;
  if (!canStart(g)) {
    showNotice(`${g.title} needs ${g.minPlayers}+ players. Scan the QR code to join.`, 3000);
    return;
  }
  current = g;
  frameReady = false;
  showLoader(g);
  hideNotice();
  toAll(launchMsg(g));
  // Building a game keeps this page busy for a moment, so let the loader fade in over the menu first.
  requestAnimationFrame(() => setTimeout(() => {
    if (current !== g) return;
    $('menu').classList.add('hidden');
    const frame = $('game');
    frame.src = `/games/${g.id}/${g.tv}${location.search}`;
    frame.classList.remove('hidden');
  }, 230));
}

// ---- Loading screen -----------------------------------------------------------------

const LOAD_LIMIT = 120000; // ms before giving up on a game that never shows a picture
let loading = false, loadTimer = 0;

function showLoader(g) {
  loading = true;
  const el = $('loader');
  el.style.setProperty('--c', g.color);
  $('l-title').textContent = g.title;
  $('l-tagline').textContent = g.tagline || '';
  $('l-cover').src = g.cover || g.card ? `/games/${g.id}/${encodeURI(g.cover || g.card)}` : '';
  // Without a graphics chip, moving dots would take the processor time the game needs to load.
  el.classList.toggle('still', noGraphicsChip());
  el.classList.remove('hidden', 'done');
  clearTimeout(loadTimer);
  loadTimer = setTimeout(() => {
    toMenu();
    showNotice(`${g.title} couldn't start. Please try again.`, 6000);
  }, LOAD_LIMIT);
}

/** The game has drawn its first picture: fade the loader out, here and on the phones. */
function gameShown() {
  if (!loading) return;
  loading = false;
  clearTimeout(loadTimer);
  $('loader').classList.add('done');
  loadTimer = setTimeout(hideLoader, 400);
  toAll({ t: 'up' });
}

function hideLoader() {
  loading = false;
  clearTimeout(loadTimer);
  $('loader').classList.add('hidden');
  $('l-cover').removeAttribute('src');
}

function toMenu() {
  if (!current) return;
  current = null;
  frameReady = false;
  resumeArt?.();
  // The menu fades in over the last picture of the game. Closing the game takes a moment, so that comes after.
  $('menu').classList.add('back');
  $('menu').classList.remove('hidden');
  setTimeout(() => {
    $('menu').classList.remove('back');
    if (current) return; // already starting the next one
    $('game').classList.add('hidden');
    $('game').src = 'about:blank';
  }, 260);
  hideLoader();
  backUntil = 0;
  hideNotice();
  renderCards();
  renderPlayers();
  toAll(lobbyMsg());
  window.focus();
}

function toGame(data) {
  if (!current || !frameReady) return;
  $('game').contentWindow?.postMessage(data, location.origin);
}

// Messages from the running game (see /sdk/tv.js).
addEventListener('message', (e) => {
  const frame = $('game');
  if (!current || e.source !== frame.contentWindow || !e.data || typeof e.data.hub !== 'string') return;
  const d = e.data;
  switch (d.hub) {
    case 'ready':
      frameReady = true;
      frame.contentWindow.postMessage({
        hub: 'init', maxPlayers, joinUrl,
        players: [...players.values()].filter((p) => p.connected).map(publicPlayer),
      }, location.origin);
      frame.focus();
      frame.contentWindow.focus();
      break;
    case 'shown': gameShown(); break;
    case 'send': {
      if (!d.msg || typeof d.msg !== 'object') return;
      const out = { t: 'g', m: d.msg };
      if (typeof d.to === 'number') toPhone(d.to, out); else toAll(out);
      break;
    }
    case 'kick': kick(d.slot, d.reason); break;
    case 'menu': toMenu(); break;
    case 'back': back(); break;
  }
});

function kick(slot, reason) {
  if (!players.has(slot)) return;
  wire({ t: 'kick', slot, reason });
  players.delete(slot);
  updateHost();
  renderPlayers();
}

// Free the slot of a phone that dropped and didn't come back.
setInterval(() => {
  for (const p of [...players.values()]) {
    if (!p.connected && performance.now() - p.lostAt > LOST_GRACE) {
      toGame({ hub: 'leave', slot: p.slot, reason: 'timeout' });
      if (!current) toast(`${p.name} was disconnected`, p.color);
      kick(p.slot, 'timeout');
    }
  }
}, 1000);

// ---- TV remote --------------------------------------------------------------------

const BACK_WINDOW = 4000; // ms to press Back a second time
let backUntil = 0;

/**
 * Back on the remote. In a game: press twice to return to the menu.
 * Returns false in the menu, so the Android app can close.
 */
function back() {
  if (!current) return false;
  if (performance.now() < backUntil) { toMenu(); return true; }
  backUntil = performance.now() + BACK_WINDOW;
  showNotice('Press Back again for the games menu', BACK_WINDOW);
  // Count from when the hint is on screen, so a slow TV gives the same time to react.
  requestAnimationFrame(() => setTimeout(() => {
    if (!backUntil) return;
    backUntil = performance.now() + BACK_WINDOW;
    showNotice('Press Back again for the games menu', BACK_WINDOW);
  }));
  return true;
}
window.hubBack = back; // called by the Android app

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); back(); return; }
  if (current || !games.length) return;
  const n = games.length;
  let next;
  if (e.key === 'ArrowRight') next = Math.min(n - 1, selected + 1);
  else if (e.key === 'ArrowLeft') next = Math.max(0, selected - 1);
  else if (e.key === 'ArrowDown') next = Math.min(n - 1, selected + COLUMNS);
  else if (e.key === 'ArrowUp') next = Math.max(0, selected - COLUMNS);
  else if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 23) { e.preventDefault(); launch(games[selected].id); return; }
  else return;
  e.preventDefault();
  if (next !== selected) select(next);
});

function select(i) {
  selected = i;
  renderCards();
  $('cards').children[i].scrollIntoView({ block: 'nearest' }); // long libraries scroll
  toAll({ t: 'sel', id: games[selected].id });
}

// ---- Rendering --------------------------------------------------------------------

/** Cards are built once per library; after that only classes change, so images never reload. */
function buildCards() {
  const html = games.map((g) => `<div class="card" style="--c:${g.color}" role="option">
    ${g.card ? '<img alt="">' : ''}
    <div class="label">${escapeHtml(g.title)}</div><span class="need hidden">${g.minPlayers}+ players</span></div>`);
  // Fill the last row so the library doesn't look cut off.
  for (let i = games.length; i % COLUMNS; i++) html.push('<div class="card soon">More games coming soon</div>');
  $('cards').innerHTML = html.join('');
  games.forEach((g, i) => {
    if (!g.card) return;
    const el = $('cards').children[i].querySelector('img');
    queueArt(async () => { el.src = await cardArt(await picture(g, g.card), el); });
  });
}

/** Sets an element's HTML only when it changed: phones report their lag every two seconds, and that mustn't redraw the menu. */
const lastHtml = new WeakMap();
function put(el, html) {
  if (lastHtml.get(el) === html) return false;
  lastHtml.set(el, html);
  el.innerHTML = html;
  return true;
}

function renderCards() {
  const cards = $('cards').children;
  games.forEach((g, i) => {
    const ready = canStart(g), sel = i === selected;
    cards[i].classList.toggle('sel', sel);
    cards[i].classList.toggle('disabled', !ready);
    cards[i].setAttribute('aria-selected', sel);
    cards[i].querySelector('.need').classList.toggle('hidden', ready);
  });

  const g = games[selected];
  if (!g) return;
  $('details').style.setProperty('--c', g.color);
  $('d-title').textContent = g.title;
  $('d-tagline').textContent = g.tagline || '';
  const range = g.minPlayers === g.maxPlayers ? `${g.maxPlayers}` : `${g.minPlayers}-${g.maxPlayers}`;
  const missing = g.minPlayers - players.size;
  put($('d-meta'), `<span>${range} players</span>` + (canStart(g) ? '<span class="play">Ready to play</span>' : `<span class="warn">Needs ${missing} more</span>`));
  showCover(g);
  renderMenuHint();
}

// Rounded corners, fades and edge lines are painted into the pictures once, when they load.
// Doing it with CSS means clipping on every frame, which is slow on small TV chips and
// freezes the Android TV emulator.
//
// Painting takes a slow TV up to half a second a picture, so it is never done on a button
// press: all of it is prepared one by one when the menu opens, and moving around only swaps pictures.

const artQueue = [];
let artBusy = false;
/** Runs jobs one at a time, with room between them for the remote. `first` jumps the queue. */
function queueArt(job, first = false) {
  if (first) artQueue.unshift(job); else artQueue.push(job);
  if (!artBusy) { artBusy = true; nextArt(); }
}
async function nextArt() {
  const job = artQueue.shift();
  if (!job) { artBusy = false; return; }
  try { await job(); } catch { /* a broken picture shouldn't stop the others */ }
  if (current) await new Promise((r) => { resumeArt = r; }); // a game needs the whole processor
  setTimeout(nextArt, 30);
}
let resumeArt = null;

/** A game's picture, unpacked without holding up the page. */
async function picture(g, file) {
  const blob = await fetch(`/games/${g.id}/${encodeURI(file)}`).then((r) => r.blob());
  return createImageBitmap(blob);
}
const saveArt = (canvas) => new Promise((done, fail) => {
  canvas.toBlob((b) => (b ? done(URL.createObjectURL(b)) : fail(new Error('no picture'))), 'image/webp', 0.9);
});

/** Fits `img` to the size `el` has on screen, lets `finish` paint over it, and returns its address. */
function artOf(img, el, fallback, finish) {
  const k = Math.min(3, devicePixelRatio || 1);
  const w = Math.round((el.clientWidth || fallback[0]) * k), h = Math.round((el.clientHeight || fallback[1]) * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const z = Math.max(w / img.width, h / img.height);
  ctx.drawImage(img, (w - img.width * z) / 2, (h - img.height * z) / 2, img.width * z, img.height * z);
  finish(ctx, w, h, k);
  return saveArt(c);
}
const vw = (n) => innerWidth * n / 100;
const fade = (ctx, box, ...stops) => {
  const f = ctx.createLinearGradient(...box);
  for (const [at, color] of stops) f.addColorStop(at, color);
  return f;
};
/** Path of a box with rounded corners: left radius, right radius. */
function roundBox(ctx, x, y, w, h, left, right) {
  ctx.beginPath();
  ctx.moveTo(x + left, y);
  ctx.arcTo(x + w, y, x + w, y + h, right);
  ctx.arcTo(x + w, y + h, x, y + h, right);
  ctx.arcTo(x, y + h, x, y, left);
  ctx.arcTo(x, y, x + w, y, left);
  ctx.closePath();
}

const cardArt = (img, el) => artOf(img, el, [vw(16), vw(9)], (ctx, w, h, k) => {
  const radius = vw(1.2) * k;
  ctx.fillStyle = fade(ctx, [0, h * .5, 0, h], [0, 'rgba(18, 8, 44, 0)'], [1, 'rgba(18, 8, 44, .92)']);
  ctx.fillRect(0, h * .5, w, h * .5);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = '#000';
  roundBox(ctx, 0, 0, w, h, radius, radius);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(255, 255, 255, .22)';
  ctx.lineWidth = k;
  roundBox(ctx, k / 2, k / 2, w - k, h - k, radius - k / 2, radius - k / 2);
  ctx.stroke();
});

/** The banner picture melts into the panel on its left side. */
const coverArt = (img, el) => artOf(img, el, [vw(50), vw(17)], (ctx, w, h, k) => {
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade(ctx, [0, 0, w, 0], [.02, 'rgba(0, 0, 0, 0)'], [.22, 'rgba(0, 0, 0, .18)'], [.62, '#000']);
  roundBox(ctx, 0, 0, w, h, 0, vw(2) * k - k);
  ctx.fill();
});

/** A picture's colors as a tiny image. Drawn in memory, so the menu needs no graphics-chip canvas. */
function glowOf(img) {
  const small = (src, w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return c;
  };
  // Enlarged in steps: stretching a tiny image over a whole TV shows blocks.
  return saveArt(small(small(small(img, 6, 4), 48, 27), 384, 216));
}

/** game id -> { cover, glow } picture addresses, once painted */
const covers = new Map();
async function paintCover(g) {
  const file = g.cover || g.card;
  if (covers.has(g.id) || !file) return;
  const img = await picture(g, file);
  covers.set(g.id, { cover: await coverArt(img, $('d-cover')), glow: await glowOf(img) });
  img.close();
  if (games[selected] === g) showCover(g);
}

let shownCover = null;
/** Puts the selected game's art in the banner and its colors behind the whole menu. */
function showCover(g) {
  if (shownCover === g.id) return;
  const art = covers.get(g.id);
  if (!art) { queueArt(() => paintCover(g), true); return; } // shows itself when it's done
  shownCover = g.id;
  crossfade($('d-cover'), art.cover, () => shownCover === g.id);
  crossfade($('glow'), art.glow, () => shownCover === g.id);
}

/** Fades from the picture in `box` to the one at `src`, unless the selection has moved on (`still`) before it is ready. */
async function crossfade(box, src, still) {
  const now = box.querySelector('.on'), next = [...box.children].find((el) => el !== now);
  next.src = src;
  try { await next.decode(); } catch { return; } // also ends here when a newer picture replaced this one
  if (!still()) return;
  now?.classList.remove('on');
  next.classList.add('on');
}

function renderMenuHint() {
  const host = players.get(hostSlot);
  put($('menu-hint'), host
    ? `Press <b class="key">OK</b> to play, or <b style="color:${host.color}">${escapeHtml(host.name)}</b> picks on their phone`
    : 'Scan the QR code to join, then press <b class="key">OK</b> to play');
}

const CROWN = '<svg class="host" viewBox="0 0 24 24" fill="currentColor"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z"/></svg>';

let shownPlayers = -1;
function renderPlayers() {
  const items = [];
  for (let slot = 0; slot < maxPlayers; slot++) {
    const p = players.get(slot);
    if (!p) { items.push('<li class="empty"><span class="face">+</span><span class="who"><span class="name">Join in</span></span></li>'); continue; }
    const lag = p.lag == null ? '' : `<span class="lag ${p.lag < 60 ? 'good' : p.lag < 120 ? 'ok' : 'bad'}">${p.lag} ms</span>`;
    const face = escapeHtml([...p.name][0]?.toUpperCase() || '?');
    items.push(`<li class="${p.connected ? '' : 'lost'}" style="--p:${p.color}"><span class="face">${face}${slot === hostSlot ? CROWN : ''}</span><span class="who"><span class="name">${escapeHtml(p.name)}</span>${lag}</span></li>`);
  }
  const joined = players.size !== shownPlayers;
  shownPlayers = players.size;
  put($('players'), items.join(''));
  if (!current && joined) renderCards();
}

let noticeTimer = 0;
function showNotice(text, ms = 0) {
  $('notice').textContent = text;
  $('notice').classList.remove('hidden');
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(hideNotice, ms);
}
function hideNotice() { $('notice').classList.add('hidden'); }

function toast(text, color = '#e8ecff') {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<i style="background:${color}"></i>${escapeHtml(text)}`;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.classList.add('out'), 3500);
  setTimeout(() => el.remove(), 4000);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---- Start ------------------------------------------------------------------------

fetch('/join.json').then((r) => r.json()).then((j) => { joinUrl = j.url; $('join-url').textContent = j.url; });
renderPlayers();
loadGames().catch(() => showNotice('Could not load the games list'));
connect();

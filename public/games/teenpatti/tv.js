// Teen Patti, TV side: the table everyone watches.
// The TV owns the deck, the rules and every chip (see rules.js). Phones show each
// player's own cards and buttons. Chips are virtual; there is no real money.

import { Hub } from '/sdk/tv.js';
import { createStage, loop, Particles, tone, noise, sfx, withAlpha, easeOut, lerp, clamp, isOk, escapeHtml, toast, $ } from '../kit/tv.js';
import { Table, sanitize, limits, DEFAULTS, OPTIONS } from './rules.js';
import { cardImage, backImage, chipImage, fmt, GOLD, GOLD_DEEP, IVORY, CHIP_COLORS } from './cards.js';

const W = 1920, H = 1080;
const CX = 960, CY = 500;              // table centre
const RX = 650, RY = 300;              // felt ellipse
const SIDESHOW_SECS = 15;
const NEXT_HAND_SECS = 7;
const AWAY_SECS = 10;                  // a dropped phone gets this long on its turn
const SERIF = 'Georgia, "Noto Serif", "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const CW = 92, CH = 128;               // TV card size

const { ctx } = createStage($('stage'));
const fx = new Particles(500);
const hub = new Hub();

let mode = 'setup';                    // setup | table | final
let settings = sanitize(DEFAULTS);
let table = null;
let layout = [];                       // slots in seat order, as drawn
const view = new Map();                // slot -> { x, y, cx, cy, dealt, flash, win }
let anims = [];
let reveal = {};                       // slot -> { cards, name, t }
let potShown = 0;
let turnLeft = 0, turnTotal = 0, turnSlot = null;
let askLeft = 0;
let nextIn = 0;
let caller = { text: '', color: IVORY, t: 0 };
let banner = null;                     // { title, sub, color, t }
let roomImg = drawRoom();
let quietJoins = true;

// ---- Static art ------------------------------------------------------------------------

function drawRoom() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // Velvet wall.
  const bg = g.createRadialGradient(CX, CY, 200, CX, CY, 1200);
  bg.addColorStop(0, '#4a0f26'); bg.addColorStop(0.55, '#24060f'); bg.addColorStop(1, '#0c0307');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // Damask diamonds.
  g.strokeStyle = 'rgba(245,196,81,.045)'; g.lineWidth = 1.5;
  for (let y = -60; y < H + 60; y += 90) {
    for (let x = (y / 90) % 2 ? 45 : 0; x < W + 90; x += 90) {
      g.beginPath(); g.moveTo(x, y - 30); g.lineTo(x + 22, y); g.lineTo(x, y + 30); g.lineTo(x - 22, y); g.closePath(); g.stroke();
    }
  }
  // Floor shadow under the table.
  g.save();
  g.filter = 'blur(30px)';
  g.beginPath(); g.ellipse(CX, CY + 40, RX + 90, RY + 80, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,.65)'; g.fill();
  g.restore();
  // Rail: dark wood with gold inlay.
  g.beginPath(); g.ellipse(CX, CY, RX + 58, RY + 58, 0, 0, Math.PI * 2);
  const rail = g.createLinearGradient(0, CY - RY - 60, 0, CY + RY + 60);
  rail.addColorStop(0, '#5b2a17'); rail.addColorStop(0.5, '#2c120a'); rail.addColorStop(1, '#4a2112');
  g.fillStyle = rail; g.fill();
  g.lineWidth = 3; g.strokeStyle = GOLD_DEEP; g.stroke();
  g.beginPath(); g.ellipse(CX, CY, RX + 30, RY + 30, 0, 0, Math.PI * 2);
  g.lineWidth = 2; g.strokeStyle = 'rgba(245,196,81,.7)'; g.stroke();
  g.beginPath(); g.ellipse(CX, CY, RX + 8, RY + 8, 0, 0, Math.PI * 2);
  g.lineWidth = 6; g.strokeStyle = '#1a0a05'; g.stroke();
  // Felt.
  g.beginPath(); g.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2);
  const felt = g.createRadialGradient(CX, CY - 60, 40, CX, CY, RX);
  felt.addColorStop(0, '#1d8a5c'); felt.addColorStop(0.6, '#0f5c3d'); felt.addColorStop(1, '#073523');
  g.fillStyle = felt; g.fill();
  // Felt grain.
  g.save(); g.clip();
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.018)' : 'rgba(0,0,0,.03)';
    g.fillRect(CX - RX + Math.random() * RX * 2, CY - RY + Math.random() * RY * 2, 2, 2);
  }
  g.restore();
  // Inner betting line.
  g.setLineDash([2, 10]); g.lineCap = 'round';
  g.beginPath(); g.ellipse(CX, CY, RX - 70, RY - 60, 0, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(245,196,81,.35)'; g.lineWidth = 3; g.stroke();
  g.setLineDash([]);
  return c;
}

// ---- Layout ------------------------------------------------------------------------------

/** Seat positions around the rail; seat 0 at the bottom, then clockwise. */
function relayout() {
  if (!table) { layout = []; return; }
  layout = table.seats.filter((p) => !p.away || (p.inHand && live())).map((p) => p.slot);
  const n = layout.length;
  layout.forEach((slot, k) => {
    const a = Math.PI / 2 + (k * Math.PI * 2) / Math.max(n, 1);
    const v = view.get(slot) || { dealt: 3, flash: 0, win: 0 };
    v.a = a;
    v.x = CX + Math.cos(a) * (RX + 150);
    v.y = CY + Math.sin(a) * (RY + 92);
    v.cx = CX + Math.cos(a) * (RX - 205);
    v.cy = CY + Math.sin(a) * (RY - 110);
    view.set(slot, v);
  });
}

const live = () => table && (table.phase === 'bet' || table.phase === 'sideshow');
const cardSlot = (v, j, scale = 1) => ({ x: v.cx + (j - 1) * 50 * scale, y: v.cy + Math.abs(j - 1) * 6 * scale, rot: (j - 1) * 0.12 });

// ---- Setup and final screens ----------------------------------------------------------------

function settingTiles() {
  const l = limits(settings);
  const items = [
    ['startChips', fmt(settings.startChips), 'Starting chips'],
    ['boot', fmt(settings.boot), 'Boot'],
    ['chaalX', fmt(l.chaalLimit), 'Chaal limit'],
    ['potX', fmt(l.potLimit), 'Pot limit'],
    ['maxBlinds', settings.maxBlinds ? `${settings.maxBlinds} rounds` : 'No limit', 'Blind limit'],
    ['turnSecs', settings.turnSecs ? `${settings.turnSecs} s` : 'Off', 'Turn timer'],
    ['rebuy', settings.rebuy ? 'Allowed' : 'Off', 'Rebuy'],
    ['players', `${Math.min(hub.players.size, 8)} / 8`, 'Players'],
  ];
  return items.map(([k, v, label]) => `<div class="tile" data-k="${k}"><b>${escapeHtml(v)}</b><span>${label}</span></div>`).join('');
}

function avatar(p) {
  return `<span class="av" style="--c:${p.color}">${escapeHtml((p.name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

function renderSetup(flashKey = null) {
  $('setup').classList.toggle('hidden', mode !== 'setup');
  if (mode !== 'setup') return;
  const list = [...hub.players.values()].sort((a, b) => a.slot - b.slot).slice(0, 8);
  const seats = list.map((p) => `<li>${avatar(p)}<span class="nm">${escapeHtml(p.name)}<small>${fmt(settings.startChips)} chips</small></span></li>`);
  for (let i = list.length; i < Math.max(4, list.length); i++) seats.push('<li class="empty"><span class="av">+</span><span class="nm">Open seat</span></li>');
  $('seats').innerHTML = seats.join('');
  $('rules').innerHTML = settingTiles();
  if (flashKey) {
    const el = document.querySelector(`.tile[data-k="${flashKey}"]`);
    el?.classList.add('flash');
    setTimeout(() => el?.classList.remove('flash'), 600);
  }
  $('setup-hint').innerHTML = list.length < 2
    ? 'Teen Patti needs <b>2 to 8 players</b>. Scan the code on the menu to join.'
    : 'The <b>host</b> sets the table on their phone, then taps <b>Deal</b>. OK on the remote deals too.';
}

function renderFinal() {
  $('final').classList.toggle('hidden', mode !== 'final');
  if (mode !== 'final' || !table) return;
  const rows = standings();
  $('final-title').textContent = rows[0] ? `${rows[0].name} rules the table` : 'Final standings';
  $('final-title').style.cssText = '';
  $('standings').innerHTML = '<tr><th></th><th>Player</th><th>Chips</th><th>Net</th><th>Hands won</th><th>Best win</th></tr>' +
    rows.map((p, i) => `<tr class="${i === 0 ? 'first' : ''}"><td class="rank">${i + 1}</td>
      <td><span class="dot" style="background:${p.color};box-shadow:0 0 10px ${p.color}"></span>${escapeHtml(p.name)}${p.buyins > 1 ? ` <small style="color:#c9b4a0;font-weight:500">(${p.buyins - 1} rebuy${p.buyins > 2 ? 's' : ''})</small>` : ''}</td>
      <td>${fmt(p.chips)}</td><td class="${p.net >= 0 ? 'up' : 'down'}">${p.net >= 0 ? '+' : '−'}${fmt(Math.abs(p.net))}</td>
      <td>${p.handsWon}</td><td>${p.best ? fmt(p.best) : '–'}</td></tr>`).join('');
  $('final-hint').innerHTML = 'The host can open a <b>New table</b> from their phone. Back twice for the games menu.';
}

function standings() {
  if (!table) return [];
  return table.seats
    .map((p) => ({ ...p, net: p.chips - p.buyins * table.s.startChips }))
    .sort((a, b) => b.net - a.net || b.chips - a.chips);
}

// ---- Flow -------------------------------------------------------------------------------------

function setMode(m) {
  mode = m;
  renderSetup();
  renderFinal();
  syncPhones();
}

function openTable() {
  if (mode !== 'setup') return;
  const list = [...hub.players.values()].sort((a, b) => a.slot - b.slot).slice(0, 8);
  if (list.length < 2) { toast('Teen Patti needs at least 2 players', GOLD); return; }
  table = new Table(settings);
  for (const p of list) table.join(p.slot, p.name, p.color);
  view.clear();
  mode = 'table';
  renderSetup(); renderFinal();
  deal();
}

function deal() {
  if (!table || !table.deal()) { syncPhones(); return; }
  reveal = {};
  banner = null;
  relayout();
  flush();
}

function endTable() {
  if (!table || live()) return;
  sfx.win();
  setMode('final');
}

function newTable() {
  table = null;
  layout = [];
  view.clear();
  reveal = {};
  banner = null;
  setMode('setup');
}

function say(text, color = IVORY) { caller = { text, color, t: 0 }; }
const nameOf = (slot) => table?.seat(slot)?.name ?? hub.players.get(slot)?.name ?? 'Someone';
const colorOf = (slot) => table?.seat(slot)?.color ?? GOLD;

/** Turn the table's events into animation, sound and phone updates. */
function flush() {
  const evs = table.events.splice(0);
  for (const e of evs) {
    const v = view.get(e.slot);
    switch (e.type) {
      case 'deal': {
        say(`Hand ${e.hand} · Boot ${fmt(table.s.boot)} each`, GOLD);
        e.slots.forEach((slot, k) => {
          const sv = view.get(slot);
          if (!sv) return;
          sv.dealt = 0;
          chipsTo(sv.x, sv.y, CX, CY, 2, k * 0.05);
        });
        for (let round = 0; round < 3; round++) {
          e.slots.forEach((slot, k) => {
            const sv = view.get(slot);
            if (!sv) return;
            const to = cardSlot(sv, round);
            anims.push({
              kind: 'card', x0: CX, y0: CY - 20, x1: to.x, y1: to.y, rot: to.rot, t: -(0.35 + (round * e.slots.length + k) * 0.09), dur: 0.32,
              done: () => { sv.dealt = round + 1; },
              start: () => noise({ dur: 0.04, vol: 0.06 }),
            });
          });
        }
        break;
      }
      case 'turn':
        turnSlot = e.slot;
        turnTotal = table.s.turnSecs || 0;
        if (!hub.players.get(e.slot)?.connected) turnTotal = turnTotal ? Math.min(turnTotal, AWAY_SECS) : AWAY_SECS;
        turnLeft = turnTotal;
        tone(740, { dur: 0.09, vol: 0.05, type: 'triangle' });
        hub.send(e.slot, { t: 'buzz', p: [50, 40, 50] });
        break;
      case 'see':
        if (v) v.flash = 1;
        say(e.forced ? `${nameOf(e.slot)} hit the blind limit and looks` : `${nameOf(e.slot)} sees their cards`, colorOf(e.slot));
        tone(520, { dur: 0.08, vol: 0.05, type: 'triangle', to: 880 });
        break;
      case 'bet': {
        const words = { chaal: e.blind ? 'Blind' : 'Chaal', raise: e.blind ? 'Blind raise' : 'Raise', show: 'Show', sideshow: 'Side show' }[e.kind];
        say(`${nameOf(e.slot)} · ${words} ${fmt(e.amt)}`, colorOf(e.slot));
        if (v) chipsTo(v.x, v.y, CX, CY, clamp(Math.round(Math.log2(e.amt / table.s.boot + 1)) + 2, 2, 7));
        if (e.kind === 'raise') tone(990, { dur: 0.12, vol: 0.06, to: 1320 });
        break;
      }
      case 'pack':
        if (v) v.flash = 1;
        say(e.why === 'timeout' ? `${nameOf(e.slot)} ran out of time and packs`
          : e.why === 'left' ? `${nameOf(e.slot)} left and packs`
            : e.why === 'sideshow' ? `${nameOf(e.slot)} loses the side show and packs` : `${nameOf(e.slot)} packs`, '#ff8a9a');
        tone(260, { dur: 0.18, vol: 0.06, to: 160, type: 'triangle' });
        break;
      case 'sideshow-ask':
        askLeft = SIDESHOW_SECS;
        say(`${nameOf(e.from)} asks ${nameOf(e.to)} for a side show`, GOLD);
        hub.send(e.to, { t: 'buzz', p: [80, 50, 80, 50, 80] });
        sfx.tick();
        break;
      case 'sideshow-deny':
        say(e.timedOut ? `${nameOf(e.to)} didn't answer · side show declined` : `${nameOf(e.to)} declines the side show`, IVORY);
        break;
      case 'sideshow-result':
        for (const [me, other] of [[e.from, e.to], [e.to, e.from]]) {
          hub.send(me, { t: 'peek', name: nameOf(other), color: colorOf(other), cards: e.cards[other], won: e.winner === me });
        }
        say(`${nameOf(e.winner)} wins the side show`, colorOf(e.winner));
        sfx.good();
        break;
      case 'rebuy':
        toast(`${nameOf(e.slot)} rebuys ${fmt(table.s.startChips)} chips`, colorOf(e.slot));
        break;
      case 'win':
        onWin(e);
        break;
    }
  }
  syncPhones();
}

function onWin(e) {
  turnSlot = null;
  const names = e.winners.map(nameOf);
  const winHand = e.hands[e.winners[0]]?.name;
  for (const [slot, hd] of Object.entries(e.hands)) reveal[slot] = { ...hd, t: -0.2 - Object.keys(reveal).length * 0.25 };
  const delay = Object.keys(e.hands).length ? 1.2 : 0.3;
  const title = e.winners.length > 1 ? `Split pot · ${names.join(' & ')}` : `${names[0]} wins`;
  const sub = e.reason === 'fold' ? `${fmt(e.pot)} chips · everyone else packed`
    : `${fmt(e.pot)} chips · ${winHand}${e.reason === 'potlimit' ? ' · pot limit showdown' : ''}`;
  setTimeout(() => {
    banner = { title, sub, color: colorOf(e.winners[0]), t: 0 };
    for (const slot of e.winners) {
      const v = view.get(slot);
      if (!v) continue;
      v.win = 1;
      chipsFrom(v, 10);
      setTimeout(() => {
        fx.burst(v.x, v.y, GOLD, 36, 520, 0.9);
        fx.burst(v.x, v.y, colorOf(slot), 18, 380, 0.7);
        fx.ring(v.x, v.y, GOLD, 220, 0.6);
      }, 550);
    }
    sfx.win();
  }, delay * 1000);
  nextIn = NEXT_HAND_SECS + delay;
}

// ---- Chips in flight ---------------------------------------------------------------------------

function chipsTo(x0, y0, x1, y1, n, delay = 0) {
  for (let i = 0; i < n; i++) {
    anims.push({
      kind: 'chip', color: CHIP_COLORS[(Math.random() * CHIP_COLORS.length) | 0],
      x0: x0 + (Math.random() - 0.5) * 30, y0: y0 + (Math.random() - 0.5) * 20,
      x1: x1 + (Math.random() - 0.5) * 90, y1: y1 + (Math.random() - 0.5) * 40,
      t: -delay - i * 0.05, dur: 0.45,
      done: i === n - 1 ? () => clink() : null,
    });
  }
}
function chipsFrom(v, n) {
  for (let i = 0; i < n; i++) {
    anims.push({
      kind: 'chip', color: CHIP_COLORS[i % CHIP_COLORS.length],
      x0: CX + (Math.random() - 0.5) * 90, y0: CY + (Math.random() - 0.5) * 30,
      x1: v.x + (Math.random() - 0.5) * 40, y1: v.y + (Math.random() - 0.5) * 20,
      t: -i * 0.04, dur: 0.55, done: i % 3 === 0 ? () => clink() : null,
    });
  }
}
function clink() {
  tone(2400 + Math.random() * 600, { dur: 0.05, vol: 0.05, type: 'triangle' });
  tone(3400 + Math.random() * 500, { dur: 0.04, vol: 0.035, type: 'triangle', delay: 0.025 });
}

// ---- Phones ------------------------------------------------------------------------------------

function lim() {
  const l = limits(settings);
  const n = (x) => (x === Infinity ? 0 : x);
  return { chaal: n(l.chaalLimit), pot: n(l.potLimit) };
}

function stateFor(slot) {
  const base = { t: 'state', mode, settings, lim: lim(), players: hub.players.size };
  if (mode === 'setup') return base;
  if (mode === 'final') {
    return { ...base, standings: standings().map((p) => ({ slot: p.slot, name: p.name, color: p.color, chips: p.chips, net: p.net })) };
  }
  const p = table.seat(slot);
  const cur = table.current;
  const asking = table.phase === 'sideshow' ? table.seats[table.pending.to] : null;
  const asker = table.phase === 'sideshow' ? table.seats[table.pending.from] : null;
  const st = {
    ...base,
    hand: table.hand, phase: table.phase, pot: table.pot, stake: table.stake,
    turn: live() && cur ? { slot: cur.slot, name: cur.name, color: cur.color } : null,
    left: Math.ceil(turnLeft), total: turnTotal,
    opts: p ? table.options(slot) : null,
    ask: asking && asking.slot === slot ? { name: asker.name, color: asker.color, left: Math.ceil(askLeft) } : null,
    waitingAsk: asker && asker.slot === slot ? asking.name : null,
    nextIn: table.phase === 'done' ? Math.ceil(nextIn) : 0,
    canDeal: table.canDeal(),
    table: layout.map((s) => table.seat(s)).filter(Boolean).map((q) => ({
      slot: q.slot, name: q.name, color: q.color, chips: q.chips,
      st: !q.inHand ? 'out' : q.packed ? 'packed' : q.seen ? 'seen' : 'blind',
    })),
  };
  if (p) {
    st.me = {
      chips: p.chips, buyins: p.buyins, inHand: p.inHand, packed: p.packed, seen: p.seen,
      cards: p.inHand && (p.seen || table.phase === 'done') ? p.cards : null,
      busted: table.busted(p), canRebuy: table.s.rebuy && table.busted(p) && !(live() && p.inHand && !p.packed),
      net: p.chips - p.buyins * table.s.startChips,
    };
  }
  if (table.phase === 'done' && table.result) {
    const r = table.result;
    st.result = {
      winners: r.winners.map((s) => ({ name: nameOf(s), color: colorOf(s) })),
      pot: r.pot, reason: r.reason, hand: r.hands[r.winners[0]]?.name || null,
      mine: p && p.inHand ? (r.pays[slot] || 0) - p.put : null,
      won: r.winners.includes(slot),
      hands: Object.entries(r.hands).map(([s, h]) => ({ name: nameOf(Number(s)), color: colorOf(Number(s)), cards: h.cards, hand: h.name })),
    };
  }
  return st;
}

function syncPhones() {
  for (const slot of hub.players.keys()) hub.send(slot, stateFor(slot));
  renderSetup();
}

// ---- Hub events -----------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (!quietJoins) { toast(`${p.name} joined`, p.color); sfx.tick(); }
  if (mode === 'table' && table) {
    if (table.seats.length < 8 || table.seat(p.slot)) {
      table.join(p.slot, p.name, p.color);
      if (!live()) relayout();
      if (!quietJoins) toast(`${p.name} sits in from the next hand`, p.color);
    }
  }
  syncPhones();
});
hub.on('rejoin', (p) => {
  toast(`${p.name} is back`, p.color);
  if (table?.seat(p.slot)) table.join(p.slot, p.name, p.color);
  if (table && !live()) relayout();
  syncPhones();
});
hub.on('lost', (p) => {
  toast(`${p.name} lost connection...`, p.color);
  if (turnSlot === p.slot && live()) {
    turnLeft = turnTotal ? Math.min(turnLeft, AWAY_SECS) : AWAY_SECS;
    turnTotal = turnTotal || AWAY_SECS;
  }
});
hub.on('leave', (p) => {
  toast(`${p.name} left`, p.color);
  if (table) {
    table.leave(p.slot);
    flush();
    if (!live()) relayout();
  }
  syncPhones();
});

hub.on('setup', (slot, m) => {
  if (mode !== 'setup' || !(m.key in DEFAULTS) || !OPTIONS[m.key].includes(m.value)) return;
  settings = sanitize({ ...settings, [m.key]: m.value });
  tone(880, { dur: 0.05, vol: 0.04, type: 'triangle' });
  renderSetup(m.key);
  syncPhones();
});
hub.on('deal', () => {
  if (mode === 'setup') openTable();
  else if (mode === 'table' && table?.phase === 'done' && table.canDeal()) { nextIn = 0; deal(); }
});
hub.on('act', (slot, m) => {
  if (!table || mode !== 'table') return;
  const err = table.act(slot, String(m.a));
  if (err) hub.send(slot, { t: 'notice', text: err, color: '#ff8a9a' });
  flush();
});
hub.on('rebuy', (slot) => { if (table?.rebuy(slot)) flush(); });
hub.on('end', () => endTable());
hub.on('newtable', () => { if (mode === 'final') newTable(); });

addEventListener('keydown', (e) => {
  if (!isOk(e)) return;
  if (mode === 'setup') openTable();
  else if (mode === 'final') newTable();
  else if (table?.phase === 'done' && table.canDeal()) { nextIn = 0; deal(); }
});

hub.connect();
renderSetup();

// ---- Loop ------------------------------------------------------------------------------------------

let lastSecond = 0;
loop((dt, now) => {
  update(dt, now);
  draw(now);
});

function update(dt, now) {
  fx.update(dt);
  caller.t += dt;
  if (banner) banner.t += dt;
  for (const a of anims) {
    const before = a.t;
    a.t += dt;
    if (before < 0 && a.t >= 0) a.start?.();
    if (a.t >= a.dur && !a.finished) { a.finished = true; a.done?.(); }
  }
  anims = anims.filter((a) => !a.finished);
  for (const r of Object.values(reveal)) r.t += dt;
  for (const v of view.values()) { v.flash = Math.max(0, v.flash - dt * 1.5); if (v.win) v.win += dt; }
  const target = table && mode === 'table' ? table.pot : 0;
  potShown = Math.abs(target - potShown) < 1 ? target : lerp(potShown, target, 1 - Math.exp(-dt * 8));

  if (mode !== 'table' || !table) return;
  let changed = false;
  if (table.phase === 'sideshow') {
    askLeft -= dt;
    if (askLeft <= 0) { table.timeout(); flush(); }
  } else if (table.phase === 'bet' && turnTotal && anims.every((a) => a.kind !== 'card')) {
    turnLeft -= dt;
    if (turnLeft <= 0) { table.timeout(); flush(); }
  } else if (table.phase === 'done' && nextIn > 0) {
    nextIn -= dt;
    if (nextIn <= 0) {
      if (table.canDeal()) deal();
      else { nextIn = 0; changed = true; }
    }
  }
  // Phones count down on their own; refresh them once a second so they stay in step.
  if (Math.floor(now) !== lastSecond) { lastSecond = Math.floor(now); changed = true; }
  if (changed) syncPhones();
}

// ---- Drawing --------------------------------------------------------------------------------------------

function draw(now) {
  ctx.drawImage(roomImg, 0, 0);
  if (mode === 'table' && table) {
    drawPot(now);
    if (table.phase === 'sideshow') drawSideshow(now);
    for (const slot of layout) drawCards(slot, now);
    for (const slot of layout) drawPlate(slot, now);
    drawFlying();
    drawCaller();
    drawHud();
    drawBanner(now);
  } else if (mode === 'setup') {
    drawIdleDeck(now);
  }
  fx.draw(ctx);
}

function drawIdleDeck(now) {
  for (let i = 0; i < 6; i++) {
    const img = backImage(CW, CH);
    ctx.save();
    ctx.translate(CX + (i - 2.5) * 40, CY + 210 + Math.sin(now * 1.4 + i) * 6);
    ctx.rotate((i - 2.5) * 0.08);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  }
}

const PILE = Array.from({ length: 36 }, (_, i) => {
  const stack = i % 6, h = Math.floor(i / 6);
  const ang = (stack / 6) * Math.PI * 2 + 0.4;
  return { x: stack === 0 ? 0 : Math.cos(ang) * 58, y: stack === 0 ? 0 : Math.sin(ang) * 22, h, c: CHIP_COLORS[(stack + h) % CHIP_COLORS.length] };
});

function drawPot() {
  const boot = table.s.boot;
  const n = potShown <= 0 ? 0 : clamp(Math.round(Math.log2(potShown / boot + 1) * 4), 1, PILE.length);
  const list = PILE.slice(0, n).sort((a, b) => a.y - b.y || a.h - b.h);
  for (const c of list) {
    const img = chipImage(c.c, 46);
    const x = CX + c.x, y = CY - 6 + c.y - c.h * 6;
    ctx.drawImage(img, x - img.width / 2, y - img.height * 0.3, img.width, img.height * 0.6);
  }
  // Pot label.
  ctx.textAlign = 'center';
  if (potShown >= 1 || live()) {
    ctx.font = `600 20px ${SANS}`;
    ctx.fillStyle = 'rgba(251,246,234,.65)';
    ctx.fillText('P O T', CX, CY + 54);
    ctx.font = `700 54px ${SERIF}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(fmt(potShown), CX, CY + 104);
  }
}

function drawCards(slot, now) {
  const p = table.seat(slot), v = view.get(slot);
  if (!p || !v || !p.inHand) return;
  const r = reveal[slot];
  const scale = r && r.t > 0 ? 1.12 : 1;
  for (let j = 0; j < Math.min(3, v.dealt); j++) {
    const s = cardSlot(v, j, scale);
    let img = backImage(CW, CH);
    let sx = 1;
    if (r && r.t > j * 0.12) {
      const k = clamp((r.t - j * 0.12) / 0.35, 0, 1);
      sx = Math.abs(Math.cos(k * Math.PI));
      if (k >= 0.5) img = cardImage(r.cards[j], CW, CH);
    }
    ctx.save();
    ctx.translate(s.x, s.y - (p.seen && !p.packed && !r ? 10 : 0));
    ctx.rotate(s.rot);
    ctx.scale(sx * scale, scale);
    ctx.globalAlpha = p.packed && !r ? 0.28 : 1;
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  }
  if (r && r.t > 0.5) {
    const win = table.result?.winners.includes(slot);
    pill(v.cx, v.cy + 96, r.name, win ? GOLD : 'rgba(251,246,234,.85)', win ? '#2a1606' : '#1a0c12', 24, win);
  } else if (p.seen && !p.packed && v.dealt === 3) {
    // A small eye: this player has looked.
    ctx.font = `700 18px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(245,196,81,.9)';
    ctx.fillText('SEEN', v.cx, v.cy + 92);
  }
}

function drawPlate(slot, now) {
  const p = table.seat(slot), v = view.get(slot);
  if (!p || !v) return;
  const w = 300, h = 100;
  const x = v.x - w / 2, y = v.y - h / 2;
  const isTurn = live() && table.current?.slot === slot && table.phase === 'bet';
  const asked = table.phase === 'sideshow' && (table.seats[table.pending.to]?.slot === slot || table.seats[table.pending.from]?.slot === slot);
  const connected = hub.players.get(slot)?.connected !== false && !p.away;
  ctx.save();
  ctx.globalAlpha = connected ? (p.packed || !p.inHand ? 0.6 : 1) : 0.4;
  if (isTurn || asked) {
    const pulse = 0.6 + Math.sin(now * 5) * 0.25;
    ctx.shadowColor = p.color; ctx.shadowBlur = 34 * pulse;
  }
  if (v.win) { ctx.shadowColor = GOLD; ctx.shadowBlur = 30 + Math.sin(v.win * 6) * 12; }
  roundRect(x, y, w, h, 22);
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, 'rgba(46,16,30,.96)'); bg.addColorStop(1, 'rgba(16,6,12,.96)');
  ctx.fillStyle = bg; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  ctx.lineWidth = isTurn || v.win ? 3 : 1.5;
  ctx.strokeStyle = v.win ? GOLD : isTurn ? p.color : 'rgba(245,196,81,.4)';
  ctx.stroke();
  // Avatar.
  const ax = x + 52, ay = v.y;
  const grad = ctx.createRadialGradient(ax - 10, ay - 12, 4, ax, ay, 38);
  grad.addColorStop(0, withAlpha(p.color, 1)); grad.addColorStop(1, withAlpha(p.color, 0.45));
  ctx.beginPath(); ctx.arc(ax, ay, 36, 0, Math.PI * 2);
  ctx.fillStyle = '#12070c'; ctx.fill();
  ctx.fillStyle = grad; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = GOLD; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = `700 34px ${SERIF}`;
  ctx.fillText((p.name || '?').trim().charAt(0).toUpperCase(), ax, ay + 12);
  // Timer ring.
  if (isTurn && turnTotal) {
    const k = clamp(turnLeft / turnTotal, 0, 1);
    ctx.beginPath(); ctx.arc(ax, ay, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.strokeStyle = k > 0.5 ? '#6fe39a' : k > 0.25 ? GOLD : '#ff5a6e';
    ctx.stroke(); ctx.lineCap = 'butt';
  }
  // Name and chips.
  ctx.textAlign = 'left';
  ctx.font = `700 26px ${SANS}`;
  ctx.fillStyle = IVORY;
  ctx.fillText(clip(p.name, 150, ctx), x + 100, v.y - 8);
  coin(x + 112, v.y + 22, 10);
  ctx.font = `700 25px ${SERIF}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(fmt(p.chips), x + 128, v.y + 31);
  // Status tag.
  const tag = !connected ? ['OFFLINE', '#8a7a84'] : !p.inHand ? (table.busted(p) ? ['NO CHIPS', '#8a7a84'] : ['NEXT HAND', '#8a7a84'])
    : p.packed ? ['PACKED', '#ff6b7e'] : p.seen ? ['SEEN', GOLD] : ['BLIND', '#8fc7ff'];
  ctx.font = `800 15px ${SANS}`;
  const tw = ctx.measureText(tag[0]).width + 20;
  roundRect(x + w - tw - 14, y + 12, tw, 26, 13);
  ctx.fillStyle = withAlpha(tag[1], 0.16); ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = tag[1]; ctx.stroke();
  ctx.fillStyle = tag[1]; ctx.textAlign = 'center';
  ctx.fillText(tag[0], x + w - tw / 2 - 14, y + 31);
  // Dealer button.
  if (table.seats[table.dealer]?.slot === slot) {
    const dx = x + w - 6, dy = y + h - 6;
    ctx.beginPath(); ctx.arc(dx, dy, 17, 0, Math.PI * 2);
    ctx.fillStyle = IVORY; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = GOLD_DEEP; ctx.stroke();
    ctx.fillStyle = '#2a1606'; ctx.font = `800 17px ${SANS}`; ctx.fillText('D', dx, dy + 6);
  }
  ctx.restore();
  // Last action, above the plate.
  if (p.inHand && p.last && table.phase !== 'done') {
    const L = p.last;
    const text = L.kind === 'pack' ? 'PACK' : L.kind === 'show' ? `SHOW ${fmt(L.amt)}` : L.kind === 'sideshow' ? `SIDE SHOW ${fmt(L.amt)}`
      : `${L.blind ? 'BLIND' : 'CHAAL'}${L.kind === 'raise' ? ' ↑' : ''} ${fmt(L.amt)}`;
    const above = v.y < CY ? v.y + h / 2 + 26 : v.y - h / 2 - 24;
    pill(v.x, above, text, L.kind === 'pack' ? '#ff6b7e' : L.kind === 'raise' ? '#ffe08a' : GOLD, '#1a0c12', 19, false);
  }
}

function drawSideshow(now) {
  const a = view.get(table.seats[table.pending.from]?.slot);
  const b = view.get(table.seats[table.pending.to]?.slot);
  if (!a || !b) return;
  ctx.save();
  ctx.setLineDash([10, 12]);
  ctx.lineDashOffset = -now * 40;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = 'rgba(245,196,81,.7)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.restore();
  pill((a.x + b.x) / 2, (a.y + b.y) / 2, `SIDE SHOW?  ${Math.max(0, Math.ceil(askLeft))}`, GOLD, '#2a1606', 22, true);
}

function drawFlying() {
  for (const a of anims) {
    if (a.t < 0) continue;
    const k = easeOut(clamp(a.t / a.dur, 0, 1));
    const x = lerp(a.x0, a.x1, k), y = lerp(a.y0, a.y1, k) - Math.sin(k * Math.PI) * 60;
    if (a.kind === 'chip') {
      const img = chipImage(a.color, 40);
      ctx.drawImage(img, x - img.width / 2, y - img.height / 2);
    } else {
      const img = backImage(CW, CH);
      ctx.save(); ctx.translate(x, y); ctx.rotate(lerp(-1.4, a.rot, k)); ctx.scale(lerp(0.6, 1, k), lerp(0.6, 1, k));
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    }
  }
}

function drawCaller() {
  if (!caller.text || table.phase === 'done') return;
  const a = clamp(1 - (caller.t - 5) / 1, 0, 1);
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = a * clamp(caller.t * 5, 0, 1);
  ctx.textAlign = 'center';
  ctx.font = `600 30px ${SERIF}`;
  ctx.fillStyle = caller.color;
  ctx.fillText(caller.text, CX, CY - 98 + 8 * (1 - clamp(caller.t * 5, 0, 1)));
  ctx.restore();
}

function drawHud() {
  // Table limits, top left.
  const l = limits(table.s);
  panel(30, 30, 300, 136);
  ctx.textAlign = 'left';
  ctx.font = `700 24px ${SERIF}`; ctx.fillStyle = GOLD;
  ctx.fillText('Teen Patti', 52, 64);
  ctx.font = `700 15px ${SANS}`; ctx.fillStyle = 'rgba(251,246,234,.5)';
  ctx.textAlign = 'right'; ctx.fillText(`HAND ${table.hand}`, 308, 63);
  const rows = [['Boot', fmt(table.s.boot)], ['Chaal limit', fmt(l.chaalLimit)], ['Pot limit', fmt(l.potLimit)], ['Blind limit', table.s.maxBlinds ? `${table.s.maxBlinds} rounds` : 'None']];
  rows.forEach(([k, val], i) => {
    const y = 90 + i * 22;
    ctx.textAlign = 'left'; ctx.font = `500 16px ${SANS}`; ctx.fillStyle = 'rgba(251,246,234,.65)'; ctx.fillText(k, 52, y);
    ctx.textAlign = 'right'; ctx.font = `700 17px ${SERIF}`; ctx.fillStyle = IVORY; ctx.fillText(val, 308, y);
  });
  // Hand rankings, top right.
  const px = W - 30 - 300;
  panel(px, 30, 300, 136);
  ctx.textAlign = 'left'; ctx.font = `700 20px ${SERIF}`; ctx.fillStyle = GOLD;
  ctx.fillText('Hand rankings', px + 22, 62);
  const short = ['High card', 'Pair', 'Color', 'Sequence', 'Pure seq.', 'Trail'];
  [5, 4, 3, 2, 1, 0].forEach((cat, i) => {
    const col = Math.floor(i / 3), row = i % 3;
    const x = px + 22 + col * 142, y = 92 + row * 25;
    ctx.font = `800 15px ${SERIF}`; ctx.fillStyle = GOLD; ctx.fillText(String(i + 1), x, y);
    ctx.font = `600 16px ${SANS}`; ctx.fillStyle = 'rgba(251,246,234,.85)'; ctx.fillText(short[cat], x + 18, y);
  });
  // Bottom hint.
  let hint = '';
  if (table.phase === 'done') {
    hint = nextIn > 0 ? `Next hand in ${Math.ceil(nextIn)}` : table.ready.length < 2 ? (table.s.rebuy ? 'Waiting for players with chips · rebuy on your phone' : 'Waiting for players with chips') : '';
  } else if (live() && table.phase === 'bet' && table.current) {
    hint = `${table.current.name} to play${turnTotal ? ` · ${Math.max(0, Math.ceil(turnLeft))}s` : ''}   ·   Blind ${fmt(table.stake)}  ·  Chaal ${fmt(table.stake * 2)}`;
  }
  if (hint) {
    ctx.textAlign = 'center'; ctx.font = `600 24px ${SANS}`; ctx.fillStyle = 'rgba(251,246,234,.7)';
    ctx.fillText(hint, CX, H - 34);
  }
}

function drawBanner() {
  if (!banner || table.phase !== 'done') return;
  const k = easeOut(clamp(banner.t / 0.4, 0, 1));
  ctx.save();
  ctx.globalAlpha = k;
  const y = CY + 40, h = 112;
  ctx.font = `600 24px ${SANS}`;
  const w = clamp(ctx.measureText(banner.sub).width + 80, 560, 760);
  ctx.translate(CX, y);
  ctx.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
  roundRect(-w / 2, -h / 2, w, h, 26);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, 'rgba(60,20,30,.97)'); g.addColorStop(1, 'rgba(20,6,12,.97)');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = GOLD; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = `700 46px ${SERIF}`;
  const tg = ctx.createLinearGradient(0, -40, 0, 10);
  tg.addColorStop(0, '#fff1c7'); tg.addColorStop(1, GOLD);
  ctx.fillStyle = tg;
  ctx.fillText(banner.title, 0, -2);
  ctx.font = `600 24px ${SANS}`; ctx.fillStyle = 'rgba(251,246,234,.85)';
  ctx.fillText(banner.sub, 0, 36);
  ctx.restore();
}

// ---- Small drawing helpers ------------------------------------------------------------------------------

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(x, y, w, h) {
  roundRect(x, y, w, h, 20);
  ctx.fillStyle = 'rgba(18,6,12,.78)'; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(245,196,81,.35)'; ctx.stroke();
}

function pill(x, y, text, color, ink, size, solid) {
  ctx.font = `800 ${size}px ${SANS}`;
  const w = ctx.measureText(text).width + size * 1.4, h = size * 1.7;
  roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fillStyle = solid ? color : 'rgba(18,6,12,.9)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
  ctx.fillStyle = solid ? ink : color; ctx.textAlign = 'center';
  ctx.fillText(text, x, y + size * 0.36);
}

function coin(x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
  g.addColorStop(0, '#fff1c7'); g.addColorStop(1, GOLD_DEEP);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#7a5410'; ctx.stroke();
}

function clip(text, max, g) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

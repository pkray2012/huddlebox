// Teen Patti, TV side: the table everyone watches.
// The TV owns the deck, the rules and every chip (see rules.js). Phones show each
// player's own cards and buttons. Chips are virtual; there is no real money.

import { Hub } from '/sdk/tv.js';
import { loop, tone, noise, sfx, lerp, clamp, isOk, escapeHtml, toast, $ } from '../kit/tv.js';
import { hudEl, put, avatar } from '../kit/hud.js';
import { World, spot } from './world.js';
import { Table, sanitize, limits, DEFAULTS, OPTIONS } from './rules.js';
import { fmt, GOLD, IVORY, CHIP_COLORS } from './cards.js';

const SIDESHOW_SECS = 15;
const NEXT_HAND_SECS = 7;
const AWAY_SECS = 10;                  // a dropped phone gets this long on its turn

const world = new World();
const hub = new Hub();

let mode = 'setup';                    // setup | table | final
let settings = sanitize(DEFAULTS);
let table = null;
let layout = [];                       // slots in seat order, as drawn
const view = new Map();                // slot -> { a, x, y, dealt, win }: angle at the table, name plate on screen
let anims = [];
let reveal = {};                       // slot -> { cards, name, t }
let potShown = 0;
let turnLeft = 0, turnTotal = 0, turnSlot = null;
let askLeft = 0;
let nextIn = 0;
let caller = { text: '', color: IVORY, t: 0 };
let banner = null;                     // { title, sub, color, t }
let quietJoins = true;

// ---- Layout ------------------------------------------------------------------------------

/** Seat positions around the rail; seat 0 at the bottom, then clockwise. */
function relayout() {
  if (!table) { layout = []; return; }
  layout = table.seats.filter((p) => !p.away || (p.inHand && live())).map((p) => p.slot);
  const n = layout.length;
  layout.forEach((slot, k) => {
    const a = Math.PI / 2 + (k * Math.PI * 2) / Math.max(n, 1);
    const v = view.get(slot) || { dealt: 3, win: 0 };
    v.a = a;
    v.x = 960 + Math.cos(a) * 795;
    v.y = 505 + Math.sin(a) * 425;
    view.set(slot, v);
  });
}

const live = () => table && (table.phase === 'bet' || table.phase === 'sideshow');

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

function renderSetup(flashKey = null) {
  $('setup').classList.toggle('hidden', mode !== 'setup');
  if (mode !== 'setup') return;
  const list = [...hub.players.values()].sort((a, b) => a.slot - b.slot).slice(0, 8);
  const seats = list.map((p) => `<li>${avatar(p.name, p.color)}<span class="nm">${escapeHtml(p.name)}<small>${fmt(settings.startChips)} chips</small></span></li>`);
  for (let i = list.length; i < Math.max(4, list.length); i++) seats.push('<li class="empty"><span class="dot">+</span><span class="nm">Open seat</span></li>');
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
  $('standings').innerHTML = '<tr><th></th><th>Player</th><th>Chips</th><th>Net</th><th>Hands won</th><th>Best win</th></tr>' +
    rows.map((p, i) => `<tr class="${i === 0 ? 'first' : ''}"><td class="rank">${i + 1}</td>
      <td>${avatar(p.name, p.color)}${escapeHtml(p.name)}${p.buyins > 1 ? ` <small>(${p.buyins - 1} rebuy${p.buyins > 2 ? 's' : ''})</small>` : ''}</td>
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
          chipsIn(sv, 2, k * 0.05);
        });
        for (let round = 0; round < 3; round++) {
          e.slots.forEach((slot, k) => {
            const sv = view.get(slot);
            if (!sv) return;
            const to = spot.cards(sv.a, round);
            anims.push({
              kind: 'card', x0: 0, z0: -3.4, x1: to.x, z1: to.z, r: to.r, t: -(0.35 + (round * e.slots.length + k) * 0.09), dur: 0.32,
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
        say(e.forced ? `${nameOf(e.slot)} hit the blind limit and looks` : `${nameOf(e.slot)} sees their cards`, colorOf(e.slot));
        tone(520, { dur: 0.08, vol: 0.05, type: 'triangle', to: 880 });
        break;
      case 'bet': {
        const words = { chaal: e.blind ? 'Blind' : 'Chaal', raise: e.blind ? 'Blind raise' : 'Raise', show: 'Show', sideshow: 'Side show' }[e.kind];
        say(`${nameOf(e.slot)} · ${words} ${fmt(e.amt)}`, colorOf(e.slot));
        if (v) chipsIn(v, clamp(Math.round(Math.log2(e.amt / table.s.boot + 1)) + 2, 2, 7));
        if (e.kind === 'raise') tone(990, { dur: 0.12, vol: 0.06, to: 1320 });
        break;
      }
      case 'pack':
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
      chipsOut(v, 14);
      setTimeout(() => world.celebrate(v.a, colorOf(slot)), 550);
    }
    sfx.win();
  }, delay * 1000);
  nextIn = NEXT_HAND_SECS + delay;
}

// ---- Chips in flight ---------------------------------------------------------------------------

const jitter = (r) => (Math.random() - 0.5) * r;
function chipsIn(v, n, delay = 0) {
  const from = spot.bank(v.a);
  for (let i = 0; i < n; i++) {
    anims.push({
      kind: 'chip', color: CHIP_COLORS[(Math.random() * CHIP_COLORS.length) | 0],
      x0: from.x + jitter(0.3), z0: from.z + jitter(0.2), x1: jitter(1.6), z1: jitter(1.2),
      t: -delay - i * 0.05, dur: 0.5, done: i === n - 1 ? () => clink() : null,
    });
  }
}
function chipsOut(v, n) {
  const to = spot.bank(v.a);
  for (let i = 0; i < n; i++) {
    anims.push({
      kind: 'chip', color: CHIP_COLORS[i % CHIP_COLORS.length],
      x0: jitter(1.6), z0: jitter(1.2), x1: to.x + jitter(0.6), z1: to.z + jitter(0.4),
      t: -i * 0.04, dur: 0.6, done: i % 3 === 0 ? () => clink() : null,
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
  draw(dt, now);
});

function update(dt, now) {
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
  for (const v of view.values()) if (v.win) v.win += dt;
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

const plates = hudEl('plates');
const tags = hudEl('tags');
const potEl = hudEl('pot');
const callEl = hudEl('caller');
const info = hudEl('corner limits');
const ranks = hudEl('corner ranks');
const hintEl = hudEl('bottom-hint');
const bannerEl = hudEl('win-banner');
const at = (x, y) => `left:${(x / 19.2).toFixed(2)}vw;top:${(y / 19.2).toFixed(2)}vw`;

function draw(dt, now) {
  const on = mode === 'table' && !!table;
  $('hud').classList.toggle('off', !on);
  if (!on) { world.draw({ now }, dt); return; }
  const done = table.phase === 'done';
  const seats = layout.map((slot) => {
    const p = table.seat(slot), v = view.get(slot);
    if (!p || !v) return null;
    const r = reveal[slot];
    return {
      slot, a: v.a, color: p.color, dealt: p.inHand ? Math.min(3, v.dealt) : 0, packed: p.packed, seen: p.seen,
      bank: p.chips <= 0 ? 0 : clamp(Math.round(Math.log2(p.chips / table.s.boot + 1) * 1.3), 1, 12),
      reveal: r && r.t > 0 ? r : null, winner: done && table.result?.winners.includes(slot) && v.win > 0,
      turn: live() && table.phase === 'bet' && table.current?.slot === slot, dealer: table.seats[table.dealer]?.slot === slot,
    };
  }).filter(Boolean);
  world.draw({
    seats, now,
    pile: potShown <= 0 ? 0 : clamp(Math.round(Math.log2(potShown / table.s.boot + 1) * 5), 1, 42),
    flying: anims.filter((a) => a.t >= 0).map((a) => ({ ...a, k: a.t / a.dur })),
  }, dt);
  drawHud(seats);
}

function plateHtml(slot) {
  const p = table.seat(slot), v = view.get(slot);
  if (!p || !v) return '';
  const isTurn = live() && table.phase === 'bet' && table.current?.slot === slot;
  const asked = table.phase === 'sideshow' && [table.pending.to, table.pending.from].some((i) => table.seats[i]?.slot === slot);
  const online = hub.players.get(slot)?.connected !== false && !p.away;
  const [word, cls] = !online ? ['Offline', 'grey'] : !p.inHand ? [table.busted(p) ? 'No chips' : 'Next hand', 'grey'] : p.packed ? ['Packed', 'red'] : p.seen ? ['Seen', 'gold'] : ['Blind', 'blue'];
  let last = '';
  if (p.inHand && p.last && table.phase !== 'done') {
    const L = p.last;
    last = `<em class="${L.kind}${v.y < 505 ? ' below' : ''}">${L.kind === 'pack' ? 'Pack' : L.kind === 'show' ? `Show ${fmt(L.amt)}` : L.kind === 'sideshow' ? `Side show ${fmt(L.amt)}` : `${L.blind ? 'Blind' : 'Chaal'}${L.kind === 'raise' ? ' ▲' : ''} ${fmt(L.amt)}`}</em>`;
  }
  // The ring around the badge is the turn timer.
  const k = isTurn && turnTotal ? Math.round(clamp(turnLeft / turnTotal, 0, 1) * 60) / 60 : 0;
  return `<div class="plate${isTurn || asked ? ' turn' : ''}${v.win ? ' win' : ''}${!online || p.packed || !p.inHand ? ' dim' : ''}" style="${at(v.x, v.y)};--c:${p.color}">
    <span class="ring" style="--k:${k};--t:${k > 0.5 ? '#6fe39a' : k > 0.25 ? GOLD : '#ff5a6e'}">${avatar(p.name, p.color)}</span>
    <span class="who"><b>${escapeHtml(p.name)}</b><i>${fmt(p.chips)}</i></span><u class="${cls}">${word}</u>${last}</div>`;
}

function drawHud(seats) {
  put(plates, layout.map(plateHtml).join(''));
  // Hand names under turned-over cards, and the side show question between two players.
  let html = seats.filter((s) => s.reveal?.t > 0.55).map((s) => {
    const c = spot.cards(s.a, 1), q = world.at(c.x, 0, c.z + 1.28);
    return `<p class="hand${s.winner ? ' won' : ''}" style="${at(q.x, q.y)}">${escapeHtml(reveal[s.slot].name)}</p>`;
  }).join('');
  if (table.phase === 'sideshow') html += `<p class="ask" style="${at(960, 372)}">${escapeHtml(nameOf(table.seats[table.pending.from]?.slot))} asks ${escapeHtml(nameOf(table.seats[table.pending.to]?.slot))} for a side show <b>${Math.max(0, Math.ceil(askLeft))}</b></p>`;
  put(tags, html);
  put(potEl, potShown >= 1 || live() ? `<small>Pot</small><b>${fmt(potShown)}</b>` : '');
  put(callEl, caller.text && table.phase === 'bet' && caller.t < 5 ? `<span style="--c:${caller.color}">${escapeHtml(caller.text)}</span>` : '');

  const l = limits(table.s);
  const rows = [['Boot', fmt(table.s.boot)], ['Chaal limit', fmt(l.chaalLimit)], ['Pot limit', fmt(l.potLimit)], ['Blind limit', table.s.maxBlinds ? `${table.s.maxBlinds} rounds` : 'None']];
  put(info, `<h3>Hand ${table.hand}</h3>${rows.map(([k, v]) => `<p><span>${k}</span><b>${v}</b></p>`).join('')}`);
  put(ranks, `<h3>Best hands</h3><ol>${['Trail', 'Pure sequence', 'Sequence', 'Color', 'Pair', 'High card'].map((n) => `<li>${n}</li>`).join('')}</ol>`);

  let hint = '';
  if (table.phase === 'done') hint = nextIn > 0 ? `Next hand in <b>${Math.ceil(nextIn)}</b>` : table.ready.length < 2 ? (table.s.rebuy ? 'Waiting for players with chips. Rebuy on your phone.' : 'Waiting for players with chips') : '';
  else if (table.phase === 'bet' && table.current) hint = `<b>${escapeHtml(table.current.name)}</b> to play · Blind ${fmt(table.stake)} · Chaal ${fmt(table.stake * 2)}`;
  put(hintEl, hint);
  put(bannerEl, banner && table.phase === 'done' ? `<div><h2>${escapeHtml(banner.title)}</h2><p>${escapeHtml(banner.sub)}</p></div>` : '');
}

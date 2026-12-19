// Teen Patti phone: your private cards, your chips and your moves.
// The TV decides everything; this page only shows state and sends taps.
import { PhoneShell, $, buzz, escapeHtml } from '../kit/phone.js';
import { OPTIONS, describe, arrange, rankLabel } from './rules.js';
import { cardHtml, suitSvg, isRed, fmt } from './cards.js';

const ui = new PhoneShell({ orientation: 'portrait' });
let st = null;
let stAt = 0;
let shownHand = 0;      // hand number whose cards are on screen
let shownCards = '';    // cards drawn face up
let lastChips = null;
let lastTurnMine = false;
let lastResultHand = 0;

const SETTINGS = [
  ['startChips', 'Starting chips', 'Everyone starts with this', (v) => fmt(v)],
  ['boot', 'Boot', 'Paid by all into the pot each hand', (v) => fmt(v)],
  ['chaalX', 'Chaal limit', 'Biggest single bet', (v, s) => (v ? fmt(s.boot * v) : 'No limit')],
  ['potX', 'Pot limit', 'At this pot, all players show', (v, s) => (v ? fmt(s.boot * v) : 'No limit')],
  ['maxBlinds', 'Blind limit', 'Blind rounds before you must look', (v) => (v ? `${v} rounds` : 'No limit')],
  ['turnSecs', 'Turn timer', 'Too slow and you pack', (v) => (v ? `${v} s` : 'Off')],
  ['rebuy', 'Rebuy', 'Broke players can buy in again', (v) => (v ? 'Allowed' : 'Off')],
];

ui.on('me', () => st && render());
ui.on('state', (m) => { st = m; stAt = performance.now(); render(); });
ui.on('peek', (m) => showPeek(m));
ui.connect();

// ---- Rendering --------------------------------------------------------------------------

function show(view) {
  for (const v of ['setup', 'table', 'final']) $(`v-${v}`).classList.toggle('hidden', v !== view);
}

function render() {
  if (st.mode === 'setup') renderSetup();
  else if (st.mode === 'final') renderFinal();
  else renderTable();
}

function renderSetup() {
  show('setup');
  $('ask').classList.add('hidden');
  ui.info('');
  const host = ui.isHost;
  const s = st.settings;
  $('setup-rows').innerHTML = SETTINGS.map(([k, label, help, f]) => {
    const list = OPTIONS[k];
    const i = list.indexOf(s[k]);
    const nextOk = i < list.length - 1 && !(k === 'boot' && list[i + 1] > s.startChips / 20);
    return `<div class="set" data-k="${k}">
      <div class="lbl">${label}<small>${help}</small></div>
      <div class="stepper${host ? '' : ' readonly'}">
        <button data-k="${k}" data-d="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Less">‹</button>
        <b>${escapeHtml(f(s[k], s))}</b>
        <button data-k="${k}" data-d="1" ${nextOk ? '' : 'disabled'} aria-label="More">›</button>
      </div></div>`;
  }).join('');
  $('deal').classList.toggle('hidden', !host);
  $('deal').disabled = st.players < 2;
  $('setup-note').innerHTML = host
    ? (st.players < 2 ? 'Waiting for at least <b>one more player</b> to join.' : `You're the host. Set the table, then deal for <b>${st.players} players</b>.`)
    : 'The <b>host</b> is setting the table. Cards come soon.';
}

$('setup-rows').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-k]');
  if (!b || !st || !ui.isHost) return;
  const k = b.dataset.k;
  const list = OPTIONS[k];
  const i = list.indexOf(st.settings[k]) + Number(b.dataset.d);
  if (i < 0 || i >= list.length) return;
  st.settings = { ...st.settings, [k]: list[i] };
  if (k === 'startChips' && st.settings.boot > list[i] / 20) {
    st.settings.boot = [...OPTIONS.boot].reverse().find((x) => x <= list[i] / 20) || OPTIONS.boot[0];
  }
  ui.send({ t: 'setup', key: k, value: list[i] });
  buzz(10);
  renderSetup();
  document.querySelector(`.set[data-k="${k}"]`)?.classList.add('bump');
});
$('deal').addEventListener('click', () => { buzz(30); ui.send({ t: 'deal' }); });

function renderTable() {
  show('table');
  const me = st.me;
  const live = st.phase === 'bet' || st.phase === 'sideshow';
  setChips(me ? me.chips : 0);
  $('pot').textContent = fmt(st.phase === 'done' ? st.result?.pot ?? 0 : st.pot);
  ui.info(st.hand ? `Hand ${st.hand}` : '');

  // Cards.
  const inHand = !!me?.inHand;
  const hand = $('hand');
  if (!inHand) {
    shownHand = 0; shownCards = '';
    hand.className = 'hand';
    hand.innerHTML = `<p class="empty">${me?.busted ? 'You are out of chips.' : 'You sit in from the<br><b>next hand</b>.'}</p>`;
    $('handname').textContent = '';
  } else {
    if (shownHand !== st.hand) {
      shownHand = st.hand; shownCards = '';
      hand.innerHTML = [0, 1, 2].map(() => '<div class="pcard in"><div class="inner"><div class="back"></div><div class="front"></div></div></div>').join('');
    }
    const cards = me.cards ? arrange(me.cards) : null;
    const key = cards ? cards.map((c) => `${c.r}${c.s}`).join() : '';
    if (key && key !== shownCards) {
      shownCards = key;
      [...hand.children].forEach((el, j) => {
        const f = el.querySelector('.front');
        f.innerHTML = cardHtml(cards[j]);
        f.classList.toggle('red', isRed(cards[j].s));
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('up')));
      });
      buzz(25);
    }
    hand.classList.toggle('packed', !!me.packed);
    $('handname').textContent = cards ? describe(cards) : me.packed ? '' : 'Playing blind';
  }

  // Status line.
  const mine = !!st.opts;
  const status = $('status');
  status.classList.toggle('mine', mine);
  let text = '';
  if (st.ask) text = `${st.ask.name} wants a side show`;
  else if (st.waitingAsk) text = `Waiting for ${st.waitingAsk} to answer…`;
  else if (mine) text = me.seen ? 'Your turn' : 'Your turn · playing blind';
  else if (live && me?.packed) text = 'You packed · watch the table';
  else if (live && st.turn) text = `${st.turn.name} is playing…`;
  else if (st.phase === 'done') text = st.result?.won ? 'You win this hand!' : 'Hand over';
  else text = 'Waiting for the next hand';
  $('status-text').textContent = text;
  status.classList.toggle('timed', !!(live && st.total && st.turn && !st.ask && !st.waitingAsk));
  status.style.color = mine ? '' : st.turn && live ? st.turn.color : '';
  if (mine && !lastTurnMine) buzz([60, 40, 60]);
  lastTurnMine = mine;

  // Actions.
  const canSee = inHand && !me.packed && !me.seen && live;
  $('see').classList.toggle('hidden', !canSee);
  $('actions').classList.toggle('hidden', !inHand || me.packed || !live);
  $('actions').classList.toggle('wait', !mine);
  const o = st.opts || {};
  const blind = mine ? o.blind : !me?.seen;
  setBtn('a-pack', mine, null);
  setBtn('a-chaal', mine && o.chaal != null, o.chaal ?? st.stake * (blind ? 1 : 2), blind ? 'Blind' : 'Chaal');
  setBtn('a-raise', mine && o.raise != null, o.raise ?? st.stake * (blind ? 2 : 4), blind ? 'Blind ×2' : 'Raise');
  const showable = mine && o.show != null;
  const sideable = mine && !!o.sideshow;
  $('a-show').classList.toggle('hidden', !showable);
  $('a-side').classList.toggle('hidden', !sideable);
  if (showable) setBtn('a-show', true, o.show);
  if (sideable) setBtn('a-side', true, o.sideshow.cost);

  // Between hands.
  const done = st.phase === 'done' || st.phase === 'idle';
  $('between').classList.toggle('hidden', !done);
  if (done) renderBetween();

  // Side show question.
  $('ask').classList.toggle('hidden', !st.ask);
  if (st.ask) $('ask-title').textContent = `${st.ask.name} asks you for a side show`;
}

function setBtn(id, on, amt, label) {
  const b = $(id);
  b.disabled = !on;
  if (label) b.querySelector('span').textContent = label;
  if (amt != null) b.querySelector('b').textContent = fmt(amt);
}

function setChips(n) {
  const el = $('chips');
  if (lastChips !== null && n > lastChips) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
  lastChips = n;
  el.textContent = fmt(n);
}

function mini(c) {
  return `<span class="mini${isRed(c.s) ? ' red' : ''}"><b>${rankLabel(c.r)}</b>${suitSvg(c.s)}</span>`;
}

function renderBetween() {
  const r = st.result;
  const me = st.me;
  let html = '';
  if (r) {
    const who = r.winners.map((w) => `<span style="color:${w.color}">${escapeHtml(w.name)}</span>`).join(' & ');
    html += `<h3>${r.won ? 'You win!' : `${who} ${r.winners.length > 1 ? 'split the pot' : 'wins'}`}</h3>`;
    html += `<p>${fmt(r.pot)} chips · ${r.reason === 'fold' ? 'everyone else packed' : escapeHtml(r.hand || '')}${r.reason === 'potlimit' ? ' · pot limit' : ''}</p>`;
    if (r.mine != null) html += `<div class="net ${r.mine >= 0 ? 'up' : 'down'}">${r.mine >= 0 ? '+' : '−'}${fmt(Math.abs(r.mine))}</div>`;
    if (r.hands.length) {
      html += `<div class="shown">${r.hands.map((h) => `<div><span class="who" style="color:${h.color}">${escapeHtml(h.name)}</span><span class="mini-hand">${h.cards.map(mini).join('')}</span><span class="what">${escapeHtml(h.hand)}</span></div>`).join('')}</div>`;
    }
    if (r.won && lastResultHand !== st.hand) { buzz([80, 60, 80, 60, 160]); }
    lastResultHand = st.hand;
  }
  $('result').innerHTML = html;
  $('result').classList.toggle('hidden', !html);
  const left = Math.max(0, st.nextIn - Math.floor((performance.now() - stAt) / 1000));
  $('next').innerHTML = left > 0 ? `Next hand in <b>${left}</b>`
    : !st.canDeal ? 'Waiting for at least 2 players with chips' : 'Ready for the next hand';
  $('rebuy').classList.toggle('hidden', !me?.canRebuy);
  $('rebuy').textContent = `Rebuy ${fmt(st.settings.startChips)}`;
  $('deal-now').classList.toggle('hidden', !(ui.isHost && st.canDeal));
  $('end').classList.toggle('hidden', !ui.isHost);
}

function renderFinal() {
  show('final');
  $('ask').classList.add('hidden');
  ui.info('');
  const rows = st.standings || [];
  const mySlot = ui.me?.slot;
  $('final-title').textContent = rows[0] ? `${rows[0].name} wins the table` : 'Standings';
  $('standings').innerHTML = rows.map((p, i) => `<li class="${p.slot === mySlot ? 'me' : ''}">
    <span class="rk">${i + 1}</span><span class="dot" style="background:${p.color};box-shadow:0 0 10px ${p.color}"></span>
    <span class="nm">${escapeHtml(p.name)}</span><span class="ch">${fmt(p.chips)}</span>
    <span class="nt net ${p.net >= 0 ? 'up' : 'down'}">${p.net >= 0 ? '+' : '−'}${fmt(Math.abs(p.net))}</span></li>`).join('');
  $('games').classList.toggle('hidden', !ui.isHost);
  $('again').classList.toggle('hidden', !ui.isHost);
  $('final-note').innerHTML = ui.isHost ? 'Open a new table with fresh chips, or go back to the games.' : 'Waiting for the <b>host</b>.';
}

// ---- Input ----------------------------------------------------------------------------------

$('actions').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b || b.disabled) return;
  buzz(b.dataset.a === 'pack' ? [30, 30, 30] : 25);
  ui.send({ t: 'act', a: b.dataset.a });
  // Wait for the TV, so a double tap can't bet twice.
  $('actions').classList.add('wait');
  for (const x of $('actions').querySelectorAll('button')) x.disabled = true;
});
const see = () => {
  if (!st?.me || st.me.seen || st.me.packed || !st.me.inHand) return;
  buzz(20);
  ui.send({ t: 'act', a: 'see' });
};
$('see').addEventListener('click', see);
$('hand').addEventListener('click', see);
$('accept').addEventListener('click', () => { ui.send({ t: 'act', a: 'accept' }); $('ask').classList.add('hidden'); buzz(25); });
$('deny').addEventListener('click', () => { ui.send({ t: 'act', a: 'deny' }); $('ask').classList.add('hidden'); buzz(25); });
$('rebuy').addEventListener('click', () => { ui.send({ t: 'rebuy' }); buzz(30); });
$('deal-now').addEventListener('click', () => { ui.send({ t: 'deal' }); buzz(30); });
$('end').addEventListener('click', () => {
  const b = $('end');
  if (b.dataset.sure) { ui.send({ t: 'end' }); return; }
  b.dataset.sure = '1';
  b.textContent = 'Tap again to end';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'End table'; }, 2500);
});
$('again').addEventListener('click', () => ui.send({ t: 'newtable' }));
$('games').addEventListener('click', () => ui.phone.exitToMenu());

function showPeek(m) {
  $('peek-title').innerHTML = m.won ? 'You win the side show' : 'You lose the side show';
  $('peek-title').style.color = m.won ? '' : 'var(--red)';
  $('peek-cards').className = 'mini-hand lg';
  $('peek-cards').innerHTML = arrange(m.cards).map(mini).join('');
  $('peek-name').innerHTML = `<span style="color:${m.color}">${escapeHtml(m.name)}</span> · ${escapeHtml(describe(m.cards))}`;
  $('peek').classList.remove('hidden');
  buzz(m.won ? [60, 40, 120] : [200]);
  clearTimeout(showPeek.timer);
  showPeek.timer = setTimeout(() => $('peek').classList.add('hidden'), 5000);
}
$('peek').addEventListener('click', () => $('peek').classList.add('hidden'));

// ---- Timers ---------------------------------------------------------------------------------

function tick() {
  requestAnimationFrame(tick);
  if (!st || st.mode !== 'table') return;
  const gone = (performance.now() - stAt) / 1000;
  if (st.total && st.turn) {
    const k = Math.max(0, (st.left - gone) / st.total);
    $('timer').firstElementChild.style.transform = `scaleX(${Math.min(1, k)})`;
  }
  if (st.ask) $('ask-bar').style.transform = `scaleX(${Math.max(0, (st.ask.left - gone) / 15)})`;
}
requestAnimationFrame(tick);

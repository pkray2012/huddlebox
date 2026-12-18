// Chess phone: your own copy of the board. Tap a piece, then where it goes.
import { PhoneShell, $, buzz } from '../kit/phone.js';
import { PIECES } from './pieces.js';

const ui = new PhoneShell({ orientation: 'portrait' });
let s = null;          // last state from the TV
let selected = -1;
let pendingPromo = null;

const svg = (p) => `<svg viewBox="0 0 100 100"><path class="${p === p.toUpperCase() ? 'w' : 'b'}-piece" fill-rule="evenodd" d="${PIECES[p.toLowerCase()]}"/></svg>`;

// 64 squares, created once. Black sees the board from their side.
for (let i = 0; i < 64; i++) $('board').insertAdjacentHTML('beforeend', '<div class="sq"></div>');
const cells = [...$('board').children];

function render() {
  if (!s) return;
  const flip = s.side === 'b';
  const board = s.board.split(',');
  const targets = selected >= 0 ? s.moves.filter((m) => m[0] === selected).map((m) => m[1]) : [];
  const king = board.indexOf(s.turn === 'w' ? 'K' : 'k');
  cells.forEach((el, k) => {
    const sq = flip ? 63 - k : k;
    const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
    el.className = `sq ${light ? 'l' : 'd'}`;
    el.dataset.sq = sq;
    if (s.last?.includes(sq)) el.classList.add('last');
    if (s.check && sq === king) el.classList.add('check');
    if (sq === selected) el.classList.add('sel');
    el.innerHTML = (board[sq] ? svg(board[sq]) : '') +
      (targets.includes(sq) ? (board[sq] ? '<i class="ring"></i>' : '<i class="dot"></i>') : '');
  });
  const me = s.side || 'w', them = me === 'w' ? 'b' : 'w';
  const fmt = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  for (const [id, side] of [['us', me], ['them', them]]) {
    $(id).querySelector('b').textContent = `${s.names[side]} (${side === 'w' ? 'White' : 'Black'})`;
    $(id).querySelector('.clock').textContent = fmt(s.clocks[side]);
    $(id).classList.toggle('turn', s.phase === 'play' && s.turn === side);
  }
  const mine = s.moves.length > 0;
  $('msg').textContent = s.phase !== 'play' ? '' : !s.side ? 'Watching' : mine ? (s.check ? 'Check! Your move' : 'Your move') : 'Waiting for opponent...';
  $('resign').classList.toggle('hidden', !(s.phase === 'play' && s.side));
}

$('board').addEventListener('click', (e) => {
  const el = e.target.closest('.sq');
  if (!el || !s?.moves.length) return;
  const sq = Number(el.dataset.sq);
  const board = s.board.split(',');
  const options = s.moves.filter((m) => m[0] === selected && m[1] === sq);
  if (selected >= 0 && options.length) {
    if (options.some((m) => m[2])) { pendingPromo = { from: selected, to: sq }; showPromo(board[selected]); return; }
    ui.send({ t: 'move', from: selected, to: sq });
    buzz(15);
    selected = -1;
  } else if (s.moves.some((m) => m[0] === sq)) {
    selected = sq === selected ? -1 : sq;
    buzz(8);
  } else selected = -1;
  render();
});

function showPromo(pawn) {
  const white = pawn === 'P';
  $('promo-pick').innerHTML = ['q', 'r', 'b', 'n'].map((p) => `<button data-p="${p}">${svg(white ? p.toUpperCase() : p)}</button>`).join('');
  $('promo').classList.remove('hidden');
}
$('promo-pick').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !pendingPromo) return;
  ui.send({ t: 'move', ...pendingPromo, promo: b.dataset.p });
  pendingPromo = null; selected = -1;
  $('promo').classList.add('hidden');
  render();
});

let confirmResign = 0;
$('resign').addEventListener('click', () => {
  if (Date.now() - confirmResign < 3000) { ui.send({ t: 'resign' }); return; }
  confirmResign = Date.now();
  $('resign').textContent = 'Tap again to resign';
  setTimeout(() => { $('resign').textContent = 'Resign'; }, 3000);
});

let wasMine = false;
ui.on('state', (m) => {
  const mine = m.moves.length > 0;
  if (mine && !wasMine) buzz([50, 40, 50]);
  wasMine = mine;
  if (s && (s.board !== m.board || !mine)) selected = -1;
  s = m;
  if (m.phase === 'lobby') ui.overlay('Chess for two. Others watch and play the winner.<small>Start when ready.</small>', { button: 'Start' });
  else if (m.phase === 'play') ui.hideOverlay();
  ui.info(m.side ? (m.side === 'w' ? 'White' : 'Black') : 'Watching');
  render();
});
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
ui.connect();

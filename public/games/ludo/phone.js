// Ludo phone: roll the die, then pick which token to move.
import { PhoneShell, $, Dice, buzz, escapeHtml } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const dice = new Dice($('dice'), () => ui.send({ t: 'roll' }));
let lastNeed = null;

ui.on('state', (m) => {
  if (m.phase === 'lobby') ui.overlay('Ludo for 2 to 4 players.<small>Start when everyone has joined.</small>', { button: 'Start' });
  else if (m.phase === 'play') ui.hideOverlay();
  ui.info(m.playing ? `${m.home}/4 home` : '');
  $('where').textContent = m.playing ? `${m.home} of 4 tokens home` : '';
  const turn = $('turn');
  turn.classList.toggle('mine', !!m.need);
  turn.style.color = m.need ? '' : m.turn?.color ?? '';
  if (m.phase !== 'play') { turn.textContent = ''; dice.enable(false, ''); $('choices').innerHTML = ''; return; }
  if (!m.playing) turn.textContent = 'Watching this game';
  else if (m.need === 'roll') turn.textContent = 'Your turn! Roll';
  else if (m.need === 'pick') turn.textContent = 'Pick a token';
  else turn.textContent = m.turn ? `${m.turn.name}'s turn` : '';
  dice.enable(m.need === 'roll', m.need === 'roll' ? undefined : dice.label.textContent);
  if (m.need && m.need !== lastNeed) buzz([60, 40, 60]);
  lastNeed = m.need;
  // Token buttons match the numbers glowing on the TV.
  $('choices').innerHTML = m.options.map((o) =>
    `<button data-i="${o.i}">Token ${o.i + 1}<small style="display:block;font-size:12px;font-weight:600;opacity:.75">${escapeHtml(o.label)}</small></button>`).join('');
});
$('choices').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  ui.send({ t: 'pick', i: Number(b.dataset.i) });
  $('choices').innerHTML = '';
  buzz(20);
});
ui.on('rolled', (m) => setTimeout(() => dice.show(m.n, `You rolled ${m.n}`), 500));
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
ui.connect();

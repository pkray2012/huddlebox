// Snakes & Ladders phone: a big die to roll when it's your turn.
import { PhoneShell, $, Dice, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'portrait' });
const dice = new Dice($('dice'), () => ui.send({ t: 'roll' }));
let wasMine = false;

ui.on('state', (m) => {
  if (m.phase === 'lobby') ui.overlay('Get ready to race to 100!<small>Start when everyone has joined.</small>', { button: 'Start' });
  else if (m.phase === 'play') ui.hideOverlay();
  $('where').innerHTML = m.square ? `You're on <b>${m.square}</b>` : 'At the start';
  ui.info(m.square ? `Square ${m.square}` : '');
  const turn = $('turn');
  turn.classList.toggle('mine', m.yours);
  if (m.phase !== 'play') { turn.textContent = ''; dice.enable(false); return; }
  if (!m.playing) { turn.textContent = 'Watching this game'; dice.enable(false, ''); return; }
  if (m.yours) {
    turn.textContent = 'Your turn!';
    dice.enable(true);
    if (!wasMine) buzz([60, 40, 60]);
  } else {
    turn.textContent = m.turn ? `${m.turn.name}'s turn` : '';
    turn.style.color = m.turn?.color ?? '';
    dice.enable(false, '');
  }
  if (m.yours) turn.style.color = '';
  wasMine = m.yours;
});
ui.on('rolled', (m) => setTimeout(() => dice.show(m.n, `You rolled ${m.n}`), 500));
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
ui.connect();

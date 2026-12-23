// Highway Rush phone: hold it sideways. Left thumb: lane left / right. Right thumb: Nitro.
import { PhoneShell, $, holdButton, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'landscape' });

// Lane buttons: one lane per tap; holding repeats after a short pause.
function laneButton(el, d) {
  let rep = null;
  const go = () => { ui.send({ t: 'lane', d }); buzz(12); };
  const down = (e) => {
    e.preventDefault();
    el.classList.add('down');
    go();
    clearTimeout(rep);
    rep = setTimeout(function again() { go(); rep = setTimeout(again, 170); }, 320);
  };
  const up = (e) => { e.preventDefault(); el.classList.remove('down'); clearTimeout(rep); };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
  el.addEventListener('mouseleave', up);
}
laneButton($('left'), -1);
laneButton($('right'), 1);

// Nitro: sent on press / release, and repeated so a lost message can't leave it stuck.
let nitro = false;
holdButton($('nitro'), (d) => { nitro = d; ui.send({ t: 'nitro', on: d ? 1 : 0 }); if (d) buzz(20); });
setInterval(() => ui.send({ t: 'nitro', on: nitro ? 1 : 0 }), 300);

// Laptop testing: arrow keys and space.
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.key === 'ArrowLeft') ui.send({ t: 'lane', d: -1 });
  if (e.key === 'ArrowRight') ui.send({ t: 'lane', d: 1 });
  if (e.key === ' ') { nitro = true; ui.send({ t: 'nitro', on: 1 }); }
});
addEventListener('keyup', (e) => { if (e.key === ' ') { nitro = false; ui.send({ t: 'nitro', on: 0 }); } });

let lastDanger = false;
ui.on('status', (m) => {
  $('pos').textContent = m.out ? 'Out' : ordinal(m.place);
  $('alive').textContent = `${m.alive} driving`;
  $('dist').textContent = `${m.dist} m`;
  $('charge').style.height = `${m.nitro * 100}%`;
  $('nitro').classList.toggle('empty', m.nitro <= 0);
  $('shield').classList.toggle('hidden', !m.shield);
  $('danger').classList.toggle('hidden', !m.danger);
  if (m.danger && !lastDanger) buzz([30, 40, 30]);
  lastDanger = m.danger;
  ui.info(m.out ? 'Busted' : `${m.dist} m`);
});
ui.on('phase', (m) => {
  if (m.phase === 'lobby') ui.overlay('Hold your phone sideways.<small>Left thumb: ◀ ▶ to change lanes. Right thumb: hold Nitro.</small>', { button: 'Start' });
  else if (m.phase === 'countdown' || m.phase === 'race') ui.hideOverlay();
});
ui.on('over', (m) => { buzz([80, 60, 80]); ui.overlay(m.text, { button: 'Play again' }); });
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
ui.connect();

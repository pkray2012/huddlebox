// Bumper Brawl phone: steer with a thumb stick, BOOST to ram.
import { PhoneShell, $, makeStick, holdButton, buzz } from '../kit/phone.js';

const ui = new PhoneShell({ orientation: 'landscape' });
const input = { t: 'in', mx: 0, my: 0, b: 0 };
let dirty = true;

makeStick($('drive'), (x, y) => { input.mx = +x.toFixed(2); input.my = +y.toFixed(2); dirty = true; });
holdButton($('boost'), (down) => { input.b = down ? 1 : 0; dirty = true; if (down) buzz(15); });

// Send at most 30 times a second, and only when something changed (plus a keep-alive).
let quiet = 0;
setInterval(() => {
  if (dirty || ++quiet > 15) { ui.send(input); dirty = false; quiet = 0; }
}, 33);

ui.on('status', (m) => {
  $('boost-fill').style.height = `${(1 - m.cd) * 100}%`;
  $('boost').classList.toggle('cooling', m.cd > 0);
  ui.info(`${m.wins} round${m.wins === 1 ? '' : 's'} won`);
  $('out').classList.toggle('hidden', m.alive || !m.live);
});
ui.on('out', (m) => {
  $('out-by').textContent = m.by ? `by ${m.by}` : 'Watch the edge!';
  buzz(300);
});
ui.on('bump', (m) => buzz(m.big ? 90 : 30));
ui.on('phase', (m) => {
  if (m.phase === 'play') ui.hideOverlay();
  else if (m.phase === 'lobby') ui.overlay('Drive around to warm up.<small>Tap outside this box to try the controls.</small>', { button: 'Start' });
  else if (m.phase === 'wait') ui.overlay(`${m.text}<small>Next round starting...</small>`);
  else if (m.phase === 'end') { buzz([60, 60, 60]); ui.overlay(m.text, { button: 'Play again' }); }
});
$('kit-overlay').addEventListener('click', (e) => { if (e.target.id === 'kit-overlay') ui.hideOverlay(); });
ui.connect();

// Highway Rush, TV side: one shared highway, everyone drives toward the sunset.
// Phones have left / right lane buttons and a Nitro pedal.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, tone, noise, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk,
} from '../kit/tv.js';
import { Chips, Big, countWord, hudEl, put } from '../kit/hud.js';
import { HighwaySim, RULES } from './sim.js';
import { World } from './world.js';
import { artReady } from '../kit/scenery.js';

const TITLE = 'Highway Rush';
const COLOR = NEON.orange;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    'Tap <b>◀ ▶</b> on your phone to change lanes',
    'Crash into traffic and you get <b>knocked back</b>',
    'Hold <b>Nitro</b> to surge ahead. Grab ⚡ to refill, ◆ for a shield',
    'Drop back to the <b>police</b> and you\'re busted. Last car driving wins',
  ],
});

const world = new World();
const hub = new Hub();
const sim = new HighwaySim(onEvent);
const wins = new Map();          // slot -> rounds won this session

let phase = 'lobby';             // lobby | countdown | race | end
let timer = 0;
let endIn = 0;
let quietJoins = true;

function onEvent(e) {
  if (e.type === 'crash') {
    noise({ dur: 0.25, vol: 0.2 }); tone(220, { dur: 0.3, vol: 0.08, to: 60, type: 'sawtooth' });
    world.crash(e.x, e.y);
    hub.send(e.slot, { t: 'buzz', p: [90, 40, 90] });
  }
  if (e.type === 'shield') { tone(900, { dur: 0.2, vol: 0.08, to: 400 }); world.ring(e.x, e.y, NEON.cyan); hub.send(e.slot, { t: 'buzz', p: 50 }); }
  if (e.type === 'pickup') {
    const col = e.kind === 'shield' ? NEON.cyan : NEON.yellow;
    tone(e.kind === 'shield' ? 700 : 520, { dur: 0.15, vol: 0.06, to: 1100 }); world.ring(e.x, e.y, col);
    hub.send(e.slot, { t: 'buzz', p: 20 });
  }
  if (e.type === 'bump') { noise({ dur: 0.06, vol: 0.1 }); world.sparks(e.x, e.y); for (const s of e.slots) hub.send(s, { t: 'buzz', p: 30 }); }
  if (e.type === 'out') {
    const c = sim.cars.get(e.slot);
    sfx.bad(); noise({ dur: 0.4, vol: 0.22 });
    world.wreck(e.x, e.y, c?.color || '#ffffff');
    if (c) { toast(`${c.name} is busted`, c.color); hub.send(e.slot, { t: 'notice', text: 'Busted! Watch the rest', color: c.color, ms: 3000 }); }
  }
}

// ---- Flow -------------------------------------------------------------------------------------

const lobbyHint = () => 'Press <b>Start</b> on any phone (or OK on the remote)';

function setPhase(next) {
  phase = next;
  sim.racing = next === 'race';
  renderLobby(next === 'lobby', hub.players, { hint: lobbyHint(), note: (p) => (wins.get(p.slot) ? ` <small>${wins.get(p.slot)} 🏆</small>` : '') });
  if (next !== 'end') hideResults();
  hub.broadcast({ t: 'phase', phase: next });
}

function start() {
  if (phase === 'countdown' || phase === 'race' || sim.cars.size === 0) return;
  sim.reset();
  world.clear();
  endIn = 0;
  timer = 3.999;
  setPhase('countdown');
}

function finish() {
  const order = sim.standings().filter((c) => c.place || !c.out);
  const solo = sim.starters < 2;
  const top = order[0];
  const winner = !solo && top && !top.out ? top : null;
  if (winner) wins.set(winner.slot, (wins.get(winner.slot) || 0) + 1);
  const title = solo ? `${Math.round(top?.dist || 0)} m` : winner ? `${winner.name} wins!` : 'Everyone got busted!';
  showResults({
    title, color: winner ? winner.color : solo && top ? top.color : NEON.text,
    columns: ['Distance', 'Crashes', 'Wins'],
    rows: order.map((c, i) => ({ name: c.name, color: c.color, cells: [`${Math.round(c.dist)} m`, String(c.crashes), String(wins.get(c.slot) || 0)], first: i === 0 && (!!winner || solo) })),
  });
  setPhase('end');
  hub.broadcast({ t: 'over', text: title });
  if (winner) sfx.win();
}

// ---- Players ------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  sim.addCar(p.slot, p.name, p.color);       // out until the next start
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  hub.send(p.slot, { t: 'phase', phase });
  if (phase === 'lobby') { sim.reset(); setPhase('lobby'); }
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase }); });
hub.on('lost', (p) => { sim.setNitro(p.slot, false); toast(`${p.name} lost connection...`, p.color); });
hub.on('leave', (p) => {
  sim.removeCar(p.slot);
  wins.delete(p.slot);
  toast(`${p.name} left`, p.color);
  if (sim.cars.size === 0 && phase !== 'lobby') { setPhase('lobby'); return; }
  if (phase === 'lobby') { sim.reset(); setPhase('lobby'); }
});
hub.on('lane', (slot, m) => { if (phase === 'race') sim.steer(slot, m.d); });
hub.on('nitro', (slot, m) => sim.setNitro(slot, phase === 'race' && m.on));
hub.on('start', () => start());
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
await artReady(); // the drawings, so they're there when the loading screen goes away
hub.connect();
setPhase('lobby');

// Phone dashboard.
setInterval(() => {
  const order = sim.standings();
  const alive = sim.alive.length;
  order.forEach((c, i) => hub.send(c.slot, {
    t: 'status', place: i + 1, of: order.length, alive, out: c.out, nitro: +c.nitro.toFixed(2),
    shield: c.shield, dist: Math.round(c.dist), danger: !c.out && c.x < 260,
  }));
}, 150);

// ---- Loop ------------------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'countdown') {
    const before = Math.ceil(timer);
    timer -= dt;
    if (Math.ceil(timer) !== before && timer > 0) sfx.tick();
    if (timer <= 0) { sfx.go(); setPhase('race'); }
  }
  const steps = Math.ceil(dt / (1 / 120));
  for (let i = 0; i < steps; i++) sim.update(dt / steps);
  if (phase === 'race') {
    const alive = sim.alive.length;
    const over = sim.starters < 2 ? alive === 0 : alive <= 1;
    if (over && endIn === 0) endIn = 1.6;
    if (endIn > 0) { endIn -= dt; if (endIn <= 0) { endIn = 0; finish(); } }
  }
  world.draw(sim, dt, now, phase);
  drawHud();
});

// ---- HUD -------------------------------------------------------------------------------------

const chips = new Chips('top');
const big = new Big();
const speedo = hudEl('speedo');
const danger = hudEl('vignette danger');

function drawHud() {
  const order = phase === 'lobby' ? [] : sim.standings().filter((c) => c.place || !c.out);
  chips.set(order.map((c, i) => ({
    rank: i + 1, name: c.name, color: c.color, dim: c.out, hot: c.nitroOn && c.nitro > 0,
    sub: c.out ? 'Busted' : `${Math.round(c.dist / 10) * 10} m`,
    extra: c.out ? '' : `<i class="tank" style="--n:${Math.round(c.nitro * 20) * 5}%"></i>`,
  })));
  const kmh = Math.round(sim.speed / 5);
  speedo.classList.toggle('hidden', phase === 'lobby');
  put(speedo, `<b>${kmh}</b><span>km/h</span>`);
  danger.classList.toggle('on', phase === 'race' && sim.alive.some((c) => c.x < 260));
  if (phase === 'countdown') { const w = countWord(timer); big.set(w, w === 'GO!' ? NEON.green : COLOR); } else big.set('');
}

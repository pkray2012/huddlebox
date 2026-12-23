// Bumper Brawl, TV side: rounds and scoring (world.js draws it).
// Flow: lobby (warm-up, nobody falls) -> countdown -> round -> short pause -> ... -> results.

import { Hub } from '/sdk/tv.js';
import {
  NEON, loop, sfx, tone, noise, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, unlockAudio, escapeHtml,
} from '../kit/tv.js';
import { Chips, Big, countWord, hudEl, put } from '../kit/hud.js';
import { World } from './world.js';
import { BumperSim, ARENA, RULES } from './sim.js';

const TITLE = 'Bumper Brawl';
const COLOR = NEON.pink;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    '<b>Steer</b> with your left thumb',
    '<b>Boost</b> to ram: boosting cars hit 3x harder',
    'The arena <b>shrinks</b>. Last one on it wins the round',
    `First to <b>${RULES.roundsToWin} rounds</b> wins`,
  ],
});

const world = new World();
const hub = new Hub();

const sim = new BumperSim((e) => {
  if (e.type === 'bump') {
    const big = e.power > 600;
    world.bump(e.x, e.y, big);
    if (big) noise({ dur: 0.12, vol: 0.2 }); else tone(180, { dur: 0.06, vol: 0.08, type: 'triangle' });
    for (const s of e.slots) hub.send(s, { t: 'bump', big });
  } else if (e.type === 'boost') {
    tone(240, { dur: 0.18, vol: 0.06, to: 520, type: 'sawtooth' });
  } else if (e.type === 'out') {
    world.knockOut(e.x, e.y, e.color);
    sfx.bad();
    const by = e.by != null ? sim.pods.get(e.by) : null;
    hub.send(e.slot, { t: 'out', by: by?.name ?? null });
    const p = sim.pods.get(e.slot);
    feed.push({ text: by ? `${by.name} bumped off ${p?.name}` : `${p?.name} fell off`, color: by?.color ?? p?.color, t: 4 });
    if (feed.length > 4) feed.shift();
  }
});

// ---- Flow -------------------------------------------------------------------

let phase = 'lobby';   // lobby | countdown | play | wait | end
let timer = 0;         // countdown / pause seconds left
let round = 0;
let banner = '';
const feed = [];

function setPhase(next, text = '') {
  phase = next;
  sim.live = next === 'play';
  const phonePhase = next === 'countdown' ? 'play' : next;
  hub.broadcast({ t: 'phase', phase: phonePhase, text });
  renderLobby(next === 'lobby', hub.players, { hint: lobbyHint() });
  if (next !== 'end') hideResults();
}

const lobbyHint = () => (sim.pods.size < 2
  ? 'Needs at least 2 players. Scan the QR code from the games menu to join.'
  : 'Warm up, then press <b>Start</b> on any phone (or OK on the remote)');

function startMatch() {
  if (phase !== 'lobby' && phase !== 'end') return;
  if (sim.pods.size < 2) { toast('Bumper Brawl needs at least 2 players', NEON.yellow); return; }
  unlockAudio();
  for (const p of sim.pods.values()) { p.wins = 0; p.knockouts = 0; }
  round = 0;
  nextRound();
}

function nextRound() {
  round++;
  sim.resetRound();
  timer = 3.999;
  feed.length = 0;
  setPhase('countdown');
}

function roundOver() {
  const left = sim.alive();
  const winner = left.length === 1 ? left[0] : null;
  if (winner) { winner.wins++; winner.place = 1; }
  banner = winner ? `${winner.name} takes round ${round}` : `Round ${round}: nobody survived`;
  if (winner) { world.cheer(winner.x, winner.y, winner.color); sfx.good(); }
  const champ = [...sim.pods.values()].find((p) => p.wins >= RULES.roundsToWin);
  if (champ) { endMatch(champ); return; }
  timer = 2.5;
  setPhase('wait', banner);
}

function endMatch(champ, reason = '') {
  const ranked = [...sim.pods.values()].sort((a, b) => b.wins - a.wins || b.knockouts - a.knockouts);
  const text = champ ? `${champ.name} wins!` : reason || 'Match over';
  showResults({
    title: text, color: champ?.color ?? NEON.text,
    columns: ['Rounds', 'Bump-offs'],
    rows: ranked.map((p, i) => ({ name: p.name, color: p.color, cells: [p.wins, p.knockouts], first: i === 0 && !!champ })),
  });
  sfx.win();
  setPhase('end', text);
}

// ---- Players ------------------------------------------------------------------

hub.on('join', (p) => {
  // Mid-round joiners watch until the next round.
  const pod = sim.addPod(p.slot, p.name, p.color, phase === 'lobby' || phase === 'end');
  if (phase === 'lobby') sim.resetRound();
  if (!quietJoins) toast(`${p.name} joined${pod.alive ? '' : ' (next round)'}`, p.color);
  hub.send(p.slot, { t: 'phase', phase: phase === 'countdown' ? 'play' : phase, text: banner });
  renderLobby(phase === 'lobby', hub.players, { hint: lobbyHint() });
});
// Players already in the room arrive as joins on start: don't toast those.
let quietJoins = true;
hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); hub.send(p.slot, { t: 'phase', phase: phase === 'countdown' ? 'play' : phase, text: banner }); });
hub.on('lost', (p) => { sim.setInput(p.slot, {}); toast(`${p.name} lost connection...`, p.color); });
hub.on('leave', (p) => {
  sim.removePod(p.slot);
  toast(`${p.name} left`, p.color);
  renderLobby(phase === 'lobby', hub.players, { hint: lobbyHint() });
  if ((phase === 'play' || phase === 'countdown' || phase === 'wait') && sim.pods.size < 2) {
    const last = [...sim.pods.values()][0];
    endMatch(last, 'Everyone else left');
  }
});
hub.on('input', (slot, msg) => sim.setInput(slot, msg));
hub.on('start', () => startMatch());
addEventListener('keydown', (e) => { if (isOk(e)) startMatch(); });
await world.ready; // the pictures, so they're there when the loading screen goes away
hub.connect();
setPhase('lobby');

// Phone status: boost cooldown, alive, wins.
setInterval(() => {
  for (const p of sim.pods.values()) {
    hub.send(p.slot, { t: 'status', cd: +(p.cooldown / RULES.boostCooldown).toFixed(2), alive: p.alive, live: sim.live, wins: p.wins });
  }
}, 100);

// ---- Loop ------------------------------------------------------------------------

loop((dt, now) => {
  if (phase === 'countdown') {
    const before = Math.ceil(timer);
    timer -= dt;
    if (Math.ceil(timer) !== before && timer > 0) sfx.tick();
    if (timer <= 0) { sfx.go(); setPhase('play'); }
  } else if (phase === 'wait') {
    timer -= dt;
    if (timer <= 0) nextRound();
  }
  if (phase !== 'countdown') {
    const steps = Math.ceil(dt / (1 / 120));
    for (let i = 0; i < steps; i++) sim.update(dt / steps);
  }
  if (phase === 'play' && sim.alive().length <= 1 && sim.pods.size >= 2) roundOver();
  for (const f of feed) f.t -= dt;
  while (feed.length && feed[0].t <= 0) feed.shift();
  world.draw(sim, dt, now, phase);
  drawHud();
});

// ---- HUD ---------------------------------------------------------------------------

const chips = new Chips('bottom');
const big = new Big();
const roundTag = hudEl('round-tag');
const feedEl = hudEl('feed');

function drawHud() {
  const inMatch = phase !== 'lobby';
  chips.set(!inMatch ? [] : [...sim.pods.values()].sort((a, b) => a.slot - b.slot).map((p) => ({
    name: p.name, color: p.color, dim: !p.alive && phase === 'play',
    sub: `<i class="pips">${Array.from({ length: RULES.roundsToWin }, (_, w) => `<u class="${w < p.wins ? 'on' : ''}"></u>`).join('')}</i>`,
  })));
  const warn = phase === 'play' && sim.roundTime > RULES.shrinkAfter - 3 && sim.radius > ARENA.minR;
  put(roundTag, !inMatch ? '' : `<b>Round ${round}</b>${warn ? `<span>${sim.roundTime < RULES.shrinkAfter ? 'The edge is about to crumble!' : 'The edge is crumbling!'}</span>` : ''}`);
  put(feedEl, feed.map((f) => `<p style="--c:${f.color}">${escapeHtml(f.text)}</p>`).join(''));
  big.el.classList.toggle('text', phase === 'wait');
  if (phase === 'countdown') { const w = countWord(timer); big.set(w, w === 'GO!' ? NEON.green : COLOR); }
  else if (phase === 'wait') big.set(banner, NEON.yellow);
  else big.set('');
}

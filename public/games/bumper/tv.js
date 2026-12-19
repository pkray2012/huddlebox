// Bumper Brawl, TV side: rounds, scoring and the neon renderer.
// Flow: lobby (warm-up, nobody falls) -> countdown -> round -> short pause -> ... -> results.

import { Hub } from '/sdk/tv.js';
import {
  W, H, NEON, createStage, loop, backdrop, glow, withAlpha, Particles, sfx, tone, noise,
  mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, unlockAudio,
} from '../kit/tv.js';
import { BumperSim, ARENA, RULES } from './sim.js';

const TITLE = 'Bumper Brawl';
const COLOR = NEON.pink;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    '<b>Steer</b> with your left thumb',
    '<b>Boost</b> to ram: boosting pods hit 3x harder',
    'The disc <b>shrinks</b>. Last one on it wins the round',
    `First to <b>${RULES.roundsToWin} rounds</b> wins`,
  ],
});

const { ctx } = createStage(document.getElementById('stage'));
const bg = backdrop({ tint: COLOR });
const fx = new Particles(500);
const hub = new Hub();
let shake = 0;

const sim = new BumperSim((e) => {
  if (e.type === 'bump') {
    const big = e.power > 600;
    fx.burst(e.x, e.y, '#ffffff', big ? 16 : 6, big ? 420 : 220, 0.35);
    if (big) { shake = Math.max(shake, 8); noise({ dur: 0.12, vol: 0.2 }); } else tone(180, { dur: 0.06, vol: 0.08, type: 'triangle' });
    for (const s of e.slots) hub.send(s, { t: 'bump', big });
  } else if (e.type === 'boost') {
    tone(240, { dur: 0.18, vol: 0.06, to: 520, type: 'sawtooth' });
  } else if (e.type === 'out') {
    fx.burst(e.x, e.y, e.color, 40, 520, 0.8);
    fx.ring(e.x, e.y, e.color, 160, 0.5);
    shake = Math.max(shake, 12);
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
  if (winner) { fx.ring(winner.x, winner.y, winner.color, 220, 0.8); sfx.good(); }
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
  fx.update(dt);
  for (const f of feed) f.t -= dt;
  while (feed.length && feed[0].t <= 0) feed.shift();
  draw(dt, now);
});

// ---- Rendering ---------------------------------------------------------------------

function draw(dt, now) {
  ctx.save();
  if (shake > 0.2) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= Math.pow(0.02, dt); } else shake = 0;
  ctx.drawImage(bg, 0, 0);
  drawDisc(now);
  drawPods(now);
  fx.draw(ctx);
  ctx.restore();
  drawHud();
}

function drawDisc(now) {
  const { cx, cy } = ARENA;
  const r = sim.radius;
  const shrinking = sim.live && sim.roundTime > RULES.shrinkAfter && r > ARENA.minR;
  // Where the edge used to be (fades out).
  if (r < ARENA.r) {
    ctx.beginPath(); ctx.arc(cx, cy, ARENA.r, 0, Math.PI * 2);
    ctx.strokeStyle = withAlpha(COLOR, 0.08); ctx.lineWidth = 2; ctx.setLineDash([12, 18]); ctx.stroke(); ctx.setLineDash([]);
  }
  // Floor.
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, '#1b1440');
  grad.addColorStop(1, '#0d0a24');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // Rings and spokes, rotating slowly.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(now * 0.08);
  ctx.strokeStyle = withAlpha(NEON.cyan, 0.12); ctx.lineWidth = 2;
  for (let k = 90; k < r; k += 90) { ctx.beginPath(); ctx.arc(0, 0, k, 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath();
  for (let a = 0; a < 12; a++) { const t = (a / 12) * Math.PI * 2; ctx.moveTo(Math.cos(t) * 40, Math.sin(t) * 40); ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); }
  ctx.stroke();
  ctx.restore();
  // Edge: pulses red while shrinking.
  const edge = shrinking ? (Math.sin(now * 10) > 0 ? NEON.red : NEON.orange) : COLOR;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha(edge, 0.25); ctx.lineWidth = 22; ctx.stroke();
  ctx.strokeStyle = edge; ctx.lineWidth = 5; ctx.stroke();
}

function drawPods(now) {
  const R = RULES.podR;
  for (const p of sim.pods.values()) {
    if (!p.alive) {
      // Falling: shrink and fade as it drops off the edge.
      const k = p.falling / RULES.fallTime;
      if (k >= 1) continue;
      ctx.globalAlpha = 1 - k;
      ctx.beginPath(); ctx.arc(p.x + p.vx * p.falling * 0.3, p.y + p.vy * p.falling * 0.3, R * (1 - k * 0.8), 0, Math.PI * 2);
      ctx.fillStyle = p.color; ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }
    const sp = Math.hypot(p.vx, p.vy);
    if (p.boostLeft > 0 || sp > 600) fx.burst(p.x, p.y, p.color, 1, 60, 0.3);
    glow(ctx, p.x, p.y, p.color, R * (p.boostLeft > 0 ? 3.4 : 2.4));
    // Body.
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
    ctx.fillStyle = '#0b0f1a'; ctx.fill();
    ctx.strokeStyle = p.color; ctx.lineWidth = 6; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(p.color, 0.85); ctx.fill();
    // Nose shows which way it's going.
    if (sp > 30) {
      const a = Math.atan2(p.vy, p.vx);
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 9, a - 0.35, a + 0.35);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
    }
    // Boost ready ring.
    if (p.cooldown > 0) {
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 16, -Math.PI / 2, -Math.PI / 2 + (1 - p.cooldown / RULES.boostCooldown) * Math.PI * 2);
      ctx.strokeStyle = withAlpha(p.color, 0.4); ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = p.color;
    ctx.fillText(p.name, p.x, p.y - R - 22);
  }
}

function drawHud() {
  ctx.textBaseline = 'alphabetic';
  if (phase !== 'lobby') {
    ctx.textAlign = 'center';
    ctx.font = '800 40px system-ui, sans-serif';
    ctx.fillStyle = NEON.text;
    ctx.fillText(`ROUND ${round}`, ARENA.cx, 62);
    // Win pips per player along the top.
    const list = [...sim.pods.values()].sort((a, b) => a.slot - b.slot);
    const gap = Math.min(220, (W - 200) / Math.max(1, list.length));
    list.forEach((p, i) => {
      const x = W / 2 + (i - (list.length - 1) / 2) * gap;
      ctx.globalAlpha = p.alive || phase !== 'play' ? 1 : 0.35;
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillStyle = p.color;
      ctx.fillText(p.name, x, 1010);
      for (let w = 0; w < RULES.roundsToWin; w++) {
        const px = x + (w - (RULES.roundsToWin - 1) / 2) * 26;
        ctx.beginPath(); ctx.arc(px, 1036, 8, 0, Math.PI * 2);
        if (w < p.wins) { ctx.fillStyle = p.color; ctx.fill(); } else { ctx.strokeStyle = withAlpha(p.color, 0.5); ctx.lineWidth = 2; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    });
    if (phase === 'play' && sim.roundTime > RULES.shrinkAfter - 3 && sim.radius > ARENA.minR) {
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillStyle = NEON.orange;
      ctx.fillText(sim.roundTime < RULES.shrinkAfter ? 'The disc is about to shrink!' : 'Shrinking!', W / 2, 104);
    }
  }
  // Knock-off feed.
  ctx.textAlign = 'right';
  ctx.font = '600 24px system-ui, sans-serif';
  feed.forEach((f, i) => {
    ctx.globalAlpha = Math.min(1, f.t);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, W - 40, 150 + i * 34);
  });
  ctx.globalAlpha = 1;

  if (phase === 'countdown' || phase === 'wait') {
    ctx.fillStyle = 'rgba(5,7,15,0.35)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    if (phase === 'countdown') {
      const n = Math.ceil(timer) - 1;
      ctx.font = '900 200px system-ui, sans-serif';
      ctx.fillStyle = COLOR;
      ctx.fillText(n > 0 ? String(n) : 'GO!', ARENA.cx, 620);
    } else {
      ctx.font = '800 64px system-ui, sans-serif';
      ctx.fillStyle = NEON.text;
      ctx.fillText(banner, ARENA.cx, 560);
    }
  }
}

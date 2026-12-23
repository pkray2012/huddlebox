// Sixer Smash, TV side: runs the match. Two players at a time, two overs each. The bowler picks
// a ball in secret on their phone and times the release; the batter swipes when the ball arrives.
// The rules are in engine.js, the picture in world.js.

import { Hub } from '/sdk/tv.js';
import { NEON, loop, sfx, mountTvChrome, renderLobby, showResults, hideResults, toast, isOk, escapeHtml } from '../kit/tv.js';
import { Big, hudEl, put, avatar } from '../kit/hud.js';
import { World, RUNUP } from './world.js';
import { SWING, BOWL_STRIDE } from './people.js';
import { RULES, WINDOW, BALLS, FIELDS, RUN_START, RUN_TIME, bowl, shot, field, canRisk, madeIt, runTime, overs, clamp, Match, Bot } from './engine.js';
import * as sound from './sound.js';

const TITLE = 'Sixer Smash', COLOR = '#ff7a3d', CPU = '#9fb0d8';
const PICK_TIME = 14;            // seconds to pick a ball before one is bowled for you
const TOSS_TIME = 9;

mountTvChrome({
  title: TITLE, color: COLOR, side: true,
  how: [
    `Two players, <b>${RULES.balls / RULES.overBalls} overs</b> and <b>${RULES.wickets} wickets</b> each. Most runs wins`,
    '<b>Bowl:</b> choose a ball and where it lands, then tap <b>Release</b> in the green',
    '<b>Bat:</b> swipe where you want to hit as the ball reaches you',
    '<b>Loft</b> clears the rope for six, but it can be caught',
  ],
});

const world = new World();
await world.ready;
const hub = new Hub();

let phase = 'lobby';             // lobby | toss | ready | runup | flight | dead | play | after | break | end
let since = 0;                   // when this phase started
let match = null;
let queue = [];                  // slots waiting for a turn; the front two play
const wins = new Map();
const delay = new Map();         // slot -> how late this player's swings usually arrive (TV and phone delay)
let toss = null;
let ball = null;                 // everything about the ball being bowled
let setting = 'normal';
let result = null;               // { text, color, small }
let next = 'ball';
let quietJoins = true;

const now = () => performance.now() / 1000;
const seat = (p) => ({ slot: p.slot, name: p.name, color: p.color });
const cpu = () => ({ slot: -1, name: 'Computer', color: CPU });
const isBot = (side) => side.slot < 0;
const lagOf = (slot) => Math.min(0.15, (hub.players.get(slot)?.lag || 0) / 2000);

// ---- Flow -----------------------------------------------------------------------------------------

function go(name) {
  phase = name; since = now();
  renderLobby(name === 'lobby', hub.players, {
    hint: hub.players.size < 2 ? 'Playing alone? You\'ll face the <b>Computer</b>. Press <b>Start</b> on your phone (or OK)' : `Press <b>Start</b> on any phone (or OK on the remote)${hub.players.size > 2 ? '. Winner stays on' : ''}`,
    note: (p) => (wins.get(p.slot) ? ` <small>${wins.get(p.slot)} 🏆</small>` : ''),
  });
  if (name !== 'end') hideResults();
  tellAll();
}

function start() {
  if ((phase !== 'lobby' && phase !== 'end') || !hub.players.size) return;
  if (phase === 'end' && now() - since < 0.8) return;
  queue = queue.filter((s) => hub.players.has(s));
  for (const s of [...hub.players.keys()].sort((a, b) => a - b)) if (!queue.includes(s)) queue.push(s);
  const pair = queue.slice(0, 2).map((s) => seat(hub.players.get(s)));
  if (pair.length < 2) pair.push(cpu());
  match = null; setting = 'normal'; ball = null; result = null;
  toss = { pair, by: Math.random() < 0.5 ? 0 : 1 };
  world.setSides(pair[0].color, pair[1].color); world.setField(setting); world.newBall();
  sfx.go();
  go('toss');
}

function tossed(choice) {
  if (phase !== 'toss' || !toss) return;
  const first = choice === 'bat' ? toss.by : 1 - toss.by;
  match = new Match(toss.pair, first);
  result = { text: `${match.bat.name} bats first`, color: match.bat.color, small: `${RULES.balls} balls, ${RULES.wickets} wickets` };
  startInnings();
  next = 'ball';
  go('break');
}

function startInnings() {
  world.setSides(match.bat.color, match.bowl.color);
  setting = isBot(match.bowl) ? Bot.setting() : 'normal';
  world.setField(setting); world.newBall();
}

function newBall() {
  world.newBall(); world.slow = 1; world.hot = false;
  if (isBot(match.bowl) && match.bat.balls % 3 === 0) { setting = Bot.setting(); world.setField(setting); }
  ball = { bot: isBot(match.bowl) ? now() + 1.6 : null };
  result = null;
  go('ready');
}

function runup(pick) {
  Object.assign(ball, { pick, at: now(), release: null });
  world.runup();
  go('runup');
  if (!isBot(match.bat)) hub.send(match.bat.slot, { t: 'coming' });
}

/** The release is in: work out the ball and let it go at the end of the stride. */
function letGo(q, no) {
  const d = bowl({ ...ball.pick, q }), t = now(), leave = Math.max(ball.at + RUNUP, t + BOWL_STRIDE + 0.03);
  Object.assign(ball, { d, no, leave, contact: leave + d.contactT, swing: null });
  world.release(d, leave - t);
  if (isBot(match.bat)) { ball.botSwing = Bot.swing(d, { need: match.need, balls: match.ballsLeft }); if (ball.botSwing) ball.botAt = ball.contact + Math.min(ball.botSwing.dt, 0) - 0.02; }
  phase = 'flight'; since = t;
  if (q > 0.95) hub.send(match.bowl.slot, { t: 'notice', text: 'Perfect release!', color: NEON.green });
}

/** The batter's swing. `dt` is how late it was, in seconds. */
function swing(s, dt) {
  if (ball.swing) return;
  ball.swing = { angle: s.angle, loft: s.loft, block: s.block, dt };
  world.slow = 1;
  const wait = ball.contact - now();
  // Far too early: the bat goes through long before the ball gets there.
  world.swingBat(ball.swing, dt < -WINDOW - 0.05 ? SWING : Math.max(0.03, wait));
  if (!s.block) sound.whoosh();
  if (wait <= 0) meet();
}

/** Bat and ball: hit or miss. */
function meet() {
  const { d } = ball, s = shot(d, ball.swing);
  ball.shot = s; world.slow = 1;
  if (!s.hit) { phase = 'dead'; since = now(); tellAll(); return; }
  const play = field(s, d.contact, setting);
  ball.play = play; ball.hitAt = now(); ball.runs = play.safe || 0; ball.finish = ball.runs ? runTime(ball.runs) : 0; ball.risk = false;
  world.hot = s.power > 0.85;
  world.startPlay(play, d, s.power); world.setRuns(ball.runs);
  sound.crack(s.power);
  sound.cheer(0.25 + s.power * 0.35, 1.2);
  if (!isBot(match.bat)) hub.send(match.bat.slot, { t: 'buzz', p: s.power > 0.8 ? [25, 25, 60] : 30 });
  if (isBot(match.bat) && !play.caught && !play.rope && Math.random() < 0.3) ball.botRun = now() + 0.8;
  go('play');
}

/** When one more run would be done, if they decide at this time. */
const nextFinish = (t) => Math.max(t, ball.finish || RUN_START) + RUN_TIME;
/** Go for one more run than is safe. */
function oneMore() {
  const p = ball?.play, t = now() - ball?.hitAt;
  if (phase !== 'play' || !p || ball.risk || ball.runs >= 3 || t >= p.back || !canRisk(p, nextFinish(0))) return;
  ball.finish = nextFinish(t);
  ball.risk = true;
  ball.runs++;
  world.setRuns(ball.runs); world.lateThrow = p.late;
  tellAll();
}

function call(o, text, color, small, mood) {
  const free = match.freeHit;
  const saved = o.out && o.out !== 'Run out' && (free || ball.no || o.wide);
  if (saved) { text = ball.no ? 'NO BALL' : 'FREE HIT'; color = NEON.yellow; small = `${o.out}, but not out!`; mood = null; }
  next = match.score({ ...o, noBall: ball.no });
  result = { text, color, small };
  if (ball.no && !saved) result.small = `No ball: 1 extra, and the next one is a free hit`;
  world.setMood(mood);
  const out = o.out && !saved;
  if (out) { sound.cheer(1, 2); sfx.bad(); }
  if (o.boundary === 6) { sound.cheer(1, 2.6); sound.firework(); sfx.win(); }
  if (o.boundary === 4) { sound.cheer(0.8, 2); sfx.good(); }
  if (!isBot(match.bat) || !isBot(match.bowl)) hub.broadcast({ t: 'result', text, color, small: result.small || '' });
  ball.done = true;
  // score() may already have changed sides, so the strip shows the side that just batted until the break.
  ball.side = next === 'innings' ? 1 - match.batting : match.batting;
  ball.hold = out || o.boundary === 6 ? 3 : o.boundary ? 2.5 : 1.7;
  phase = 'after'; since = now();
  tellAll();
}

function afterBall() {
  if (next === 'ball') return newBall();
  if (next === 'innings') {
    startInnings();
    result = { text: `Target ${match.target}`, color: match.bat.color, small: `${match.bat.name} needs ${match.target} from ${RULES.balls} balls` };
    sound.cheer(0.6, 2);
    next = 'ball';
    return go('break');
  }
  finish();
}

function finish() {
  const w = match.winner, order = [...match.sides].sort((a, b) => b.runs - a.runs);
  const winner = w === null ? null : match.sides[w], loser = w === null ? null : match.sides[1 - w];
  if (winner && !isBot(winner)) wins.set(winner.slot, (wins.get(winner.slot) || 0) + 1);
  // Winner stays on. After a tie, the one who has played longest makes room.
  const out = loser || match.sides[0];
  if (queue.length > 2 && !isBot(out)) queue = [...queue.filter((s) => s !== out.slot), out.slot];
  const title = winner ? `${winner.name} wins!` : 'It\'s a tie!', up = queue.length > 2 ? queue.slice(0, 2).map((s) => hub.players.get(s)?.name).filter(Boolean) : [];
  showResults({
    title, color: winner ? winner.color : NEON.yellow, columns: ['Score', 'Overs', '4s', '6s', 'Wins'],
    rows: order.map((s) => ({ name: s.name, color: s.color, first: s === winner, cells: [`${s.runs}-${s.wickets}`, overs(s.balls), s.fours, s.sixes, isBot(s) ? '-' : wins.get(s.slot) || 0].map(String) })),
    hint: `${winner ? `Won ${escapeHtml(match.margin())}. ` : ''}${up.length === 2 ? `Next: <b>${escapeHtml(up[0])}</b> v <b>${escapeHtml(up[1])}</b>. ` : ''}Press <b>Play again</b> on a phone, or OK on the remote.`,
  });
  world.newBall(); world.setMood(winner ? 'win' : null);
  result = null;
  if (winner) { sfx.win(); sound.firework(); }
  sound.cheer(1, 3);
  go('end');
  hub.broadcast({ t: 'over', text: title });
}

// ---- What each phone shows ---------------------------------------------------------------------------

function tell(slot) {
  const m = { t: 'role', role: 'watch', phase, setting };
  if (phase === 'lobby') m.role = 'lobby';
  else if (phase === 'end') m.role = 'end';
  else if (phase === 'toss') { const i = toss.pair.findIndex((p) => p.slot === slot); m.role = i === toss.by ? 'toss' : i >= 0 ? 'wait' : 'watch'; m.name = toss.pair[toss.by].name; }
  else if (match) {
    const s = match.bat;
    m.score = `${s.runs}-${s.wickets}`; m.balls = match.ballsLeft; m.need = match.need; m.free = match.freeHit;
    if (match.bowl.slot === slot) { m.role = 'bowl'; m.foe = s.name; } else if (s.slot === slot) { m.role = 'bat'; m.foe = match.bowl.name; }
    const p = ball?.play;
    m.run = phase === 'play' && !!p && !ball.risk && ball.runs < 3 && canRisk(p, nextFinish(0)) ? ball.runs + 1 : 0;
  }
  hub.send(slot, m);
}
function tellAll() { for (const slot of hub.players.keys()) tell(slot); }

// ---- Players ------------------------------------------------------------------------------------------

hub.on('config', () => setTimeout(() => { quietJoins = false; }, 500));
hub.on('join', (p) => {
  if (!quietJoins) toast(`${p.name} joined`, p.color);
  if (phase === 'lobby') go('lobby'); else tell(p.slot);
});
hub.on('rejoin', (p) => { toast(`${p.name} is back`, p.color); tell(p.slot); });
hub.on('lost', (p) => toast(`${p.name} lost connection...`, p.color));
hub.on('leave', (p) => {
  toast(`${p.name} left`, p.color);
  wins.delete(p.slot); delay.delete(p.slot);
  queue = queue.filter((s) => s !== p.slot);
  // The computer takes over, so whoever is left can finish the match.
  for (const s of [...(toss?.pair || []), ...(match?.sides || [])]) if (s.slot === p.slot) { s.slot = -1; s.name = 'Computer'; }
  const people = (match?.sides || toss?.pair || []).some((s) => s.slot >= 0);
  if (phase !== 'lobby' && phase !== 'end' && !people) { match = null; toss = null; ball = null; result = null; world.newBall(); go('lobby'); } else if (phase === 'lobby') go('lobby');
  else if (!hub.players.size) { match = null; go('lobby'); } else if (phase === 'ready' && isBot(match.bowl) && !ball.bot) ball.bot = now() + 1;
});
hub.on('start', () => start());
hub.on('toss', (slot, m) => { if (toss && toss.pair[toss.by].slot === slot) tossed(m.pick === 'bowl' ? 'bowl' : 'bat'); });
hub.on('field', (slot, m) => {
  if (phase !== 'ready' || match.bowl.slot !== slot || !FIELDS[m.field]) return;
  setting = m.field; world.setField(setting);
  if (!isBot(match.bat)) tell(match.bat.slot);
});
hub.on('runup', (slot, m) => {
  if (phase !== 'ready' || match.bowl.slot !== slot) return;
  runup({ kind: BALLS[m.kind] ? m.kind : 'fast', x: Number(m.x) || 0, z: Number.isFinite(m.z) ? m.z : -6 });
});
hub.on('release', (slot, m) => { if (phase === 'runup' && match.bowl.slot === slot) ball.release = { q: clamp(Number(m.q) || 0, 0, 1), no: !!m.no }; });
hub.on('swing', (slot, m) => {
  if (phase !== 'flight' || match.bat.slot !== slot || ball.swing || now() < ball.leave) return;
  // Take away the time the picture and the message were on their way.
  const usual = delay.get(slot) ?? 0.06, late = now() - ball.contact - lagOf(slot), dt = late - usual;
  if (!m.block && Math.abs(dt) < 0.25) delay.set(slot, clamp(usual + dt * 0.2, 0, 0.16));
  swing({ angle: clamp(Number(m.a) || 0, -180, 180), loft: !!m.loft, block: !!m.block }, dt);
});
hub.on('run', (slot) => { if (match?.bat.slot === slot) oneMore(); });
addEventListener('keydown', (e) => { if (isOk(e)) start(); });
hub.connect();
go('lobby');

// ---- Loop -------------------------------------------------------------------------------------------------

function step() {
  const t = now(), age = t - since;
  if (phase === 'toss') { if (age > (isBot(toss.pair[toss.by]) ? 2.6 : TOSS_TIME)) tossed(Math.random() < 0.5 ? 'bat' : 'bowl'); }
  else if (phase === 'break') { if (age > 3.4) newBall(); }
  else if (phase === 'ready') {
    if (ball.bot ? t > ball.bot : age > PICK_TIME) { const p = Bot.delivery(); runup(p); ball.release = { q: ball.bot ? p.q : 0.5, no: false }; }
  } else if (phase === 'runup') {
    if (ball.release) letGo(ball.release.q, ball.release.no); else if (t > ball.at + RUNUP + 0.35) letGo(0.15, false);
  } else if (phase === 'flight') {
    if (!ball.bounced && t > ball.leave + ball.d.bounce.t) { ball.bounced = true; sound.bounce(); }
    if (ball.botSwing && !ball.swing && t >= ball.botAt) swing(ball.botSwing, ball.botSwing.dt);
    if (phase !== 'flight') return;
    if (ball.swing) { if (t >= ball.contact) meet(); } else if (t > ball.contact) {
      const wait = isBot(match.bat) ? 0 : WINDOW + (delay.get(match.bat.slot) ?? 0.06) + lagOf(match.bat.slot);
      world.slow = 0.3;
      if (t > ball.contact + wait) meet();
    }
  } else if (phase === 'dead') {
    const s = ball.shot, small = s.timing ? `${s.timing === 'Perfect' ? 'Wrong line' : `Too ${s.timing.toLowerCase()}`}` : '';
    if (s.bowled) { if (world.clock >= ball.d.stumpsT) { world.breakStumps('bat'); sound.stumps(); call({ runs: 0, out: 'Bowled' }, 'BOWLED!', NEON.red, small, 'out'); } }
    else if (world.clock >= ball.d.stumpsT + 0.35) { sound.glove(); if (s.wide) call({ wide: true }, 'WIDE', NEON.yellow, '1 extra run', 'wide'); else call({ runs: 0 }, 'Missed', '#ffffff', small, null); }
  } else if (phase === 'play') {
    const p = ball.play, pt = t - ball.hitAt, s = ball.shot, how = [s.name, s.timing === 'Perfect' ? 'perfect timing' : ''].filter(Boolean).join(', ');
    if (ball.botRun && t > ball.botRun) { ball.botRun = null; if (nextFinish(pt) < p.back + 0.6) oneMore(); }
    if (p.caught) { if (pt > p.t + 0.12) { sound.glove(); call({ runs: 0, out: 'Caught' }, 'CAUGHT!', NEON.red, how, 'out'); } }
    else if (p.rope) { if (pt > p.rope.t) call({ runs: p.runs, boundary: p.runs }, p.runs === 6 ? 'SIX!' : 'FOUR!', p.runs === 6 ? '#ffb01e' : '#59c8ff', how, p.runs === 6 ? 'six' : 'four'); }
    else if (ball.risk && !madeIt(p, ball.finish)) { if (pt > p.back + p.late) { world.breakStumps(p.throwTo.z > -5 ? 'bat' : 'bowl'); sound.stumps(); call({ runs: ball.runs - 1, out: 'Run out' }, 'RUN OUT!', NEON.red, 'Too greedy', 'out'); } }
    else if (pt > Math.max(ball.finish, Math.min(p.back, 2.6)) + 0.1) {
      const n = ball.runs;
      call({ runs: n }, n === 0 ? 'No run' : n === 1 ? '1 run' : `${n} runs`, n ? '#ffffff' : '#cfd6ea', p.dropped ? 'Dropped!' : ball.risk ? 'Made it, just!' : how, null);
      if (n) sound.cheer(0.35 + n * 0.1, 0.8);
    }
  } else if (phase === 'after') { if (age > ball.hold) afterBall(); }
}

loop((dt) => { step(); hud(); world.draw(dt); });

// ---- On-screen text -------------------------------------------------------------------------------------------

const big = new Big(), strip = hudEl('score fades hidden'), say = hudEl('say fades hidden'), speed = hudEl('speed fades hidden'), free = hudEl('free fades hidden');
free.textContent = 'FREE HIT';

function hud() {
  const on = !!match && !['lobby', 'toss', 'end'].includes(phase);
  strip.classList.toggle('hidden', !on);
  if (on) {
    const i = phase === 'after' ? ball.side : match.batting, s = match.sides[i], foe = match.sides[1 - i], chasing = match.innings === 2 && !(phase === 'after' && next === 'innings');
    // This over so far, extras included.
    const done = [], over = Math.floor(Math.max(0, s.balls - (phase === 'after' ? 1 : 0)) / RULES.overBalls);
    let n = 0;
    for (const b of s.log) { if (Math.floor(n / RULES.overBalls) === over) done.push(b); if (b.legal) n++; }
    const left = Math.max(0, RULES.overBalls - done.filter((b) => b.legal).length);
    const dot = (b) => `<i class="${b.out ? 'out' : !b.legal ? 'extra' : b.runs === 4 ? 'four' : b.runs === 6 ? 'six' : ''}">${b.text}</i>`;
    put(strip, `<div class="bat">${avatar(s.name, s.color)}<span class="name">${escapeHtml(s.name)}</span><span class="runs">${s.runs}<small>-${s.wickets}</small></span></div>
      <div class="overs"><span><b>${overs(s.balls)}</b> / ${RULES.balls / RULES.overBalls} overs</span></div>
      <div class="balls">${done.map(dot).join('')}${'<i class="next"></i>'.repeat(left)}</div>
      ${chasing ? `<div class="need">${foe.runs + 1 - s.runs > 0 ? `${foe.runs + 1 - s.runs} from ${RULES.balls - s.balls}` : 'Target reached'}</div>` : ''}
      <div class="foe">${avatar(foe.name, foe.color)}<span class="name">${escapeHtml(foe.name)}</span></div>`);
  }
  let line = '';
  if (phase === 'ready' && match) line = `${avatar(match.bowl.name, match.bowl.color)}${escapeHtml(match.bowl.name)} is choosing a ball${now() - since > PICK_TIME - 5 && !ball.bot ? ` · ${Math.max(1, Math.ceil(PICK_TIME - (now() - since)))}` : ''}`;
  else if (phase === 'runup' && match) line = `${avatar(match.bat.name, match.bat.color)}${escapeHtml(match.bat.name)}, get ready!`;
  if (line) put(say, line);
  say.classList.toggle('hidden', !line);
  const fast = ball?.d && ['flight', 'dead', 'play', 'after'].includes(phase) && now() > ball.leave + 0.15;
  if (fast) put(speed, `<b>${ball.d.kmh}</b><small>km/h · ${ball.no ? 'No ball' : BALLS[ball.d.kind].name}</small>`);
  speed.classList.toggle('hidden', !fast);
  free.classList.toggle('hidden', !(match?.freeHit && ['ready', 'runup', 'flight', 'dead', 'play'].includes(phase)));
  if (phase === 'toss') { const p = toss.pair[toss.by]; big.el.classList.add('text'); if (now() - since < 1.1) big.set('Toss...', NEON.yellow); else big.set(`${p.name} wins the toss`, p.color, isBot(p) ? 'Choosing...' : 'Bat or bowl? Choose on your phone'); }
  else if (result && (phase === 'after' || phase === 'break')) { big.el.classList.toggle('text', result.text.length > 8 || phase === 'break' || !/!/.test(result.text)); big.set(result.text, result.color, result.small); }
  else big.set('');
}

// For the automatic checks and the menu art: look at the state, or set up a scene.
window.game = { world, hub, get phase() { return phase; }, get match() { return match; }, get ball() { return ball; } };

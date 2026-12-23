// Sixer Smash rules: how a ball flies, what a swing does to it, who fields it, and the
// two-over match around it. No graphics and no clock, so Node can test it.
//
// Metres and seconds. The batter's stumps stand at 0, 0, 0 and the bowler's at z = -20.12.
// The batter is right-handed: +x is the off side, -x the leg side, -z straight back past the bowler.
// Shot angles are in degrees: 0 straight, +90 square on the off side, -90 square on the leg side.

export const RULES = { balls: 12, overBalls: 6, wickets: 3 };
export const FIELD = { x: 0, z: -10, r: 38 };
export const PITCH = 20.12;
export const RELEASE = { x: 0.22, y: 2.15, z: -18.7 };
/** Where bat meets ball: just in front of the batter's line. */
export const CONTACT_Z = -1.7;
/** How far off, in seconds, a swing can be and still touch the ball. */
export const WINDOW = 0.15;
/** Where a bowler may aim: x is the line, z the spot where the ball lands. */
export const AIM = { x0: -0.55, x1: 0.75, z0: -11.5, z1: -1.4 };

export const BALLS = {
  fast: { name: 'Fast', v: 23, swing: 0 },
  slow: { name: 'Slower', v: 15.5, swing: 0 },
  in: { name: 'In-swing', v: 20, swing: -1 },
  out: { name: 'Out-swing', v: 20, swing: 1 },
};

const G = 9.8, DEG = Math.PI / 180;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const spread = (rnd) => rnd() + rnd() - 1; // -1..1, mostly near 0

// ---- The delivery ------------------------------------------------------------------------

/**
 * Work out a ball's whole flight. `q` is how well the bowler timed the release, 0 to 1:
 * a poor release misses its spot and loses pace.
 */
export function bowl({ kind = 'fast', x = 0, z = -6, q = 1 }, rnd = Math.random) {
  const b = BALLS[kind] || BALLS.fast, miss = 1 - clamp(q, 0, 1);
  const bx = clamp(x, AIM.x0, AIM.x1) + spread(rnd) * (0.03 + miss * 0.5);
  const bz = clamp(clamp(z, AIM.z0, AIM.z1) + spread(rnd) * (0.15 + miss * 3), -13, -1.2);
  const v = b.v * (0.86 + 0.14 * clamp(q, 0, 1)), swing = b.swing * (0.55 + 0.45 * q) * 0.85;
  const t1 = (bz - RELEASE.z) / v, vy = (0.5 * G * t1 * t1 - RELEASE.y) / t1;
  const after = { v: v * 0.88, vx: ((bx - RELEASE.x + swing * 0.9) / t1) * 0.85, vy: (G * t1 - vy) * 0.52 };
  const d = {
    kind, q, v, bounce: { x: bx, z: bz, t: t1 },
    at(t) {
      if (t <= t1) {
        const u = t / t1;
        return { x: RELEASE.x + (bx - RELEASE.x) * u - swing * 0.9 * u * (1 - u), y: Math.max(0, RELEASE.y + vy * t - 0.5 * G * t * t), z: RELEASE.z + v * t };
      }
      const s = t - t1;
      return { x: bx + after.vx * s, y: hop(after.vy, s), z: bz + after.v * s };
    },
  };
  d.contactT = CONTACT_Z <= bz ? (CONTACT_Z - RELEASE.z) / v : t1 + (CONTACT_Z - bz) / after.v;
  d.stumpsT = t1 + (0 - bz) / after.v;
  d.contact = d.at(d.contactT);
  d.stumps = d.at(d.stumpsT);
  d.hitsStumps = Math.abs(d.stumps.x) < 0.155 && d.stumps.y < 0.76;
  d.wide = !d.hitsStumps && (d.stumps.x > 0.98 || d.stumps.x < -0.85);
  d.kmh = Math.round(v * 5.9); // the pitch is played at game speed; show what it stands for
  return d;
}

/** Height after landing with upward speed vy, with smaller hops after that. */
function hop(vy, s) {
  for (let i = 0; i < 6; i++) { const T = (2 * vy) / G; if (s < T) return vy * s - 0.5 * G * s * s; s -= T; vy *= 0.5; }
  return 0;
}

// ---- The shot -------------------------------------------------------------------------------

/** How well a shot in this direction suits the ball, 0 to 1. */
export function shotFit(d, angle) {
  const want = clamp((d.contact.x - 0.08) / 0.42, -1, 1), side = Math.sin(angle * DEG), straight = Math.cos(angle * DEG);
  const short = d.contact.y > 0.95, full = d.contact.y < 0.4;
  return clamp(1.08 - Math.abs(side - want) * 0.36 - (short ? Math.max(0, straight) * 0.28 : 0) - (full ? (1 - Math.max(0, straight)) * 0.22 : 0), 0.2, 1);
}

/**
 * What the swing does. swing = { angle, loft, block, dt } or null; dt is how late the bat came, in seconds.
 * Returns { hit: false, bowled } or { hit: true, name, timing, v, angle, elev, edge }.
 */
export function shot(d, swing, rnd = Math.random) {
  const miss = (timing) => ({ hit: false, bowled: d.hitsStumps, wide: d.wide && !swing, timing });
  if (!swing) return miss('');
  const late = swing.dt, off = Math.abs(late), timing = off < 0.04 ? 'Perfect' : late < 0 ? 'Early' : 'Late';
  if (swing.block) {
    if (off > 0.24) return miss(timing);
    return { hit: true, name: 'Defended', timing: '', v: 4 + rnd() * 3, angle: spread(rnd) * 45, elev: 0, edge: false, power: 0 };
  }
  if (off > WINDOW || Math.abs(d.contact.x) > 1.25) return miss(timing);
  const q = clamp(1 - (off - 0.035) / (WINDOW - 0.035), 0, 1);
  if (q < 0.28 && rnd() < 0.6) return { hit: true, name: late > 0 ? 'Outside edge' : 'Inside edge', timing, v: 13 + rnd() * 10, angle: (late > 0 ? 1 : -1) * (150 + rnd() * 24), elev: -4 + rnd() * 34, edge: true, power: q };
  const fit = shotFit(d, swing.angle), k = q * 0.62 + fit * 0.38, loft = !!swing.loft;
  // An early bat drags the ball to leg, a late one slices it to off.
  const angle = swing.angle + late * 190 + spread(rnd) * 7;
  return {
    hit: true, name: shotName(swing.angle, loft, d.contact.y), timing, edge: false, power: k, fit,
    v: (loft ? 10.5 : 9.5) + (loft ? 14.8 : 22) * k * k + spread(rnd) * 1.2, angle,
    elev: loft ? 33 + (1 - q) * 20 + spread(rnd) * 5 : 2 + (1 - q) * 16 * rnd() + (1 - fit) * 20 * rnd(),
  };
}

export function shotName(angle, loft, height) {
  const a = Math.abs(angle), offSide = angle > 0;
  if (a > 125) return offSide ? 'Late cut' : 'Leg glance';
  if (loft && a < 25) return 'Lofted straight drive';
  if (a < 16) return 'Straight drive';
  if (offSide) return a > 68 ? (height > 0.8 ? 'Cut shot' : 'Square drive') : a > 32 ? 'Cover drive' : 'Off drive';
  return a > 60 ? (height > 0.75 ? 'Pull shot' : 'Sweep') : a > 28 ? (loft ? 'Slog' : 'Flick') : 'On drive';
}

// ---- In the field ----------------------------------------------------------------------------

/** Nine fielders [x, z]; the bowler and keeper make eleven. */
export const FIELDS = {
  normal: { name: 'Balanced', at: [[8, -29], [-9, -29], [19, -14], [20, 0], [-19, -14], [-20, 2], [-13, -43], [30, -26], [-15, 18]] },
  attack: { name: 'Attack', at: [[3.4, 9], [6, 7.6], [11, 2], [14, -9], [8, -22], [-8, -22], [-14, -10], [-13, 1], [-25, -31]] },
  deep: { name: 'Boundary', at: [[13, -44], [-13, -44], [31, -26], [-31, -26], [35, -5], [-35, -5], [15, 21], [16, -12], [-16, -12]] },
};
const RUN = 6.6, REACT = 0.28, KEEPER = [0.35, 8.6], BOWLER = [0.7, -15.5];
export const fieldersOf = (field) => [...(FIELDS[field] || FIELDS.normal).at, KEEPER, BOWLER];
/** The batters set off after 0.3 s and need this long for each run. */
export const RUN_START = 0.3, RUN_TIME = 2.05;
/** Time to finish n runs. */
export const runTime = (n) => RUN_START + n * RUN_TIME;

const STEP = 1 / 60;
/** The ball's path off the bat, one point every 1/60 s, with nobody in the way. */
export function flight(from, s) {
  const a = s.angle * DEG, e = s.elev * DEG, h = Math.cos(e) * s.v;
  let { x, y, z } = from, vx = Math.sin(a) * h, vy = Math.sin(e) * s.v, vz = -Math.cos(a) * h, landed = false, rope = null;
  const path = [{ x, y, z, v: s.v, air: true }];
  for (let i = 1; i < 60 * 9; i++) {
    const v = Math.hypot(vx, vz), slow = landed && y <= 0.001 ? Math.max(0, v - (2.6 + v * 0.16) * STEP) / (v || 1) : 1 - 0.0045 * v * STEP * 2;
    vx *= slow; vz *= slow; vy -= G * STEP;
    x += vx * STEP; y += vy * STEP; z += vz * STEP;
    if (y < 0) { y = 0; landed = true; if (vy < -1.2) { vy *= -0.46; vx *= 0.8; vz *= 0.8; } else vy = 0; }
    if (!rope && Math.hypot(x - FIELD.x, z - FIELD.z) > FIELD.r) rope = { t: i * STEP, runs: landed ? 4 : 6 };
    path.push({ x, y, z, v: Math.hypot(vx, vz), air: !landed });
    if (landed && Math.hypot(vx, vz) < 0.15 && y === 0) break;
    if (rope && i * STEP > rope.t + 1.6) break;
  }
  return { path, rope };
}
export const pathAt = (path, t) => {
  const k = clamp(t / STEP, 0, path.length - 1), i = Math.floor(k), a = path[i], b = path[Math.min(path.length - 1, i + 1)], f = k - i;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, air: a.air };
};

/**
 * Play the ball out. Returns the whole story ahead of time so the TV can show it:
 * { path, runs?, rope? } for a boundary, { path, caught: true, by, t, at } for a catch, or
 * { path, by, t, at, back, throwTo, safe, late } when it is fielded: `back` is when the throw gets in,
 * `safe` the runs that are there for sure, `late` a fumble that only shows if they risk one more.
 */
export function field(s, from, setting, rnd = Math.random) {
  const { path, rope } = flight(from, s), men = fieldersOf(setting);
  const last = rope ? rope.t : (path.length - 1) * STEP;
  const tries = [];
  men.forEach(([x, z], by) => {
    for (let i = 4; i < path.length; i++) {
      const t = i * STEP, p = path[i];
      if (t > last) break;
      const d = Math.hypot(p.x - x, p.z - z), ran = Math.max(0, t - REACT) * RUN;
      const dive = d > ran + 0.7;
      if (d > ran + 1.35 || p.y > (dive ? 1.5 : 2.5)) continue;
      // Too quick to stop from close in: it flies past.
      if (t < 0.45 && p.v > 15 && rnd() < 0.55) break;
      tries.push({ by, t, at: { x: p.x, y: p.y, z: p.z }, air: p.air, dive, v: p.v });
      break;
    }
  });
  tries.sort((a, b) => a.t - b.t);
  for (const c of tries) {
    if (c.air) {
      const chance = (c.dive ? 0.5 : 0.93) - Math.max(0, c.v - 20) * 0.03 - (c.t < 0.7 ? 0.2 : 0);
      if (rnd() < chance) return { path, caught: true, ...c };
      return gathered(path, { ...c, dropped: true }, 1.5, rnd);
    }
    if (c.v > 13 && c.dive && rnd() < 0.45) continue; // beaten on the dive
    return gathered(path, c, 0, rnd);
  }
  if (rope) return { path, rope, runs: rope.runs };
  // The ball came to rest before anyone got to it: the nearest man walks up to it.
  const p = path[path.length - 1], [far, by] = men.map(([x, z], i) => [Math.hypot(p.x - x, p.z - z), i]).sort((a, b) => a[0] - b[0])[0];
  return gathered(path, { by, t: Math.max(last, REACT + far / RUN), at: { x: p.x, y: 0, z: p.z }, air: false, dive: false, v: 0 }, 0, rnd);
}

function gathered(path, c, extra, rnd) {
  const toKeeper = c.at.z > -PITCH / 2, throwTo = { x: 0, y: 0.6, z: toKeeper ? -0.3 : -PITCH + 0.3 };
  const back = c.t + extra + 0.6 + (c.dive ? 0.5 : 0) + Math.hypot(c.at.x, c.at.z - throwTo.z) / 25;
  let safe = 0;
  while (safe < 3 && runTime(safe + 1) <= back - 0.12) safe++;
  return { path, ...c, pick: c.t + extra, throwTo, back, safe, late: rnd() * MOST_LATE };
}
/** The most a fumble can hold up the throw. */
const MOST_LATE = 1.6;
/** Is one more run worth a gamble, if they set off now and finish then? */
export const canRisk = (play, finish) => !play.caught && !play.rope && finish < play.back + MOST_LATE * 0.9;
/** Did a risky extra run, finished at this time, make it? */
export const madeIt = (play, finish) => finish <= play.back + play.late;

// ---- The match ----------------------------------------------------------------------------------

export class Match {
  /** sides: [{ slot, name, color }, { ... }]; first: index of the side that bats first. */
  constructor(sides, first = 0) {
    this.sides = sides.map((s) => ({ ...s, runs: 0, wickets: 0, balls: 0, fours: 0, sixes: 0, extras: 0, log: [] }));
    this.batting = first;
    this.innings = 1;
    this.freeHit = false;
    this.over = false;
    this.winner = null;     // index, or null for a tie
  }
  get bat() { return this.sides[this.batting]; }
  get bowl() { return this.sides[1 - this.batting]; }
  get target() { return this.innings === 2 ? this.bowl.runs + 1 : null; }
  get need() { return this.target === null ? null : Math.max(0, this.target - this.bat.runs); }
  get ballsLeft() { return RULES.balls - this.bat.balls; }

  /**
   * Score one ball. o = { runs, out, boundary, wide, noBall }. Returns 'ball', 'innings' or 'match'
   * for what comes next. Nobody is out off a no-ball or a free hit, except by a run-out.
   */
  score(o) {
    const s = this.bat, extra = (o.wide ? 1 : 0) + (o.noBall ? 1 : 0), legal = !extra;
    s.runs += (o.runs || 0) + extra;
    s.extras += extra;
    const out = o.out && (o.out === 'Run out' || (!this.freeHit && !o.noBall && !o.wide)) ? o.out : null;
    if (out) s.wickets++;
    if (o.boundary === 4) s.fours++;
    if (o.boundary === 6) s.sixes++;
    if (legal) s.balls++;
    s.log.push({ text: out ? 'W' : o.wide ? 'Wd' : o.noBall ? `N${o.runs || ''}` : String(o.runs || 0), legal, out: !!out, runs: o.runs || 0 });
    if (o.noBall) this.freeHit = true; else if (legal) this.freeHit = false;
    const chased = this.target !== null && s.runs >= this.target;
    if (!chased && s.balls < RULES.balls && s.wickets < RULES.wickets) return 'ball';
    if (this.innings === 1) { this.innings = 2; this.batting = 1 - this.batting; this.freeHit = false; return 'innings'; }
    this.over = true;
    const [a, b] = this.sides;
    this.winner = a.runs === b.runs ? null : a.runs > b.runs ? 0 : 1;
    return 'match';
  }
  /** How the match ended, in words. */
  margin() {
    if (this.winner === null) return 'Scores level';
    const w = this.sides[this.winner], l = this.sides[1 - this.winner], many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    return this.winner === this.batting ? `with ${many(this.ballsLeft, 'ball')} left` : `by ${many(w.runs - l.runs, 'run')}`;
  }
}
export const overs = (balls) => `${Math.floor(balls / RULES.overBalls)}.${balls % RULES.overBalls}`;

// ---- The computer player -------------------------------------------------------------------------

export const Bot = {
  delivery(rnd = Math.random) {
    const kind = ['fast', 'fast', 'slow', 'in', 'out'][Math.floor(rnd() * 5)], r = rnd();
    const z = r < 0.2 ? -1.8 - rnd() : r < 0.75 ? -4 - rnd() * 3 : -8 - rnd() * 3;
    return { kind, x: -0.1 + spread(rnd) * 0.45, z, q: 0.45 + rnd() * 0.55 };
  },
  setting: (rnd = Math.random) => ['normal', 'normal', 'attack', 'deep'][Math.floor(rnd() * 4)],
  /** Watches the ball like a person would: mostly right, never exact. */
  swing(d, { need = null, balls = 12 } = {}, rnd = Math.random) {
    if (d.wide && rnd() < 0.7) return null;
    const want = clamp((d.contact.x - 0.08) / 0.42, -1, 1), base = d.contact.y > 0.95 && Math.abs(want) < 0.3 ? -75 : want * 65;
    const push = need === null ? 0.5 : clamp(need / Math.max(1, balls) / 2.6, 0.25, 0.9);
    return { angle: clamp(base + spread(rnd) * 45, -120, 120), loft: rnd() < push, block: false, dt: spread(rnd) * 0.22 };
  },
};

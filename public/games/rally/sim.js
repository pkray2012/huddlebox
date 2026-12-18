// Tilt Rally simulation: arcade top-down cars on a sampled track.

import { sampleTrack } from './tracks.js';

export const RULES = {
  laps: 5,
  maxSpeed: 480, accel: 480, brake: 900, offroadMax: 190,
  turnRate: 3.2,        // rad/s at full tilt
  grip: 6,              // how fast sideways slide is killed (higher = less drift)
  boostSpeed: 740, boostTime: 1.2, boostCharge: 6, // seconds to recharge a boost
  padSpeed: 680, padTime: 0.7,
  carR: 18,
  finishGrace: 15,      // seconds the others get after the winner crosses the line
};

export class RallySim {
  constructor(track, onEvent = () => {}) {
    this.track = track;
    const { pts, length } = sampleTrack(track);
    this.pts = pts; this.length = length;
    this.half = track.width / 2;
    this.cars = new Map();
    this.onEvent = onEvent;
    this.time = 0;
    this.racing = false;
    this.pads = track.pads.map((f) => Math.floor(f * pts.length));
  }

  addCar(slot, name, color) {
    const car = { slot, name, color, x: 0, y: 0, a: 0, vx: 0, vy: 0, steer: 0, brake: false, boostWant: false,
      boost: 0, charge: 1, pad: 0, idx: 0, lap: 0, dist: 0, done: false, finishTime: 0, place: 0, best: Infinity, lapStart: 0 };
    this.cars.set(slot, car);
    this.grid(car, this.cars.size - 1);
    return car;
  }
  removeCar(slot) { this.cars.delete(slot); }

  /** Starting grid: two columns behind the line. */
  grid(car, k) {
    const n = this.pts.length;
    const idx = (n - 8 - Math.floor(k / 2) * 9) % n;
    const at = this.pts[idx];
    const side = (k % 2 ? 1 : -1) * this.half * 0.45;
    Object.assign(car, { x: at.x - at.ty * side, y: at.y + at.tx * side, a: Math.atan2(at.ty, at.tx), vx: 0, vy: 0,
      idx, back: n - idx, out: false, lap: 0, dist: 0, done: false, finishTime: 0, place: 0, boost: 0, charge: 1, pad: 0, best: Infinity, lapStart: 0 });
  }

  resetRace() { [...this.cars.values()].forEach((c, k) => this.grid(c, k)); this.time = 0; this.finished = 0; }

  setInput(slot, m) {
    const c = this.cars.get(slot);
    if (!c) return;
    c.steer = Math.max(-1, Math.min(1, +m.s || 0));
    c.brake = !!m.br;
    c.boostWant = !!m.bo;
  }

  update(dt) {
    this.time += dt;
    for (const c of this.cars.values()) this.#drive(c, dt);
    this.#collide();
    for (const c of this.cars.values()) this.#progress(c);
  }

  #drive(c, dt) {
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    let fwd = c.vx * fx + c.vy * fy;
    let side = -c.vx * fy + c.vy * fx;
    const go = this.racing && !c.done && !c.out;
    c.charge = Math.min(1, c.charge + dt / RULES.boostCharge);
    if (go && c.boostWant && c.charge >= 1) { c.boost = RULES.boostTime; c.charge = 0; this.onEvent({ type: 'boost', slot: c.slot }); }
    c.boost = Math.max(0, c.boost - dt);
    c.pad = Math.max(0, c.pad - dt);
    const off = this.#offroad(c);
    let max = c.boost > 0 ? RULES.boostSpeed : c.pad > 0 ? RULES.padSpeed : RULES.maxSpeed;
    if (off) max = Math.min(max, RULES.offroadMax);
    if (!go) max = c.done || c.out ? 120 : 0;
    if (c.brake && go) fwd -= RULES.brake * dt;
    else if (fwd < max) fwd = Math.min(max, fwd + RULES.accel * (c.boost > 0 ? 2 : 1) * dt);
    if (fwd > max) fwd -= (fwd - max) * Math.min(1, 3 * dt);
    fwd = Math.max(-80, fwd);
    // Steering bites harder at moderate speed, and you can't spin in place.
    const k = Math.min(1, Math.abs(fwd) / 220);
    c.a += c.steer * RULES.turnRate * k * dt * (fwd < 0 ? -1 : 1);
    side *= Math.exp(-RULES.grip * dt);
    const nfx = Math.cos(c.a), nfy = Math.sin(c.a);
    c.vx = nfx * fwd - nfy * side;
    c.vy = nfy * fwd + nfx * side;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.speed = Math.abs(fwd);
    c.drift = Math.abs(side);
    // Keep cars on the stage.
    c.x = Math.max(20, Math.min(1900, c.x)); c.y = Math.max(20, Math.min(1060, c.y));
  }

  /** Nearest track sample, searched near the last one (cheap and lap-safe). */
  #nearest(c) {
    const n = this.pts.length;
    let best = c.idx, bd = Infinity;
    for (let d = -30; d <= 30; d++) {
      const i = (c.idx + d + n) % n, p = this.pts[i];
      const dd = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    }
    return { i: best, d: Math.sqrt(bd) };
  }

  #offroad(c) { return this.#nearest(c).d > this.half; }

  #progress(c) {
    const n = this.pts.length;
    const { i } = this.#nearest(c);
    const step = ((i - c.idx + n + n / 2) % n) - n / 2; // signed, wraps around the loop
    c.idx = i;
    if (!this.racing || c.done || c.out) return;
    c.dist += step;
    for (const p of this.pads) if (Math.abs(((i - p + n + n / 2) % n) - n / 2) < 4 && c.pad <= 0) { c.pad = RULES.padTime; this.onEvent({ type: 'pad', slot: c.slot, x: c.x, y: c.y }); }
    const lap = Math.floor((c.dist - c.back) / n); // laps count from the start line, not the grid slot
    if (lap > c.lap) {
      c.lap = lap;
      const t = this.time - c.lapStart; c.lapStart = this.time;
      if (lap > 1 || t > 3) c.best = Math.min(c.best, t);
      if (c.lap >= RULES.laps) { c.done = true; c.finishTime = this.time; c.place = ++this.finished; this.onEvent({ type: 'finish', slot: c.slot, place: c.place }); }
      else this.onEvent({ type: 'lap', slot: c.slot, lap: c.lap + 1 });
    }
  }

  #collide() {
    const list = [...this.cars.values()], R = RULES.carR * 2;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= R || d === 0) continue;
      const nx = dx / d, ny = dy / d, push = (R - d) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel > 0) {
        a.vx -= rel * nx * 0.9; a.vy -= rel * ny * 0.9; b.vx += rel * nx * 0.9; b.vy += rel * ny * 0.9;
        if (rel > 150) this.onEvent({ type: 'bump', x: a.x + nx * RULES.carR, y: a.y + ny * RULES.carR, slots: [a.slot, b.slot] });
      }
    }
  }

  /** Race order: finished first (by place), then laps, then distance. */
  standings() {
    return [...this.cars.values()].sort((a, b) =>
      a.out - b.out || (a.done && b.done ? a.place - b.place : b.done - a.done) || b.dist - a.dist);
  }
}

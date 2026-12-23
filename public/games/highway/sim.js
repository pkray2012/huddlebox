// Highway Rush simulation: everyone drives right along one shared highway,
// dodging slower traffic. Crashes knock you back; let the chasers catch you and you're out.
// x is how far up the road (pixels of the old flat view, still used by the rules), y picks the lane.
// Plain data and math so it runs in Node for tests.

export const RULES = {
  lanes: 6, top: 168, laneH: 144,
  carW: 96, carH: 50,
  outX: 40, maxX: 1720,
  startSpeed: 640, accel: 9, maxSpeed: 1500,   // px/s the traffic closes in at
  drift: 26, driftGrow: 0.5,                   // px/s you slide back without nitro (grows each second)
  nitroSpeed: 430, nitroUse: 0.42, nitroCell: 0.38,
  crashKick: -850, stun: 0.75, ghost: 1.7,
  laneTime: 0.13,                              // seconds per lane change
  bump: 260,
  spawnX: 4700,                                // traffic appears this far up the road, in the haze
  firstRow: 2500,                              // empty road ahead of the start line
};

export const laneY = (l) => RULES.top + RULES.laneH * (l + 0.5);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Tiny seeded random, so tests are repeatable. */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export class HighwaySim {
  constructor(onEvent = () => {}, seed = Date.now()) {
    this.onEvent = onEvent;
    this.cars = new Map();
    this.rand = rng(seed);
    this.reset();
  }

  addCar(slot, name, color) {
    const car = { slot, name, color, lane: 0, prevLane: 0, x: 0, y: 0, vx: 0, nitro: 0.5, nitroOn: false,
      shield: false, stun: 0, ghost: 0, bumpCd: 0, out: true, place: 0, dist: 0, crashes: 0, tilt: 0 };
    this.cars.set(slot, car);
    return car;
  }
  removeCar(slot) { this.cars.delete(slot); }

  /** Clear the road and line everyone up. Cars added later sit out until the next reset. */
  reset() {
    this.time = 0;
    this.speed = RULES.startSpeed;
    this.traffic = [];
    this.pickups = [];
    this.nextRow = 0;
    this.safeLane = Math.floor(RULES.lanes / 2);
    this.racing = false;
    this.scroll = 0;
    const list = [...this.cars.values()].sort((a, b) => a.slot - b.slot);
    list.forEach((c, i) => {
      c.lane = c.prevLane = i % RULES.lanes;
      c.y = laneY(c.lane);
      c.x = 880 - Math.floor(i / RULES.lanes) * 160 + (i % 2) * 60;
      c.vx = 0; c.nitro = 0.8; c.nitroOn = false; c.shield = false;
      c.stun = 0; c.ghost = 0; c.bumpCd = 0; c.out = false; c.place = 0; c.dist = 0; c.crashes = 0; c.tilt = 0;
    });
    this.starters = list.length;
    // Traffic is already on the road when the lights go green, but well ahead.
    let x = RULES.firstRow;
    for (; x < RULES.spawnX; x += this.nextRow) this.spawnRow(x);
    this.nextRow = x - RULES.spawnX;
  }

  get alive() { return [...this.cars.values()].filter((c) => !c.out); }

  steer(slot, d) {
    const c = this.cars.get(slot);
    if (!c || c.out || c.stun > 0) return;
    const next = clamp(c.lane + Math.sign(d), 0, RULES.lanes - 1);
    if (next === c.lane) return;
    c.prevLane = c.lane;
    c.lane = next;
  }
  setNitro(slot, on) { const c = this.cars.get(slot); if (c) c.nitroOn = !!on; }

  update(dt) {
    this.scroll += this.speed * dt;
    if (!this.racing) return;
    this.time += dt;
    this.speed = Math.min(RULES.maxSpeed, RULES.startSpeed + RULES.accel * this.time);
    const move = this.speed * dt;

    // Traffic and pickups slide left (we're faster than them).
    for (const t of this.traffic) t.x -= move;
    for (const p of this.pickups) p.x -= move;
    this.traffic = this.traffic.filter((t) => t.x + t.len > -50 && !t.dead);
    this.pickups = this.pickups.filter((p) => p.x > -50 && !p.taken);
    this.nextRow -= move;
    if (this.nextRow <= 0) this.spawnRow();

    const cars = this.alive;
    for (const c of cars) {
      // Lane: glide toward the target lane.
      const ty = laneY(c.lane), step = (RULES.laneH / RULES.laneTime) * dt;
      const dy = ty - c.y;
      c.tilt = clamp(dy / RULES.laneH, -1, 1);
      c.y += Math.abs(dy) <= step ? dy : Math.sign(dy) * step;
      // Forward / back.
      c.stun = Math.max(0, c.stun - dt);
      c.ghost = Math.max(0, c.ghost - dt);
      c.bumpCd = Math.max(0, c.bumpCd - dt);
      let v = c.vx - (RULES.drift + RULES.driftGrow * this.time);
      if (c.nitroOn && c.nitro > 0 && c.stun === 0) { v = c.vx + RULES.nitroSpeed; c.nitro = Math.max(0, c.nitro - RULES.nitroUse * dt); }
      c.x = Math.min(RULES.maxX, c.x + v * dt);
      c.vx *= Math.exp(-4 * dt);
      c.dist += this.speed * dt / 40;
    }

    // Car vs traffic and pickups.
    const hw = RULES.carW / 2, hh = RULES.carH / 2;
    for (const c of cars) {
      for (const t of this.traffic) {
        if (t.dead || c.ghost > 0) continue;
        if (c.x + hw > t.x && c.x - hw < t.x + t.len && Math.abs(c.y - t.y) < hh + t.h / 2 - 6) {
          t.dead = true;
          if (c.shield) { c.shield = false; c.ghost = 0.8; this.onEvent({ type: 'shield', slot: c.slot, x: t.x + t.len / 2, y: t.y }); }
          else {
            c.vx = RULES.crashKick; c.stun = RULES.stun; c.ghost = RULES.ghost; c.crashes++; c.nitroOn = false;
            this.onEvent({ type: 'crash', slot: c.slot, x: c.x + hw, y: c.y });
          }
        }
      }
      for (const p of this.pickups) {
        if (!p.taken && Math.abs(c.x - p.x) < hw + 26 && Math.abs(c.y - p.y) < hh + 20) {
          p.taken = true;
          if (p.kind === 'shield') c.shield = true; else c.nitro = Math.min(1, c.nitro + RULES.nitroCell);
          this.onEvent({ type: 'pickup', kind: p.kind, slot: c.slot, x: p.x, y: p.y });
        }
      }
    }

    // Player vs player: shove apart. Whoever cut in goes back to their old lane.
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) >= RULES.carW || Math.abs(dy) >= RULES.carH) continue;
      const aMoving = Math.abs(laneY(a.lane) - a.y) > 2, bMoving = Math.abs(laneY(b.lane) - b.y) > 2;
      if (aMoving || bMoving) {
        // Side swipe: the car that cut in is pushed back to its old lane.
        if (aMoving && a.lane === b.lane) a.lane = a.prevLane;
        if (bMoving && a.lane === b.lane) b.lane = b.prevLane;
        if (a.lane === b.lane) continue;   // already moving apart
      } else {
        // Nose to tail: separate, and give the front car a shove forward and the back one back.
        const s = dx >= 0 ? 1 : -1, push = (RULES.carW - Math.abs(dx)) / 2;
        a.x -= s * push; b.x += s * push;
        if (a.bumpCd > 0 || b.bumpCd > 0) continue;
        a.vx -= s * RULES.bump; b.vx += s * RULES.bump;
      }
      if (a.bumpCd > 0 && b.bumpCd > 0) continue;
      a.bumpCd = b.bumpCd = 0.35;
      this.onEvent({ type: 'bump', slots: [a.slot, b.slot], x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }

    // Off the back of the screen: out.
    for (const c of cars) {
      if (c.x < RULES.outX) {
        c.out = true;
        c.place = this.alive.length + 1;
        this.onEvent({ type: 'out', slot: c.slot, x: Math.max(30, c.x), y: c.y, place: c.place });
      }
    }
  }

  /** A row of traffic across the road, always leaving a lane you can reach from the last gap. */
  spawnRow(x0 = RULES.spawnX) {
    const L = RULES.lanes, r = this.rand;
    const level = this.time / 20;
    this.safeLane = clamp(this.safeLane + Math.floor(r() * 3) - 1, 0, L - 1);
    const blocked = Math.min(L - 2, 1 + Math.floor(r() * (1.5 + level)));
    const lanes = [...Array(L).keys()].filter((l) => l !== this.safeLane).sort(() => r() - 0.5).slice(0, blocked);
    for (const lane of lanes) {
      const truck = r() < 0.22;
      const len = truck ? 210 : 100;
      this.traffic.push({ x: x0 + r() * 60, lane, y: laneY(lane), len, h: truck ? 58 : 48, kind: truck ? 'truck' : 'car', hue: Math.floor(r() * 4) });
    }
    const free = [...Array(L).keys()].filter((l) => !lanes.includes(l));
    const roll = r();
    if (roll < Math.max(0.22, 0.45 - level * 0.05)) {
      const lane = free[Math.floor(r() * free.length)];
      this.pickups.push({ x: x0 + 60, lane, y: laneY(lane), kind: roll < 0.06 ? 'shield' : 'nitro' });
    }
    // Rows come closer together as the speed climbs, but never so close you can't weave.
    this.nextRow = Math.max(420, 760 - level * 70) + r() * 160;
  }

  /** Alive cars front-first, then the ones that went out (last out first). */
  standings() {
    const list = [...this.cars.values()];
    return [
      ...list.filter((c) => !c.out).sort((a, b) => b.x - a.x),
      ...list.filter((c) => c.out && c.place).sort((a, b) => a.place - b.place),
      ...list.filter((c) => c.out && !c.place),
    ];
  }
}

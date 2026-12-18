// Bumper Brawl simulation: round pods sliding on a shrinking neon disc.
// Pure logic, no drawing, so it can be tested without a browser.
// Units: world pixels on a 1920x1080 stage, seconds.

export const ARENA = { cx: 1010, cy: 560, r: 420, minR: 170 };
export const RULES = {
  roundsToWin: 3,
  shrinkAfter: 12,     // seconds of a round before the disc starts shrinking
  shrinkRate: 9,       // px of radius lost per second
  podR: 34,
  accel: 1400,         // px/s² at full stick
  maxSpeed: 520,
  drag: 1.6,           // per second, so pods glide like on ice but settle
  boostSpeed: 980,     // speed set in the stick direction when boosting
  boostTime: 0.22,     // seconds the boost lasts (heavier while boosting)
  boostCooldown: 1.6,
  bounce: 1.25,        // >1 makes hits feel punchy (party physics, not real physics)
  fallTime: 0.7,       // seconds of the falling animation
};

const hyp = Math.hypot;

export class BumperSim {
  /** @param {(e: object) => void} onEvent effects and sounds hook */
  constructor(onEvent = () => {}) {
    this.onEvent = onEvent;
    this.pods = new Map();
    this.time = 0;
    this.roundTime = 0;
    this.radius = ARENA.r;
    this.live = false; // false during countdown / between rounds
  }

  /** A pod joining mid-round sits out (alive=false) until the next round. */
  addPod(slot, name, color, alive = true) {
    const pod = {
      slot, name, color, x: ARENA.cx, y: ARENA.cy, vx: 0, vy: 0,
      input: { mx: 0, my: 0, boost: false }, boostLeft: 0, cooldown: 0,
      alive, falling: alive ? 0 : 9, wins: 0, knockouts: 0, lastHitBy: null, lastHitAt: -9, place: 0,
    };
    this.pods.set(slot, pod);
    return pod;
  }

  removePod(slot) { this.pods.delete(slot); }

  setInput(slot, msg) {
    const p = this.pods.get(slot);
    if (!p) return;
    const mx = clamp(+msg.mx || 0, -1, 1), my = clamp(+msg.my || 0, -1, 1);
    p.input = { mx, my, boost: !!msg.b };
  }

  /** Put every pod on a ring, facing the middle, and restore the full disc. */
  resetRound() {
    this.radius = ARENA.r;
    this.roundTime = 0;
    const list = [...this.pods.values()];
    list.forEach((p, i) => {
      const a = (i / list.length) * Math.PI * 2 - Math.PI / 2;
      const d = ARENA.r * 0.62;
      Object.assign(p, {
        x: ARENA.cx + Math.cos(a) * d, y: ARENA.cy + Math.sin(a) * d, vx: 0, vy: 0,
        alive: true, falling: 0, boostLeft: 0, cooldown: 0, lastHitBy: null, place: 0,
      });
    });
  }

  alive() { return [...this.pods.values()].filter((p) => p.alive); }

  update(dt) {
    this.time += dt;
    // Outside a round (lobby warm-up) pods drive around but bounce off the edge.
    if (this.live) this.roundTime += dt;
    if (this.live && this.roundTime > RULES.shrinkAfter) {
      this.radius = Math.max(ARENA.minR, this.radius - RULES.shrinkRate * dt);
    }

    for (const p of this.pods.values()) {
      if (!p.alive) { p.falling += dt; continue; }
      const { mx, my, boost } = p.input;
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.boostLeft = Math.max(0, p.boostLeft - dt);
      if (boost && p.cooldown === 0) {
        // Dash where the stick points, or straight ahead if the stick is centred.
        let dx = mx, dy = my, len = hyp(dx, dy);
        if (len < 0.2) { dx = p.vx; dy = p.vy; len = hyp(dx, dy) || 1; if (!hyp(p.vx, p.vy)) dx = 1; }
        p.vx = (dx / len) * RULES.boostSpeed;
        p.vy = (dy / len) * RULES.boostSpeed;
        p.boostLeft = RULES.boostTime;
        p.cooldown = RULES.boostCooldown;
        this.onEvent({ type: 'boost', slot: p.slot, x: p.x, y: p.y });
      }
      p.vx += mx * RULES.accel * dt;
      p.vy += my * RULES.accel * dt;
      const sp = hyp(p.vx, p.vy);
      const cap = p.boostLeft > 0 ? RULES.boostSpeed : RULES.maxSpeed;
      if (sp > cap) { p.vx *= cap / sp; p.vy *= cap / sp; }
      const drag = Math.exp(-RULES.drag * dt);
      p.vx *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    this.#collide();

    for (const p of this.pods.values()) {
      if (!p.alive) continue;
      const dx = p.x - ARENA.cx, dy = p.y - ARENA.cy, d = hyp(dx, dy);
      if (this.live) {
        if (d > this.radius + RULES.podR * 0.3) this.#knockOut(p);
      } else if (d > this.radius - RULES.podR) {
        const nx = dx / d, ny = dy / d, k = this.radius - RULES.podR;
        p.x = ARENA.cx + nx * k; p.y = ARENA.cy + ny * k;
        const out = p.vx * nx + p.vy * ny;
        if (out > 0) { p.vx -= 1.6 * out * nx; p.vy -= 1.6 * out * ny; }
      }
    }
  }

  #collide() {
    const list = this.alive();
    const R = RULES.podR * 2;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = hyp(dx, dy);
        if (d >= R || d === 0) continue;
        const nx = dx / d, ny = dy / d;
        // Push apart so they never overlap.
        const push = (R - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        // A boosting pod is heavier: it keeps going and the other flies.
        const ma = a.boostLeft > 0 ? 3 : 1, mb = b.boostLeft > 0 ? 3 : 1;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        const imp = (RULES.bounce * rel) / (1 / ma + 1 / mb);
        a.vx -= (imp / ma) * nx; a.vy -= (imp / ma) * ny;
        b.vx += (imp / mb) * nx; b.vy += (imp / mb) * ny;
        // Remember who hit whom, so a fall shortly after credits the hitter.
        const aHarder = a.boostLeft > 0 || (b.boostLeft === 0 && hyp(a.vx, a.vy) < hyp(b.vx, b.vy));
        if (aHarder) { b.lastHitBy = a.slot; b.lastHitAt = this.time; } else { a.lastHitBy = b.slot; a.lastHitAt = this.time; }
        this.onEvent({ type: 'bump', x: a.x + nx * RULES.podR, y: a.y + ny * RULES.podR, power: rel, slots: [a.slot, b.slot] });
      }
    }
  }

  #knockOut(p) {
    p.alive = false;
    p.falling = 0;
    const by = p.lastHitBy != null && this.time - p.lastHitAt < 3 ? this.pods.get(p.lastHitBy) : null;
    if (by && by !== p) by.knockouts++;
    p.place = this.alive().length + 1;
    this.onEvent({ type: 'out', slot: p.slot, by: by?.slot ?? null, x: p.x, y: p.y, color: p.color });
  }
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Drag Duel engine: one car on a straight quarter mile. Runs on each player's phone
// (so shift timing never suffers from Wi-Fi lag) and on the TV for the solo rival.
// Plain math, no DOM, so tests run it in Node.

export const DRAG = {
  length: 402,                              // metres
  redline: 9000, idle: 1200,
  gearTop: [24, 38, 52, 66, 82],            // m/s at the redline in each gear
  gearAccel: [13, 10, 7.8, 6.2, 5.0],       // m/s² at peak torque
  shiftTime: 0.16,                          // seconds with no drive while shifting
  perfect: [7900, 8900],                    // rpm window for a perfect shift (no shift delay)
  nos: 1.6, nosAccel: 6,                    // seconds, extra m/s²
  foul: 0.8,                                // seconds added for jumping the start
  drag: 0.0011,                             // air drag (per m of speed², per s)
};

/** How much of its peak push the engine gives at an rpm (bogs when low, cuts at the limiter). */
export function torque(rpm) {
  if (rpm >= DRAG.redline) return 0;
  const pts = [[0, 0.4], [3000, 0.45], [6000, 0.85], [8000, 1], [9000, 0.95]];
  for (let i = 1; i < pts.length; i++) {
    if (rpm <= pts[i][0]) {
      const [r0, t0] = pts[i - 1], [r1, t1] = pts[i];
      return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
    }
  }
  return 0.95;
}

export class DragCar {
  constructor() { this.reset(); }

  reset() {
    this.d = 0; this.v = 0; this.gear = 0; this.rpm = DRAG.idle;
    this.launched = false; this.launchAt = 0; this.rt = null; this.foul = false;
    this.shifting = 0; this.nosLeft = 0; this.nosUsed = false;
    this.perfects = 0; this.shifts = 0; this.done = false; this.time = 0; this.limiter = false;
  }

  /**
   * Player hit the launch button. `t` is seconds since the green light (negative = too early).
   * Returns 'foul' | 'launch'.
   */
  launch(t) {
    if (this.launched) return null;
    this.launched = true;
    if (t < 0) { this.foul = true; this.launchAt = DRAG.foul; this.rt = null; return 'foul'; }
    this.rt = t; this.launchAt = t;
    return 'launch';
  }

  /** Returns 'perfect' | 'early' | 'late' | null (top gear / not moving). */
  shift() {
    if (!this.moving || this.shifting > 0 || this.gear >= DRAG.gearTop.length - 1 || this.done) return null;
    const r = this.rpm;
    this.gear++;
    this.shifts++;
    let kind = 'early';
    if (r >= DRAG.perfect[0] && r <= DRAG.perfect[1]) { kind = 'perfect'; this.perfects++; }
    else if (r > DRAG.perfect[1]) kind = 'late';
    this.shifting = kind === 'perfect' ? 0.04 : DRAG.shiftTime;
    return kind;
  }

  nos() {
    if (!this.moving || this.nosUsed || this.done) return false;
    this.nosUsed = true; this.nosLeft = DRAG.nos;
    return true;
  }

  get moving() { return this.launched && this.time >= this.launchAt; }

  /** Advance by dt seconds of race time (time counts from the green light). */
  update(dt) {
    if (this.done) return;
    this.time += dt;
    const top = DRAG.gearTop[this.gear];
    if (!this.moving) { this.rpm = this.launched ? 4000 : DRAG.idle; return; }
    this.rpm = Math.max(2500, DRAG.redline * this.v / top);
    this.limiter = this.rpm >= DRAG.redline;
    let a = 0;
    if (this.shifting > 0) this.shifting = Math.max(0, this.shifting - dt);
    else a = DRAG.gearAccel[this.gear] * torque(Math.min(this.rpm, DRAG.redline));
    if (this.nosLeft > 0) { this.nosLeft = Math.max(0, this.nosLeft - dt); a += DRAG.nosAccel; }
    a -= DRAG.drag * this.v * this.v;
    this.v = Math.max(0, this.v + a * dt);
    if (this.limiter) this.v = Math.min(this.v, top);
    this.rpm = Math.min(DRAG.redline + 200, Math.max(2500, DRAG.redline * this.v / top));
    this.d += this.v * dt;
    if (this.d >= DRAG.length) {
      // Finish time, interpolated inside this step.
      const over = (this.d - DRAG.length) / Math.max(1, this.v);
      this.time -= over;
      this.d = DRAG.length;
      this.done = true;
    }
  }
}

/** A computer driver for solo races. skill 0..1. */
export class Bot {
  constructor(skill = 0.6, rand = Math.random) {
    this.car = new DragCar();
    this.rand = rand;
    this.react = 0.32 - skill * 0.14 + rand() * 0.08;
    this.window = () => DRAG.perfect[0] - 900 * (1 - skill) + rand() * (1300 - 400 * skill);
    this.target = this.window();
    this.nosAt = 2 + rand() * 4;
  }
  update(dt) {
    const c = this.car;
    if (!c.launched && c.time + dt >= this.react) c.launch(this.react);
    c.update(dt);
    if (c.moving && c.shifting === 0 && c.rpm >= this.target) { c.shift(); this.target = this.window(); }
    if (c.moving && c.time > this.nosAt) c.nos();
  }
}

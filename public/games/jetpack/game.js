// Jetstorm game simulation. Runs on the TV, which is the single source of truth:
// phones only send stick positions and buttons.

import { WORLD, CEILING, MAPS, loadMap } from './map.js';

// ---- Tuning ------------------------------------------------------------------

const GRAVITY = 2200;
const RUN_SPEED = 430;
const GROUND_ACCEL = 4200;
const AIR_ACCEL = 2200;
const JET_ACCEL = 4300;
const MAX_RISE = 560;
const MAX_FALL = 1100;
const FUEL_BURN = 0.42;      // per second of full thrust
const FUEL_REFILL = 0.7;     // per second on the ground
const FUEL_AIR_REFILL = 0.12;
const PLAYER_W = 34, PLAYER_H = 54;
const MAX_HP = 100;
const RESPAWN_TIME = 3;
const SPAWN_SHIELD = 1.5;
const MAX_NADES = 3, START_NADES = 2;
const PICKUP_EVERY = 7;
const MAX_PICKUPS = 4;
const BUFF_TIME = 8;          // seconds a power-up lasts
const SHIELD_POINTS = 50;
const SHIELD_TIME = 10;
export const GUN_TIME = 15;   // a picked-up gun is yours for this long (or until its ammo runs out)       // a shield breaks after this long even if it isn't hit
export const PICKUP_LIFETIME = 12; // seconds a pickup waits on the map before vanishing

/** Pickup kinds and how often each one appears (higher = more often). */
export const PICKUPS = {
  shotgun: { label: 'Shotgun', weight: 3 },
  sniper: { label: 'Railgun', weight: 2 },
  nades: { label: 'Grenades', weight: 2 },
  health: { label: 'Health', weight: 3 },
  shield: { label: 'Shield', weight: 2 },
  speed: { label: 'Speed boost', weight: 2 },
  power: { label: 'Double damage', weight: 1 },
  fuel: { label: 'Endless fuel', weight: 2 },
};

export const WEAPONS = {
  blaster: { name: 'Blaster', cooldown: 0.13, damage: 10, speed: 1500, spread: 0.035, pellets: 1, life: 1.2, ammo: Infinity },
  shotgun: { name: 'Shotgun', cooldown: 0.75, damage: 9, speed: 1350, spread: 0.2, pellets: 7, life: 0.32, ammo: 10 },
  sniper:  { name: 'Railgun', cooldown: 1.1, damage: 80, speed: 3400, spread: 0, pellets: 1, life: 1, ammo: 6 },
};

const GRENADE = { speed: 950, fuse: 1.6, radius: 160, damage: 95, bounce: 0.45 };

export const MATCH = { killsToWin: 10, seconds: 180 };

// ---- Helpers ---------------------------------------------------------------------

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const pointIn = (x, y, b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const rand = (a, b) => a + Math.random() * (b - a);

function pickRandomKind() {
  const entries = Object.entries(PICKUPS);
  let r = Math.random() * entries.reduce((n, [, v]) => n + v.weight, 0);
  for (const [kind, v] of entries) if ((r -= v.weight) <= 0) return kind;
  return entries[0][0];
}

function emptyInput() { return { mx: 0, my: 0, ax: 0, ay: 0, f: 0, n: 0, s: 0 }; }

// ---- Game ----------------------------------------------------------------------------

export class JetpackGame {
  /** @param {(e: object) => void} onEvent  hits, kills, explosions etc. for sound, phones and effects */
  constructor(onEvent = () => {}) {
    this.onEvent = onEvent;
    this.players = new Map();
    this.bullets = [];
    this.grenades = [];
    this.pickups = [];
    this.pickupTimer = PICKUP_EVERY;
    this.scoring = false; // false during warm-up in the lobby
    this.time = 0;
    this.setMap(MAPS[0]);
  }

  /** Switch arena. Clears shots and pickups; call resetMatch() or let players respawn. */
  setMap(map) {
    this.map = loadMap(map);
    this.mapTime = 0;
    this.bullets = []; this.grenades = []; this.pickups = [];
    for (const p of this.players.values()) if (p.alive) this.#spawn(p);
  }

  addPlayer(slot, name, color) {
    const p = {
      slot, name, color,
      x: 0, y: 0, vx: 0, vy: 0, w: PLAYER_W, h: PLAYER_H,
      hp: MAX_HP, fuel: 1, alive: false, respawnIn: 0.3, shield: 0,
      onGround: false, jetting: 0, facing: 1, aim: 0,
      armor: 0, buffs: { speed: 0, power: 0, fuel: 0, shield: 0 },
      deathX: 0, deathY: 0, killedBy: null, lastActive: this.time,
      weapons: ['blaster'], current: 0, ammo: { blaster: Infinity }, cooldown: 0,
      nades: START_NADES, kills: 0, deaths: 0,
      input: emptyInput(), prev: emptyInput(), connected: true,
    };
    this.players.set(slot, p);
    return p;
  }

  removePlayer(slot) { this.players.delete(slot); }

  setInput(slot, input) {
    const p = this.players.get(slot);
    if (!p) return;
    p.input = input;
    if (input.mx || input.my || input.ax || input.ay || input.f || input.n || input.s) p.lastActive = this.time;
  }

  /** Reset scores and respawn everyone for a fresh match. */
  resetMatch() {
    this.bullets = []; this.grenades = []; this.pickups = [];
    this.pickupTimer = 2;
    for (const p of this.players.values()) {
      p.kills = 0; p.deaths = 0;
      this.#spawn(p);
    }
  }

  update(dt) {
    this.time += dt;
    this.#moveBlocks(dt);
    for (const p of this.players.values()) this.#updatePlayer(p, dt);
    this.#updateBullets(dt);
    this.#updateGrenades(dt);
    this.#updatePickups(dt);
  }

  /** Slide moving platforms and remember how far they went this step, to carry riders. */
  #moveBlocks(dt) {
    this.mapTime += dt;
    for (const b of this.map.blocks) {
      if (!b.move) continue;
      const k = Math.sin((this.mapTime / b.move.period) * Math.PI * 2);
      const nx = b.x0 + b.move.dx * k, ny = b.y0 + b.move.dy * k;
      b.dX = nx - b.x; b.dY = ny - b.y;
      b.x = nx; b.y = ny;
    }
  }

  // ---- Players --------------------------------------------------------------------

  #spawn(p) {
    // Pick the spawn point furthest from other living players.
    let best = this.map.spawns[0], bestScore = -1;
    for (const s of this.map.spawns) {
      let nearest = 1e9;
      for (const o of this.players.values()) {
        if (o !== p && o.alive) nearest = Math.min(nearest, Math.hypot(o.x - s.x, o.y - s.y));
      }
      const score = nearest + Math.random() * 200;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    Object.assign(p, {
      x: best.x - PLAYER_W / 2, y: best.y - PLAYER_H, vx: 0, vy: 0,
      hp: MAX_HP, fuel: 1, alive: true, shield: SPAWN_SHIELD,
      weapons: ['blaster'], current: 0, ammo: { blaster: Infinity }, nades: START_NADES, cooldown: 0.3,
      armor: 0, buffs: { speed: 0, power: 0, fuel: 0, shield: 0 },
    });
    this.onEvent({ type: 'spawn', slot: p.slot, x: p.x + PLAYER_W / 2, y: p.y + PLAYER_H / 2 });
  }

  #updatePlayer(p, dt) {
    const inp = p.input, prev = p.prev;
    p.prev = { ...inp };

    if (!p.alive) {
      p.respawnIn -= dt;
      if (p.respawnIn <= 0) this.#spawn(p);
      return;
    }
    p.shield = Math.max(0, p.shield - dt);
    p.cooldown -= dt;
    for (const k in p.buffs) p.buffs[k] = Math.max(0, p.buffs[k] - dt);
    // Picked-up gun expires: back to the default blaster.
    if (p.weapons.length > 1 && (p.gunTime -= dt) <= 0) {
      const gone = p.weapons[1];
      p.weapons = ['blaster']; p.ammo = { blaster: Infinity }; p.current = 0;
      this.onEvent({ type: 'gun-expired', slot: p.slot, weapon: WEAPONS[gone].name });
    }
    if (p.buffs.shield <= 0) p.armor = 0; // shield wears off
    const fast = p.buffs.speed > 0 ? 1.5 : 1;

    // Horizontal movement.
    const target = clamp(inp.mx, -1, 1) * RUN_SPEED * fast;
    const accel = p.onGround ? GROUND_ACCEL : AIR_ACCEL;
    if (p.vx < target) p.vx = Math.min(target, p.vx + accel * dt);
    else if (p.vx > target) p.vx = Math.max(target, p.vx - accel * dt);

    // Jetpack: push the left stick up.
    const thrust = clamp(-inp.my, 0, 1);
    p.jetting = 0;
    if (thrust > 0.3 && p.fuel > 0) {
      p.jetting = thrust;
      p.vy -= JET_ACCEL * thrust * dt * (fast > 1 ? 1.25 : 1);
      if (p.buffs.fuel <= 0) p.fuel = Math.max(0, p.fuel - FUEL_BURN * thrust * dt);
    } else {
      p.fuel = Math.min(1, p.fuel + (p.onGround ? FUEL_REFILL : FUEL_AIR_REFILL) * dt);
    }
    p.vy = clamp(p.vy + GRAVITY * this.map.gravity * dt, -MAX_RISE * fast, MAX_FALL);

    this.#move(p, dt, inp.my > 0.6);

    // Aim: right stick if held, otherwise the way we are facing.
    const aimMag = Math.hypot(inp.ax, inp.ay);
    if (aimMag > 0.25) {
      p.aim = Math.atan2(inp.ay, inp.ax);
      p.facing = inp.ax >= 0 ? 1 : -1;
    } else {
      if (Math.abs(inp.mx) > 0.2) p.facing = Math.sign(inp.mx);
      p.aim = p.facing > 0 ? 0 : Math.PI;
    }

    // Weapon swap (on press).
    if (inp.s && !prev.s && p.weapons.length > 1) {
      p.current = (p.current + 1) % p.weapons.length;
      p.cooldown = Math.max(p.cooldown, 0.15);
    }
    if (inp.f && p.cooldown <= 0) this.#fire(p);
    if (inp.n && !prev.n && p.nades > 0) this.#throwGrenade(p);
  }

  /** Move with collision: x first, then y. */
  #move(p, dt, dropDown) {
    // Ride along with the platform we're standing on.
    if (p.onGround && p.ground?.move) { p.x += p.ground.dX; p.y += p.ground.dY; }
    const blocks = this.map.blocks;
    p.x += p.vx * dt;
    p.x = clamp(p.x, 0, WORLD.w - p.w);
    for (const b of blocks) {
      if (!b.solid || !overlaps(p, b)) continue;
      if (p.vx > 0) p.x = b.x - p.w; else if (p.vx < 0) p.x = b.x + b.w;
      p.vx = 0;
    }

    const prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.onGround = false;
    p.ground = null;
    if (p.y < CEILING) { p.y = CEILING; p.vy = Math.max(0, p.vy); }
    for (const b of blocks) {
      if (!overlaps(p, b)) continue;
      if (b.oneWay) {
        // A platform that moved up this step can catch feet slightly below its old top.
        if (p.vy >= 0 && prevBottom <= b.y - Math.min(0, b.dY) + 1 && !dropDown) {
          p.y = b.y - p.h; p.vy = 0; p.onGround = true; p.ground = b;
        }
        continue;
      }
      if (p.vy > 0) { p.y = b.y - p.h; p.onGround = true; p.ground = b; } else { p.y = b.y + b.h; }
      p.vy = 0;
    }
  }

  #muzzle(p) {
    const cx = p.x + p.w / 2, cy = p.y + p.h * 0.42;
    return { x: cx + Math.cos(p.aim) * 30, y: cy + Math.sin(p.aim) * 30 };
  }

  #fire(p) {
    const id = p.weapons[p.current];
    const w = WEAPONS[id];
    p.cooldown = w.cooldown;
    const m = this.#muzzle(p);
    for (let i = 0; i < w.pellets; i++) {
      const a = p.aim + rand(-w.spread, w.spread);
      const s = w.speed * (w.pellets > 1 ? rand(0.85, 1.1) : 1);
      const damage = w.damage * (p.buffs.power > 0 ? 2 : 1);
      this.bullets.push({ x: m.x, y: m.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, owner: p.slot, damage, life: w.life, kind: id, color: p.color, power: p.buffs.power > 0 });
    }
    // Small recoil, mostly felt with the railgun.
    if (id === 'sniper') { p.vx -= Math.cos(p.aim) * 260; p.vy -= Math.sin(p.aim) * 160; }
    this.onEvent({ type: 'shot', slot: p.slot, weapon: id, x: m.x, y: m.y, angle: p.aim });

    if (w.ammo !== Infinity && --p.ammo[id] <= 0) {
      p.weapons.splice(p.current, 1);
      delete p.ammo[id];
      p.current = 0;
    }
  }

  #throwGrenade(p) {
    p.nades--;
    const m = this.#muzzle(p);
    const a = Math.hypot(p.input.ax, p.input.ay) > 0.25 ? p.aim : (p.facing > 0 ? -0.5 : Math.PI + 0.5);
    this.grenades.push({ x: m.x, y: m.y, vx: Math.cos(a) * GRENADE.speed + p.vx * 0.4, vy: Math.sin(a) * GRENADE.speed + p.vy * 0.3, fuse: GRENADE.fuse, owner: p.slot });
    this.onEvent({ type: 'throw', slot: p.slot });
  }

  // ---- Damage --------------------------------------------------------------------------

  #damage(victim, amount, attackerSlot, kind) {
    if (!victim.alive || victim.shield > 0) return;
    // Shield points soak up damage first.
    const soaked = Math.min(victim.armor, amount);
    victim.armor -= soaked;
    if (victim.armor <= 0) victim.buffs.shield = 0;
    victim.hp -= amount - soaked;
    this.onEvent({ type: 'hit', slot: victim.slot, by: attackerSlot, amount, big: amount >= 40, x: victim.x + victim.w / 2, y: victim.y + victim.h / 2 });
    if (victim.hp > 0) return;

    victim.alive = false;
    victim.respawnIn = RESPAWN_TIME;
    victim.deathX = victim.x + victim.w / 2;
    victim.deathY = victim.y + victim.h / 2;
    victim.killedBy = attackerSlot;
    victim.ghost = true; // show a marker where they died
    const killer = this.players.get(attackerSlot);
    if (this.scoring) {
      victim.deaths++;
      if (killer && killer !== victim) killer.kills++;
    }
    this.onEvent({ type: 'kill', victim: victim.slot, killer: attackerSlot, kind, x: victim.x + victim.w / 2, y: victim.y + victim.h / 2, color: victim.color });
  }

  // ---- Bullets ---------------------------------------------------------------------------

  #updateBullets(dt) {
    const STEP = 14; // check collisions every 14px so fast shots can't skip through walls
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      const dist = Math.hypot(b.vx, b.vy) * dt;
      const steps = Math.max(1, Math.ceil(dist / STEP));
      let dead = b.life <= 0;
      for (let s = 0; s < steps && !dead; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;
        if (b.x < 0 || b.x > WORLD.w || b.y < 0 || b.y > WORLD.h) { dead = true; break; }
        if (this.map.blocks.some((k) => pointIn(b.x, b.y, k))) {
          dead = true;
          this.onEvent({ type: 'spark', x: b.x, y: b.y, color: b.color });
          break;
        }
        for (const p of this.players.values()) {
          if (p.slot === b.owner || !p.alive) continue;
          if (pointIn(b.x, b.y, p)) {
            this.#damage(p, b.damage, b.owner, b.kind);
            p.vx += Math.sign(b.vx) * 40;
            dead = true;
            break;
          }
        }
      }
      if (dead) this.bullets.splice(i, 1);
    }
  }

  // ---- Grenades --------------------------------------------------------------------------

  #updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vy += GRAVITY * this.map.gravity * dt;
      // Move each axis and bounce off anything we hit.
      g.x += g.vx * dt;
      if (g.x < 0 || g.x > WORLD.w || this.map.blocks.some((k) => pointIn(g.x, g.y, k))) {
        g.x -= g.vx * dt; g.vx *= -GRENADE.bounce;
      }
      g.y += g.vy * dt;
      if (g.y < 0 || g.y > WORLD.h || this.map.blocks.some((k) => pointIn(g.x, g.y, k))) {
        g.y -= g.vy * dt; g.vy *= -GRENADE.bounce; g.vx *= 0.7;
      }
      if (g.fuse <= 0) { this.#explode(g); this.grenades.splice(i, 1); }
    }
  }

  #explode(g) {
    this.onEvent({ type: 'explosion', x: g.x, y: g.y, radius: GRENADE.radius });
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const dx = p.x + p.w / 2 - g.x, dy = p.y + p.h / 2 - g.y;
      const d = Math.hypot(dx, dy);
      if (d > GRENADE.radius) continue;
      const falloff = 1 - d / GRENADE.radius;
      const dmg = GRENADE.damage * (0.35 + 0.65 * falloff) * (p.slot === g.owner ? 0.5 : 1);
      // Knock players away from the blast.
      const k = 700 * falloff / Math.max(d, 1);
      p.vx += dx * k; p.vy += dy * k - 200 * falloff;
      this.#damage(p, Math.round(dmg), g.owner, 'grenade');
    }
  }

  // ---- Pickups -----------------------------------------------------------------------------

  #updatePickups(dt) {
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0 && this.pickups.length < MAX_PICKUPS) {
      this.pickupTimer = PICKUP_EVERY;
      const free = this.map.pickups.filter((s) => !this.pickups.some((k) => k.spot === s));
      if (free.length) {
        const spot = free[Math.floor(Math.random() * free.length)];
        this.pickups.push({ spot, x: spot.x, y: spot.y, kind: pickRandomKind(), born: this.time });
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      if (this.time - k.born > PICKUP_LIFETIME) { // nobody took it in time
        this.pickups.splice(i, 1);
        this.onEvent({ type: 'pickup-expired', x: k.x, y: k.y, kind: k.kind });
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || !overlaps(p, { x: k.x - 22, y: k.y - 22, w: 44, h: 44 })) continue;
        if (this.#collect(p, k.kind)) {
          this.pickups.splice(i, 1);
          this.onEvent({ type: 'pickup', slot: p.slot, kind: k.kind, label: PICKUPS[k.kind].label, x: k.x, y: k.y });
          break;
        }
      }
    }
  }

  #collect(p, kind) {
    if (kind === 'health') {
      if (p.hp >= MAX_HP) return false;
      p.hp = Math.min(MAX_HP, p.hp + 50);
      return true;
    }
    if (kind === 'shield') {
      if (p.armor >= SHIELD_POINTS && p.buffs.shield > SHIELD_TIME - 2) return false;
      p.armor = SHIELD_POINTS;
      p.buffs.shield = SHIELD_TIME;
      return true;
    }
    if (kind === 'speed' || kind === 'power' || kind === 'fuel') {
      p.buffs[kind] = BUFF_TIME;
      if (kind === 'fuel') p.fuel = 1;
      return true;
    }
    if (kind === 'nades') {
      if (p.nades >= MAX_NADES) return false;
      p.nades = MAX_NADES;
      return true;
    }
    // Weapons: carry the blaster plus one other gun.
    if (!p.weapons.includes(kind)) {
      p.weapons = ['blaster', kind];
      p.ammo = { blaster: Infinity, [kind]: WEAPONS[kind].ammo };
    } else {
      p.ammo[kind] = WEAPONS[kind].ammo;
    }
    p.current = p.weapons.indexOf(kind);
    p.gunTime = GUN_TIME;
    return true;
  }

  // ---- For the HUD and phones -----------------------------------------------------------

  statusFor(p) {
    const id = p.weapons[p.current];
    const extra = p.weapons[1]; // picked-up gun, if any
    const max = { speed: BUFF_TIME, power: BUFF_TIME, fuel: BUFF_TIME, shield: SHIELD_TIME };
    return {
      hp: Math.max(0, Math.round(p.hp)), armor: Math.round(p.armor), fuel: +p.fuel.toFixed(2),
      weaponId: id, weapon: WEAPONS[id].name,
      // The picked-up gun's ammo and time left, whichever weapon is in hand.
      extra: extra ? { id: extra, name: WEAPONS[extra].name, ammo: p.ammo[extra], maxAmmo: WEAPONS[extra].ammo, time: +p.gunTime.toFixed(1), maxTime: GUN_TIME } : null,
      nades: p.nades, kills: p.kills, alive: p.alive,
      respawnIn: p.alive ? 0 : Math.ceil(p.respawnIn),
      buffs: Object.entries(p.buffs).filter(([, t]) => t > 0).map(([k, t]) => [k, +t.toFixed(1), max[k]]),
    };
  }

  leader() {
    let best = null;
    for (const p of this.players.values()) if (!best || p.kills > best.kills) best = p;
    return best;
  }
}

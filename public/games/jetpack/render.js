// Neon renderer. The arena is drawn once to an offscreen canvas; each frame
// only draws moving things. Glow is faked with layered strokes and additive
// blending instead of canvas shadowBlur, which is slow on TV hardware.

import { WORLD } from './map.js';
import { PICKUP_LIFETIME, GUN_TIME } from './game.js';

const MAX_PARTICLES = 500;

export class Renderer {
  constructor(canvas, { scale = 1 } = {}) {
    this.canvas = canvas;
    this.scale = scale;
    canvas.width = WORLD.w * scale;
    canvas.height = WORLD.h * scale;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.particles = [];
    this.rings = [];
    this.shards = [];
    this.labels = [];
    this.shake = 0;
    this.glowCache = new Map();
    this.mapId = null;
  }

  /** Rebuild the background when the game switches arena. */
  #syncMap(map) {
    if (this.mapId === map.id) return;
    this.mapId = map.id;
    this.arena = this.#drawArena(map);
    this.particles.length = 0; this.rings.length = 0; this.shards.length = 0; this.labels.length = 0;
  }

  // ---- Effects, fed by game events ---------------------------------------------------

  effect(e, players) {
    switch (e.type) {
      case 'spark': this.#burst(e.x, e.y, e.color, 6, 220, 0.25); break;
      case 'hit': this.#burst(e.x, e.y, players.get(e.slot)?.color || '#fff', e.big ? 18 : 8, 320, 0.35); break;
      case 'kill':
        // Big, readable death: flash, shockwave, body shards and a "KO" label.
        this.#burst(e.x, e.y, e.color, 45, 560, 0.9);
        this.#burst(e.x, e.y, '#ffffff', 12, 300, 0.3);
        this.rings.push({ x: e.x, y: e.y, r: 10, max: 140, life: 0.5, t: 0, color: e.color });
        this.rings.push({ x: e.x, y: e.y, r: 5, max: 70, life: 0.3, t: 0, color: '#ffffff' });
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * Math.PI * 2, sp = 250 + Math.random() * 350;
          this.shards.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 250, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16, w: 8 + Math.random() * 12, h: 6 + Math.random() * 8, color: e.color, life: 1.1 });
        }
        this.labels.push({ x: e.x, y: e.y - 40, text: 'K.O.', color: e.color, size: 44, life: 1, t: 0 });
        this.shake = Math.max(this.shake, 10);
        break;
      case 'explosion':
        this.#burst(e.x, e.y, '#ffb547', 50, 600, 0.7);
        this.#burst(e.x, e.y, '#ff4f4f', 25, 380, 0.5);
        this.rings.push({ x: e.x, y: e.y, r: 20, max: e.radius, life: 0.35, t: 0, color: '#ffd23f' });
        this.shake = Math.max(this.shake, 16);
        break;
      case 'spawn':
        this.rings.push({ x: e.x, y: e.y, r: 60, max: 4, life: 0.4, t: 0, color: players.get(e.slot)?.color || '#fff' });
        break;
      case 'pickup-expired':
        this.#burst(e.x, e.y, PICKUP_STYLE[e.kind]?.color || '#fff', 10, 160, 0.35);
        break;
      case 'pickup':
        this.#burst(e.x, e.y, PICKUP_STYLE[e.kind]?.color || '#fff', 16, 280, 0.45);
        this.labels.push({ x: e.x, y: e.y - 30, text: e.label.toUpperCase(), color: PICKUP_STYLE[e.kind]?.color || '#fff', size: 26, life: 1.3, t: 0 });
        break;
      case 'shot':
        if (e.weapon === 'sniper') this.shake = Math.max(this.shake, 4);
        break;
    }
  }

  #burst(x, y, color, n, speed, life) {
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, color, size: 2 + Math.random() * 3 });
    }
  }

  // ---- Frame ----------------------------------------------------------------------------

  draw(game, dt, overlay) {
    const { ctx } = this;
    const s = this.scale;
    this.frameDt = dt;
    this.#syncMap(game.map);

    // Camera shake: a quick decaying wobble instead of random jumps.
    this.shake = Math.max(0, this.shake - dt * 45);
    this.shakeT = (this.shakeT || 0) + dt;
    const sx = Math.sin(this.shakeT * 70) * this.shake * 0.6, sy = Math.cos(this.shakeT * 55) * this.shake * 0.6;
    ctx.setTransform(s, 0, 0, s, sx * s, sy * s);
    ctx.drawImage(this.arena, 0, 0, WORLD.w, WORLD.h);

    this.#drawMovers(game.map);
    this.#drawPickups(game);

    // Jetpack exhaust particles.
    for (const p of game.players.values()) {
      if (p.alive && p.jetting > 0 && this.particles.length < MAX_PARTICLES) {
        for (let i = 0; i < 2; i++) {
          const side = p.facing > 0 ? 4 : p.w - 4;
          this.particles.push({
            x: p.x + side + (Math.random() - 0.5) * 6, y: p.y + p.h - 12,
            vx: (Math.random() - 0.5) * 80 + p.vx * 0.2, vy: 260 + Math.random() * 200,
            life: 0.3, max: 0.3, color: Math.random() < 0.5 ? '#ffb547' : p.color, size: 3 + Math.random() * 3,
          });
        }
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    this.#drawBullets(game);
    this.#drawParticles(dt);
    this.#drawRings(dt);
    ctx.globalCompositeOperation = 'source-over';

    this.#drawGrenades(game);
    this.#drawShards(dt);
    for (const p of game.players.values()) {
      if (p.alive) this.#drawPlayer(p, game.time);
      else if (p.ghost && p.respawnIn > 0) this.#drawGhost(p);
    }
    this.#drawLabels(dt);

    ctx.setTransform(s, 0, 0, s, 0, 0);
    overlay?.(ctx);
  }

  // ---- Static arena ------------------------------------------------------------------------

  /** Pre-draw the arena's background and fixed platforms for this map's theme. */
  #drawArena(map) {
    const t = map.theme;
    const c = document.createElement('canvas');
    c.width = WORLD.w * this.scale; c.height = WORLD.h * this.scale;
    const g = c.getContext('2d');
    g.scale(this.scale, this.scale);

    const bg = g.createLinearGradient(0, 0, 0, WORLD.h);
    bg.addColorStop(0, t.bgTop);
    bg.addColorStop(1, t.bgBottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, WORLD.w, WORLD.h);

    // Soft glow spots for depth.
    for (const [x, y, r, col] of t.glows) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    drawDeco(g, t);

    // Faint grid.
    g.strokeStyle = t.grid;
    g.lineWidth = 1;
    for (let x = 0; x <= WORLD.w; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, WORLD.h); g.stroke(); }
    for (let y = 0; y <= WORLD.h; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(WORLD.w, y); g.stroke(); }

    // Platforms: dark fill with a glowing edge. shadowBlur is fine here; it runs once.
    for (const b of map.blocks) {
      if (b.move) continue; // moving platforms are drawn every frame
      g.fillStyle = t.fill;
      g.fillRect(b.x, b.y, b.w, b.h);
      g.save();
      g.shadowColor = t.edge;
      g.shadowBlur = 18;
      g.strokeStyle = b.oneWay ? t.edge : t.solidEdge;
      g.lineWidth = 2;
      if (b.oneWay) {
        g.beginPath(); g.moveTo(b.x, b.y + 1); g.lineTo(b.x + b.w, b.y + 1); g.stroke();
      } else {
        g.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
      }
      g.restore();
    }
    return c;
  }

  #drawMovers(map) {
    const { ctx } = this;
    const t = map.theme;
    for (const b of map.blocks) {
      if (!b.move) continue;
      ctx.fillStyle = t.fill;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // Fake glow: a wide faint line under a thin bright one.
      ctx.strokeStyle = t.edge;
      ctx.globalAlpha = 0.25; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(b.x, b.y + 1); ctx.lineTo(b.x + b.w, b.y + 1); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = 2;
      ctx.stroke();
      // Little chevrons show which way it travels.
      ctx.fillStyle = t.edge;
      ctx.globalAlpha = 0.5;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2 + 1;
      if (b.move.dx) { tri(ctx, cx - 16, cy, -1, 0); tri(ctx, cx + 16, cy, 1, 0); }
      else { tri(ctx, cx - 8, cy, 0, -1); tri(ctx, cx + 8, cy, 0, 1); }
      ctx.globalAlpha = 1;
    }
  }

  // ---- Moving things -----------------------------------------------------------------------

  /** A soft radial glow sprite per color, cached. */
  #glow(color, r) {
    const key = color + r;
    if (!this.glowCache.has(key)) {
      const c = document.createElement('canvas');
      c.width = c.height = r * 2;
      const g = c.getContext('2d');
      const rg = g.createRadialGradient(r, r, 0, r, r, r);
      rg.addColorStop(0, color + '55'); rg.addColorStop(1, color + '00');
      g.fillStyle = rg; g.fillRect(0, 0, r * 2, r * 2);
      this.glowCache.set(key, c);
    }
    return this.glowCache.get(key);
  }

  #drawPlayer(p, time) {
    if (!p.alive) return;
    const { ctx } = this;
    // Spawn protection: a soft pulse rather than a hard flicker.
    const baseAlpha = p.shield > 0 ? 0.55 + 0.35 * Math.sin(time * 18) : 1;
    ctx.globalAlpha = baseAlpha;
    if (!p.connected) ctx.globalAlpha = 0.3; // phone dropped: shown faded until they return

    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    ctx.drawImage(this.#glow(p.buffs.power > 0 ? '#ff4f4f' : p.color, p.buffs.power > 0 ? 80 : 60), cx - (p.buffs.power > 0 ? 80 : 60), cy - (p.buffs.power > 0 ? 80 : 60));

    // Speed boost: motion streaks behind the player.
    if (p.buffs.speed > 0 && Math.abs(p.vx) > 50) {
      ctx.strokeStyle = PICKUP_STYLE.speed.color;
      ctx.lineWidth = 2;
      const dir = -Math.sign(p.vx);
      for (let i = 0; i < 3; i++) {
        const y = p.y + 14 + i * 14, x0 = dir > 0 ? p.x + p.w + 4 : p.x - 4;
        ctx.globalAlpha = 0.6 - i * 0.15;
        ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + dir * (26 + i * 8), y); ctx.stroke();
      }
      ctx.globalAlpha = baseAlpha;
    }

    // Smooth the aim and add a slight lean into the movement, so motion reads fluidly
    // even though phones only send input 30 times a second.
    const dtR = this.frameDt || 1 / 60;
    let da = p.aim - (p.drawAim ?? p.aim);
    da = Math.atan2(Math.sin(da), Math.cos(da));
    p.drawAim = (p.drawAim ?? p.aim) + da * Math.min(1, dtR * 25);
    const targetLean = Math.max(-1, Math.min(1, p.vx / 430)) * 0.14;
    p.drawLean = (p.drawLean ?? 0) + (targetLean - (p.drawLean ?? 0)) * Math.min(1, dtR * 12);
    ctx.save();
    ctx.translate(cx, p.y + p.h);
    ctx.rotate(p.drawLean);
    ctx.translate(-cx, -(p.y + p.h));

    // Jetpack on the back.
    const back = p.facing > 0 ? p.x - 8 : p.x + p.w - 2;
    ctx.fillStyle = '#2a3357';
    roundRect(ctx, back, p.y + 16, 10, 24, 3); ctx.fill();

    // Body.
    ctx.fillStyle = '#0e1426';
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    roundRect(ctx, p.x, p.y, p.w, p.h, 12); ctx.fill(); ctx.stroke();

    // Visor.
    ctx.fillStyle = p.color;
    const vx = p.facing > 0 ? p.x + p.w - 22 : p.x + 6;
    roundRect(ctx, vx, p.y + 12, 16, 9, 4); ctx.fill();

    // Gun.
    const gx = cx, gy = p.y + p.h * 0.42;
    ctx.strokeStyle = '#e8ecff';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    const ga = p.drawAim - p.drawLean; // undo the lean so the gun points where the player aims
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(ga) * 28, gy + Math.sin(ga) * 28); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.restore();

    // Shield bubble.
    if (p.armor > 0) {
      ctx.strokeStyle = PICKUP_STYLE.shield.color;
      ctx.globalAlpha = 0.35 + 0.5 * (p.armor / 50);
      if (p.buffs.shield < 2.5 && Math.floor(time * 10) % 2 === 0) ctx.globalAlpha = 0.15; // about to break
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 44 + Math.sin(time * 6) * 2, 0, Math.PI * 2); ctx.stroke();
    }

    // Name and health above the head.
    ctx.globalAlpha = 1;
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = p.color;
    ctx.fillText(p.name, cx, p.y - 22);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(cx - 24, p.y - 14, 48, 5);
    ctx.fillStyle = p.hp > 35 ? '#5dff8f' : '#ff5d7a';
    ctx.fillRect(cx - 24, p.y - 14, 48 * Math.max(0, p.hp) / 100, 5);
    // Picked-up gun: a thin bar that shrinks until it's gone.
    if (p.weapons.length > 1) {
      ctx.fillStyle = PICKUP_STYLE[p.weapons[1]].color;
      ctx.fillRect(cx - 24, p.y - 18, 48 * Math.max(0, p.gunTime) / GUN_TIME, 3);
    }
    // Fuel, only while flying.
    if (p.fuel < 0.99) {
      ctx.fillStyle = '#ffb547';
      ctx.fillRect(cx - 24, p.y - 7, 48 * p.fuel, 3);
    }
  }

  #drawBullets(game) {
    const { ctx } = this;
    for (const b of game.bullets) {
      const len = b.kind === 'sniper' ? 0.045 : 0.018;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.kind === 'sniper' ? 5 : 3;
      ctx.beginPath(); ctx.moveTo(b.x - b.vx * len, b.y - b.vy * len); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  #drawGrenades(game) {
    const { ctx } = this;
    for (const g of game.grenades) {
      const blink = g.fuse < 0.6 ? Math.floor(g.fuse * 20) % 2 === 0 : Math.floor(g.fuse * 6) % 2 === 0;
      ctx.fillStyle = blink ? '#ff4f4f' : '#ffd23f';
      ctx.beginPath(); ctx.arc(g.x, g.y, 8, 0, Math.PI * 2); ctx.fill();
    }
  }

  #drawPickups(game) {
    const { ctx } = this;
    for (const k of game.pickups) {
      const { color } = PICKUP_STYLE[k.kind];
      const bob = Math.sin((game.time - k.born) * 3) * 5;
      const age = game.time - k.born;
      const left = PICKUP_LIFETIME - age;
      const pop = Math.min(1, age * 4, left * 3); // grows in when it appears, shrinks away at the end
      // Blink faster and faster in the last 4 seconds so players know to hurry.
      if (left < 4 && Math.floor(age * (left < 1.5 ? 12 : 6)) % 2 === 0) ctx.globalAlpha = 0.35;
      ctx.drawImage(this.#glow(color, 48), k.x - 48, k.y - 48 + bob);
      ctx.save();
      ctx.translate(k.x, k.y + bob);
      ctx.scale(pop, pop);
      ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.fillStyle = '#0e1426';
      ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawIcon(ctx, k.kind, color);
      // Ring that empties as the pickup's time runs out.
      ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha *= 0.8;
      ctx.beginPath(); ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, left / PICKUP_LIFETIME)); ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  /** Where a player died: a faded marker with a ring that fills until they respawn. */
  #drawGhost(p) {
    const { ctx } = this;
    const k = 1 - p.respawnIn / 3;
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(p.deathX, p.deathY, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = p.color;
    ctx.beginPath(); ctx.arc(p.deathX, p.deathY, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    // X mark
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.deathX - 9, p.deathY - 9); ctx.lineTo(p.deathX + 9, p.deathY + 9);
    ctx.moveTo(p.deathX + 9, p.deathY - 9); ctx.lineTo(p.deathX - 9, p.deathY + 9);
    ctx.stroke(); ctx.lineCap = 'butt';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = p.color;
    ctx.fillText(`${p.name} · ${Math.ceil(p.respawnIn)}`, p.deathX, p.deathY - 38);
    ctx.globalAlpha = 1;
  }

  #drawShards(dt) {
    const { ctx } = this;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const q = this.shards[i];
      q.life -= dt;
      if (q.life <= 0) { this.shards.splice(i, 1); continue; }
      q.vy += 1400 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, q.life * 2);
      ctx.translate(q.x, q.y); ctx.rotate(q.rot);
      ctx.fillStyle = '#0e1426'; ctx.strokeStyle = q.color; ctx.lineWidth = 2;
      ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); ctx.strokeRect(-q.w / 2, -q.h / 2, q.w, q.h);
      ctx.restore();
    }
  }

  #drawLabels(dt) {
    const { ctx } = this;
    ctx.textAlign = 'center';
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.t += dt;
      if (l.t >= l.life) { this.labels.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - l.t / l.life;
      ctx.font = `900 ${l.size}px system-ui, sans-serif`;
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y - l.t * 50);
    }
    ctx.globalAlpha = 1;
  }

  #drawParticles(dt) {
    const { ctx } = this;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.vx *= 0.96; q.vy = q.vy * 0.96 + 300 * dt;
      ctx.globalAlpha = q.life / q.max;
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
  }

  #drawRings(dt) {
    const { ctx } = this;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { this.rings.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r + (r.max - r.r) * k, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function tri(ctx, x, y, dx, dy) {
  ctx.beginPath();
  if (dx) { ctx.moveTo(x + dx * 5, y); ctx.lineTo(x - dx * 3, y - 5); ctx.lineTo(x - dx * 3, y + 5); }
  else { ctx.moveTo(x, y + dy * 5); ctx.lineTo(x - 5, y - dy * 3); ctx.lineTo(x + 5, y - dy * 3); }
  ctx.fill();
}

/** Background art per theme, drawn once. A fixed seed keeps it the same every time. */
function drawDeco(g, t) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  switch (t.deco) {
    case 'skyline': { // distant city towers with lit windows
      for (let layer = 0; layer < 2; layer++) {
        let x = -20;
        g.fillStyle = layer ? '#0b1026' : '#0e1430';
        while (x < 1940) {
          const w = 60 + rnd() * 90, h = (layer ? 220 : 320) + rnd() * 260;
          g.fillRect(x, 1040 - h, w, h);
          if (!layer) {
            g.fillStyle = 'rgba(57,240,255,0.10)';
            for (let wy = 1040 - h + 20; wy < 1020; wy += 26) for (let wx = x + 10; wx < x + w - 12; wx += 18) if (rnd() < 0.35) g.fillRect(wx, wy, 6, 10);
            g.fillStyle = '#0e1430';
          }
          x += w + 8 + rnd() * 30;
        }
      }
      break;
    }
    case 'embers': { // rising sparks and a lava glow at the floor
      const lava = g.createLinearGradient(0, 940, 0, 1080);
      lava.addColorStop(0, 'rgba(255,90,30,0)'); lava.addColorStop(1, 'rgba(255,90,30,0.35)');
      g.fillStyle = lava; g.fillRect(0, 940, 1920, 140);
      for (let i = 0; i < 140; i++) {
        g.fillStyle = `rgba(255,${120 + rnd() * 100 | 0},40,${0.15 + rnd() * 0.4})`;
        const r = 1 + rnd() * 2.5;
        g.beginPath(); g.arc(rnd() * 1920, 150 + rnd() * 880, r, 0, Math.PI * 2); g.fill();
      }
      // jagged rock silhouettes
      g.fillStyle = '#160807';
      g.beginPath(); g.moveTo(0, 1040);
      for (let x = 0; x <= 1920; x += 80) g.lineTo(x, 760 + rnd() * 200);
      g.lineTo(1920, 1040); g.fill();
      break;
    }
    case 'snow': { // snowflakes and ice peaks
      g.fillStyle = '#0f2236';
      g.beginPath(); g.moveTo(0, 1040);
      for (let x = 0; x <= 1920; x += 160) { g.lineTo(x + 80, 600 + rnd() * 250); g.lineTo(x + 160, 900); }
      g.lineTo(1920, 1040); g.fill();
      for (let i = 0; i < 180; i++) {
        g.fillStyle = `rgba(220,245,255,${0.1 + rnd() * 0.5})`;
        g.beginPath(); g.arc(rnd() * 1920, 100 + rnd() * 940, 1 + rnd() * 2.5, 0, Math.PI * 2); g.fill();
      }
      break;
    }
    case 'vines': { // hanging vines and glowing spores
      for (let i = 0; i < 26; i++) {
        const x = rnd() * 1920, len = 120 + rnd() * 380;
        g.strokeStyle = `rgba(80,200,90,${0.12 + rnd() * 0.15})`;
        g.lineWidth = 2 + rnd() * 3;
        g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + 30, len * 0.3, x - 30, len * 0.6, x + (rnd() - 0.5) * 40, len); g.stroke();
      }
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(212,255,63,${0.1 + rnd() * 0.35})`;
        g.beginPath(); g.arc(rnd() * 1920, 200 + rnd() * 840, 1 + rnd() * 3, 0, Math.PI * 2); g.fill();
      }
      break;
    }
    case 'space': { // stars and a ringed planet
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.7})`;
        g.fillRect(rnd() * 1920, rnd() * 1040, rnd() < 0.1 ? 2.5 : 1.5, rnd() < 0.1 ? 2.5 : 1.5);
      }
      const pl = g.createRadialGradient(1460, 260, 10, 1500, 300, 150);
      pl.addColorStop(0, '#6a4bc4'); pl.addColorStop(1, '#1d1240');
      g.fillStyle = pl; g.beginPath(); g.arc(1500, 300, 140, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(255,79,216,0.45)'; g.lineWidth = 6;
      g.beginPath(); g.ellipse(1500, 300, 240, 50, -0.3, 0, Math.PI * 2); g.stroke();
      break;
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- Pickup icons --------------------------------------------------------------------------
// Simple vector drawings, centered on (0,0) and about 30px wide.

export const PICKUP_STYLE = {
  shotgun: { color: '#ff4fd8' },
  sniper: { color: '#39f0ff' },
  nades: { color: '#ffd23f' },
  health: { color: '#5dff8f' },
  shield: { color: '#4f8bff' },
  speed: { color: '#f2f5ff' },
  power: { color: '#ff4f4f' },
  fuel: { color: '#ffb547' },
};

export function drawIcon(ctx, kind, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (kind) {
    case 'shotgun': // short, thick double barrel with a stock
      ctx.fillRect(-14, -6, 20, 4); ctx.fillRect(-14, -1, 20, 4);
      ctx.moveTo(6, -6); ctx.lineTo(15, -3); ctx.lineTo(15, 8); ctx.lineTo(9, 8); ctx.lineTo(6, 3); ctx.closePath(); ctx.fill();
      ctx.fillRect(-4, 3, 4, 6);
      break;
    case 'sniper': // long slim barrel with a scope
      ctx.fillRect(-16, -1, 26, 3);
      ctx.fillRect(-4, -7, 10, 4);
      ctx.moveTo(10, -3); ctx.lineTo(16, -1); ctx.lineTo(16, 7); ctx.lineTo(11, 7); ctx.closePath(); ctx.fill();
      break;
    case 'nades': // round grenade with lever and pin
      ctx.arc(0, 3, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-3, -10, 7, 5);
      ctx.beginPath(); ctx.arc(-7, -9, 3.5, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'health': // plus sign
      ctx.fillRect(-4, -12, 8, 24); ctx.fillRect(-12, -4, 24, 8);
      break;
    case 'shield':
      ctx.moveTo(0, -13); ctx.lineTo(11, -8); ctx.lineTo(10, 3); ctx.quadraticCurveTo(7, 10, 0, 14);
      ctx.quadraticCurveTo(-7, 10, -10, 3); ctx.lineTo(-11, -8); ctx.closePath(); ctx.fill();
      break;
    case 'speed': // lightning bolt
      ctx.moveTo(3, -14); ctx.lineTo(-9, 2); ctx.lineTo(-1, 2); ctx.lineTo(-4, 14); ctx.lineTo(9, -3); ctx.lineTo(1, -3); ctx.closePath(); ctx.fill();
      break;
    case 'power': // "2x"
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('2x', 0, 1);
      ctx.textBaseline = 'alphabetic';
      break;
    case 'fuel': // fuel drop
      ctx.moveTo(0, -14); ctx.quadraticCurveTo(11, 0, 10, 5); ctx.arc(0, 5, 10, 0, Math.PI); ctx.quadraticCurveTo(-11, 0, 0, -14); ctx.fill();
      break;
  }
}

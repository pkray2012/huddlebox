// Neon renderer. The arena is drawn once to an offscreen canvas; each frame
// only draws moving things. Glow is faked with layered strokes and additive
// blending instead of canvas shadowBlur, which is slow on TV hardware.

import { WORLD, BLOCKS } from './map.js';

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
    this.arena = this.#drawArena();
    this.glowCache = new Map();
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

    // Camera shake.
    this.shake = Math.max(0, this.shake - dt * 40);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    ctx.setTransform(s, 0, 0, s, sx * s, sy * s);
    ctx.drawImage(this.arena, 0, 0, WORLD.w, WORLD.h);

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

  #drawArena() {
    const c = document.createElement('canvas');
    c.width = WORLD.w * this.scale; c.height = WORLD.h * this.scale;
    const g = c.getContext('2d');
    g.scale(this.scale, this.scale);

    const bg = g.createLinearGradient(0, 0, 0, WORLD.h);
    bg.addColorStop(0, '#0d1230');
    bg.addColorStop(1, '#05070f');
    g.fillStyle = bg;
    g.fillRect(0, 0, WORLD.w, WORLD.h);

    // Faint grid.
    g.strokeStyle = 'rgba(120,140,255,0.06)';
    g.lineWidth = 1;
    for (let x = 0; x <= WORLD.w; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, WORLD.h); g.stroke(); }
    for (let y = 0; y <= WORLD.h; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(WORLD.w, y); g.stroke(); }

    // Soft glow spots for depth.
    for (const [x, y, r, col] of [[400, 300, 500, 'rgba(255,79,216,0.07)'], [1500, 700, 600, 'rgba(57,240,255,0.06)']]) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Platforms: dark fill with a glowing top edge. shadowBlur is fine here; it runs once.
    for (const b of BLOCKS) {
      g.fillStyle = '#121a33';
      g.fillRect(b.x, b.y, b.w, b.h);
      g.save();
      g.shadowColor = '#39f0ff';
      g.shadowBlur = 18;
      g.strokeStyle = b.oneWay ? '#39f0ff' : '#7f8cff';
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
    if (p.shield > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.4;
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
      ctx.globalAlpha = p.shield > 0 && Math.floor(time * 12) % 2 === 0 ? 0.4 : 1;
    }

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
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(p.aim) * 28, gy + Math.sin(p.aim) * 28); ctx.stroke();
    ctx.lineCap = 'butt';

    // Shield bubble.
    if (p.armor > 0) {
      ctx.strokeStyle = PICKUP_STYLE.shield.color;
      ctx.globalAlpha = 0.35 + 0.5 * (p.armor / 50);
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
      const pop = Math.min(1, (game.time - k.born) * 4); // grows in when it appears
      ctx.drawImage(this.#glow(color, 48), k.x - 48, k.y - 48 + bob);
      ctx.save();
      ctx.translate(k.x, k.y + bob);
      ctx.scale(pop, pop);
      ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.fillStyle = '#0e1426';
      ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawIcon(ctx, k.kind, color);
      ctx.restore();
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

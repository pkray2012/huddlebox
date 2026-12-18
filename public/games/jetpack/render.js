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
        this.#burst(e.x, e.y, e.color, 40, 520, 0.8);
        this.rings.push({ x: e.x, y: e.y, r: 10, max: 110, life: 0.45, t: 0, color: e.color });
        this.shake = Math.max(this.shake, 8);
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
      case 'pickup': this.#burst(e.x, e.y, '#ffffff', 14, 260, 0.4); break;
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
    for (const p of game.players.values()) this.#drawPlayer(p, game.time);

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

    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    ctx.drawImage(this.#glow(p.color, 60), cx - 60, cy - 60);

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
    const icons = { shotgun: ['SG', '#ff4fd8'], sniper: ['RG', '#39f0ff'], nades: ['GR', '#ffd23f'], health: ['+', '#5dff8f'] };
    for (const k of game.pickups) {
      const [label, color] = icons[k.kind];
      const bob = Math.sin((game.time - k.born) * 3) * 5;
      ctx.drawImage(this.#glow(color, 40), k.x - 40, k.y - 40 + bob);
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.fillStyle = '#0e1426';
      roundRect(ctx, k.x - 18, k.y - 18 + bob, 36, 36, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, k.x, k.y + bob + 1);
      ctx.textBaseline = 'alphabetic';
    }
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

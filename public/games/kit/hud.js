// Screen furniture drawn over a 3D scene: player chips, big countdowns, banners
// and panels. Plain DOM, touched only when something changes, so it costs nothing per frame.
// Style: kit/tv.css.

import { escapeHtml, withAlpha } from './tv.js';

const last = new WeakMap();
/** Set an element's HTML only if it changed. */
export function put(el, html) {
  if (last.get(el) === html) return;
  last.set(el, html);
  el.innerHTML = html;
}

/** Add an element to the HUD layer. */
export function hudEl(cls, tag = 'div') {
  let root = document.getElementById('hud');
  if (!root) { root = document.createElement('div'); root.id = 'hud'; document.body.appendChild(root); }
  const el = document.createElement(tag);
  el.className = cls;
  root.appendChild(el);
  return el;
}

export const initial = (name) => escapeHtml(([...String(name).trim()][0] || '?').toUpperCase());

/** Round player badge: a glossy disc in the player's color with their initial. */
export const avatar = (name, color, cls = '') => `<span class="avatar ${cls}" style="--c:${color}">${initial(name)}</span>`;

/**
 * Row of player chips. items: [{ name, color, sub, rank?, dim?, hot?, extra? }]
 */
export class Chips {
  constructor(cls = 'top') { this.el = hudEl(`chips ${cls}`); }
  set(items) {
    put(this.el, items.map((p) => `<div class="chip${p.dim ? ' dim' : ''}${p.hot ? ' hot' : ''}" style="--c:${p.color};--c2:${withAlpha(p.color, 0.22)}">
      ${p.rank != null ? `<b class="rank">${p.rank}</b>` : ''}${avatar(p.name, p.color)}
      <span class="who"><b>${escapeHtml(p.name)}</b><small>${p.sub ?? ''}</small></span>${p.extra ?? ''}</div>`).join(''));
  }
}

/** One huge word in the middle of the screen that punches in each time it changes. */
export class Big {
  constructor() { this.el = hudEl('big'); this.text = ''; }
  set(text, color = '#ffffff', small = '') {
    const key = text + color + small;
    if (key === this.text) return;
    this.text = key;
    this.el.innerHTML = text ? `<span style="--c:${color}"><i>${escapeHtml(text)}</i><b>${escapeHtml(text)}</b></span>${small ? `<em>${escapeHtml(small)}</em>` : ''}` : '';
  }
}

/** Countdown value for a timer that starts at 3.999: '3', '2', '1', 'GO!'. */
export const countWord = (timer) => { const n = Math.ceil(timer) - 1; return n > 0 ? String(n) : 'GO!'; };

/** Short-lived floating words at a screen position (1920x1080 units). */
export function pop(x, y, text, color, cls = '') {
  const el = hudEl(`pop ${cls}`);
  el.textContent = text;
  el.style.cssText = `left:${x / 19.2}vw;top:${y / 19.2}vw;--c:${color}`;
  setTimeout(() => el.remove(), 1100);
}

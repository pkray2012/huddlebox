// Shared phone-side kit for the hub's party games: header (exit, name, lag),
// a full-screen overlay with Start / Games buttons, short notices, a
// "turn your phone" hint, a floating thumb stick and a dice button.
// Style comes from kit/phone.css.

import { Phone } from '/sdk/phone.js';

export const $ = (id) => document.getElementById(id);
export const buzz = (p) => navigator.vibrate?.(p);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Wraps the SDK Phone with the common controller chrome.
 *   const ui = new PhoneShell({ orientation: 'portrait' });
 *   ui.phone.on('state', ...); ui.connect();
 */
export class PhoneShell {
  constructor({ orientation = 'any', onStart = null } = {}) {
    this.phone = new Phone();
    this.me = null;
    this.onStart = onStart || (() => this.send({ t: 'start' }));
    document.body.classList.add(`want-${orientation}`);
    document.body.insertAdjacentHTML('afterbegin', `
      <header id="kit-hud">
        <button id="kit-exit" aria-label="Leave">✕</button>
        <span id="kit-me"><i></i><b></b></span>
        <span id="kit-info"></span>
        <span id="kit-ping">-- ms</span>
      </header>`);
    document.body.insertAdjacentHTML('beforeend', `
      <div id="kit-notice" class="hidden"></div>
      <div id="kit-overlay" class="hidden">
        <div id="kit-overlay-text"></div>
        <div class="kit-buttons">
          <button id="kit-menu" class="ghost hidden">‹ Games</button>
          <button id="kit-start" class="hidden">Start</button>
        </div>
      </div>
      <div id="kit-confirm" class="hidden">
        <p>Leave the room?</p>
        <div class="kit-buttons"><button id="kit-stay" class="ghost">Keep playing</button><button id="kit-leave" class="danger">Leave</button></div>
      </div>
      <div id="kit-rotate">Turn your phone ${orientation === 'portrait' ? 'upright' : 'sideways'}</div>`);

    $('kit-exit').addEventListener('click', () => $('kit-confirm').classList.remove('hidden'));
    $('kit-stay').addEventListener('click', () => $('kit-confirm').classList.add('hidden'));
    $('kit-leave').addEventListener('click', () => this.phone.leave());
    $('kit-menu').addEventListener('click', () => this.phone.exitToMenu());
    $('kit-start').addEventListener('click', () => { buzz(20); this.onStart(); });

    this.phone.on('me', (me) => {
      this.me = me;
      document.documentElement.style.setProperty('--me', me.color);
      document.querySelector('#kit-me b').textContent = me.name;
      this.#syncMenuButton();
    });
    this.phone.on('lag', (ms) => { $('kit-ping').textContent = `${ms} ms`; });
    this.phone.on('notice', (m) => this.notice(m.text, m.color, m.ms));
    this.phone.on('buzz', (m) => buzz(m.p ?? 40));
  }

  connect() { this.phone.connect(); }
  send(msg) { this.phone.send(msg); }
  on(t, fn) { this.phone.on(t, fn); return this; }
  get isHost() { return !!this.me?.host; }

  /** Text next to your name in the header (score, turn, ...). */
  info(text) { $('kit-info').textContent = text; }

  /**
   * Cover the controls with a message. `button` is the Start label (null hides it).
   * The host also gets "‹ Games" whenever a button is shown.
   */
  overlay(html, { button = null } = {}) {
    $('kit-overlay-text').innerHTML = html;
    $('kit-start').classList.toggle('hidden', !button);
    if (button) $('kit-start').textContent = button;
    this.overlayButton = !!button;
    this.#syncMenuButton();
    $('kit-overlay').classList.remove('hidden');
  }
  hideOverlay() { $('kit-overlay').classList.add('hidden'); }

  #syncMenuButton() { $('kit-menu').classList.toggle('hidden', !(this.overlayButton && this.isHost)); }

  notice(text, color = '#e8ecff', ms = 1600) {
    const el = $('kit-notice');
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('hidden');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }
}

/**
 * A thumb stick that appears where the thumb lands inside `zone`.
 * onMove(x, y) gets values in -1..1.
 */
export function makeStick(zone, onMove, { radius = 60 } = {}) {
  const stick = document.createElement('div');
  stick.className = 'kit-stick hidden';
  stick.innerHTML = '<i></i>';
  zone.appendChild(stick);
  const knob = stick.firstElementChild;
  let id = null, cx = 0, cy = 0;
  const box = () => zone.getBoundingClientRect();

  zone.addEventListener('touchstart', (e) => {
    if (id !== null) return;
    const t = e.changedTouches[0];
    id = t.identifier; cx = t.clientX; cy = t.clientY;
    const b = box();
    stick.style.left = `${cx - b.left}px`; stick.style.top = `${cy - b.top}px`;
    stick.classList.remove('hidden');
    move(t);
    e.preventDefault();
  }, { passive: false });

  function move(t) {
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > radius) { dx *= radius / d; dy *= radius / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(dx / radius, dy / radius);
  }
  const find = (e) => [...e.changedTouches].find((t) => t.identifier === id);
  addEventListener('touchmove', (e) => { const t = find(e); if (t) { move(t); e.preventDefault(); } }, { passive: false });
  const end = (e) => {
    if (!find(e)) return;
    id = null;
    stick.classList.add('hidden');
    knob.style.transform = '';
    onMove(0, 0);
  };
  addEventListener('touchend', end);
  addEventListener('touchcancel', end);
}

/** A button that reports pressed / released (for boost, fire, brake...). */
export function holdButton(el, onChange) {
  const down = (e) => { e.preventDefault(); el.classList.add('down'); onChange(true); };
  const up = (e) => { e.preventDefault(); el.classList.remove('down'); onChange(false); };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
}

// ---- Dice ----------------------------------------------------------------------

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/**
 * A big die on the phone. Tap it or give the phone a shake to roll when it's
 * your turn. The TV decides the number (so nobody can cheat) and sends it back
 * with dice.show(n).
 */
export class Dice {
  constructor(el, onRoll) {
    this.el = el;
    this.onRoll = onRoll;
    this.enabled = false;
    el.classList.add('kit-dice');
    el.innerHTML = '<div class="face"></div><span class="label"></span>';
    this.face = el.querySelector('.face');
    this.label = el.querySelector('.label');
    this.#draw(6);
    el.addEventListener('click', () => this.roll());
    // Shake to roll (Android asks no permission; iOS needs one tap first, so tapping still works).
    let lastShake = 0;
    addEventListener('devicemotion', (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || !this.enabled) return;
      const g = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      if (g > 24 && performance.now() - lastShake > 800) { lastShake = performance.now(); this.roll(); }
    });
  }

  enable(on, label = on ? 'Tap or shake to roll' : '') {
    this.enabled = on;
    this.el.classList.toggle('ready', on);
    this.label.textContent = label;
  }

  roll() {
    if (!this.enabled) return;
    this.enable(false, 'Rolling...');
    this.el.classList.add('rolling');
    buzz(30);
    this.spin = setInterval(() => this.#draw(1 + Math.floor(Math.random() * 6)), 70);
    this.onRoll();
  }

  /** Land on the TV's number. */
  show(n, label = '') {
    clearInterval(this.spin);
    this.el.classList.remove('rolling');
    this.#draw(n);
    this.label.textContent = label;
    buzz(n === 6 ? [40, 60, 40] : 40);
  }

  #draw(n) {
    this.face.innerHTML = Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[n].includes(i) ? 'on' : ''}"></i>`).join('');
  }
}

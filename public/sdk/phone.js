// Game SDK, phone side.
//
// A game's phone page (its controller) runs inside the hub's phone page, which
// has already joined the room. This module is how the controller talks to the
// game on the TV.
//
//   import { Phone } from '/sdk/phone.js';
//   const phone = new Phone();
//   phone.on('me', (me) => ...);         // { slot, name, color, host }
//   phone.on('status', (msg) => ...);    // the TV game sent { t: 'status', ... }
//   phone.on('lag', (ms) => ...);        // round trip phone -> TV -> phone
//   phone.connect();
//   phone.send({ t: 'in', x: 0.5 });     // to the game on the TV
//   phone.leave();                       // leave the room (back to the join screen)
//   phone.exitToMenu();                  // host only: back to the games menu
//   phone.motionReady                    // true when the page may read motion sensors
//   phone.useMotion();                   // move to the hub's HTTPS address so it can
//
// Phone browsers only give motion sensors (gyro, tilt, shake) to secure pages, and
// phones join over plain http. A game that needs them calls useMotion(): the phone
// reloads on the hub's HTTPS address, shows a one-time certificate warning, and
// rejoins in the same slot. If the server has no HTTPS, 'motion-off' fires instead.
// iPhones also need DeviceMotionEvent.requestPermission() from a tap.
//
// Events: me (also fires when the host changes), lag, plus one event per
// message type the TV game sends.

export class Phone {
  constructor() {
    this.me = null;
    this.handlers = {};
    this.parent = window.parent !== window ? window.parent : null;
  }

  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  emit(event, ...args) { (this.handlers[event] || []).forEach((fn) => fn(...args)); }

  connect() {
    if (!this.parent) {
      document.body.innerHTML = '<p style="font:600 20px system-ui;color:#fff;text-align:center;margin-top:40vh">Scan the QR code on the TV to play.</p>';
      return;
    }
    addEventListener('message', (e) => {
      if (e.source !== this.parent || !e.data || typeof e.data.hub !== 'string') return;
      const d = e.data;
      if (d.hub === 'me') { this.me = d.me; this.emit('me', d.me); }
      else if (d.hub === 'lag') this.emit('lag', d.ms);
      else if (d.hub === 'secure-off') this.emit('motion-off');
      else if (d.hub === 'msg' && d.msg && typeof d.msg.t === 'string') this.emit(d.msg.t, d.msg);
    });
    this.#post({ hub: 'ready' });
  }

  /** Send a message to the game on the TV. */
  send(msg) { this.#post({ hub: 'send', msg }); }
  /** True when this page may read motion sensors (it's on a secure address). */
  get motionReady() { return window.isSecureContext; }
  /** Move the phone to the hub's HTTPS address so motion sensors work (keeps the slot). */
  useMotion() { if (!this.motionReady) this.#post({ hub: 'secure' }); }
  /** Leave the room. */
  leave() { this.#post({ hub: 'leave' }); }
  /** Ask the TV to close this game and show the games menu (host only). */
  exitToMenu() { this.#post({ hub: 'menu' }); }

  #post(data) { this.parent?.postMessage(data, location.origin); }
}

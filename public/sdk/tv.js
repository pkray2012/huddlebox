// Game SDK, TV side.
//
// A game's TV page runs inside the hub's TV screen (in an iframe). This module
// is its only link to the players: who is in the room, what their phones send,
// and how to talk back. The hub keeps players connected between games, so a
// game never deals with QR codes, joining or reconnect tokens.
//
//   import { Hub } from '/sdk/tv.js';
//   const hub = new Hub();
//   hub.on('join', (p) => ...);              // p = { slot, name, color, lag, connected }
//   hub.on('input', (slot, msg) => ...);     // a phone sent { t: 'in', ... }
//   hub.on('anything', (slot, msg) => ...);  // a phone sent { t: 'anything', ... }
//   hub.connect();                           // call once, after adding handlers
//   hub.send(slot, { t: 'status', hp: 80 }); // to one phone
//   hub.broadcast({ t: 'phase', phase: 'play' });
//
// Events: config, join, rejoin, lost (phone dropped, may come back),
// leave (player, reason), lag (player), back (TV remote Back, if you handle it),
// plus one event per message type a phone sends.

export class Hub {
  constructor() {
    this.maxPlayers = 8;
    /** @type {Map<number, {slot:number, name:string, color:string, lag:number|null, connected:boolean}>} */
    this.players = new Map();
    /** Address phones use to join, for games that show it on screen. */
    this.joinUrl = '';
    this.handlers = {};
    this.parent = window.parent !== window ? window.parent : null;
  }

  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  emit(event, ...args) { (this.handlers[event] || []).forEach((fn) => fn(...args)); }

  /** Start receiving players and messages from the hub. */
  connect() {
    if (!this.parent) {
      document.body.insertAdjacentHTML('beforeend',
        '<p style="position:fixed;inset:auto 0 40%;text-align:center;font:600 28px system-ui;color:#fff">Open the hub at <a href="/" style="color:#39f0ff">/</a> to play this game.</p>');
      return;
    }
    addEventListener('message', (e) => {
      if (e.source !== this.parent || !e.data || typeof e.data.hub !== 'string') return;
      this.#handle(e.data);
    });
    // The TV remote's Back key belongs to the hub (it opens the games menu).
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 4) {
        e.preventDefault();
        this.#post({ hub: 'back' });
      }
    });
    this.#post({ hub: 'ready' });
    // Once a few frames have been drawn, the hub takes its loading screen away.
    let frames = 0;
    const count = () => { if (++frames < 4) requestAnimationFrame(count); else this.#post({ hub: 'shown' }); };
    requestAnimationFrame(count);
  }

  /** Send to one phone. */
  send(slot, msg) { this.#post({ hub: 'send', to: slot, msg }); }
  /** Send to every phone. */
  broadcast(msg) { this.#post({ hub: 'send', msg }); }

  /** Remove a player from the room (e.g. idle). Their phone is told why and can rejoin. */
  kick(slot, reason) {
    const p = this.players.get(slot);
    this.#post({ hub: 'kick', slot, reason });
    if (p) { this.players.delete(slot); this.emit('leave', p, reason); }
  }

  /** Close this game and go back to the games menu. */
  exitToMenu() { this.#post({ hub: 'menu' }); }

  #post(data) { this.parent?.postMessage(data, location.origin); }

  #handle(d) {
    switch (d.hub) {
      case 'init':
        this.maxPlayers = d.maxPlayers;
        this.joinUrl = d.joinUrl;
        this.emit('config', { maxPlayers: d.maxPlayers });
        for (const p of d.players) this.#join(p);
        break;
      case 'join':
        this.#join(d.player);
        break;
      case 'lost': {
        const p = this.players.get(d.slot);
        if (p) { p.connected = false; this.emit('lost', p); }
        break;
      }
      case 'leave': {
        const p = this.players.get(d.slot);
        if (p) { this.players.delete(d.slot); this.emit('leave', p, d.reason); }
        break;
      }
      case 'lag': {
        const p = this.players.get(d.slot);
        if (p) { p.lag = d.ms; this.emit('lag', p); }
        break;
      }
      case 'msg': {
        const { slot, msg } = d;
        if (!msg || typeof msg.t !== 'string' || !this.players.has(slot)) return;
        if (msg.t === 'in') this.emit('input', slot, msg);
        else this.emit(msg.t, slot, msg);
        break;
      }
    }
  }

  #join(info) {
    const existing = this.players.get(info.slot);
    const p = { slot: info.slot, name: info.name, color: info.color, lag: info.lag ?? existing?.lag ?? null, connected: true };
    this.players.set(p.slot, p);
    this.emit(existing ? 'rejoin' : 'join', p);
  }
}

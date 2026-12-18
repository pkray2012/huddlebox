// Hub: the reusable TV-side layer that every party game plugs into.
// It owns the connection to the local server, the player slots and colors,
// and the lag meter. Games only see players, inputs and a send() function.

export const PLAYER_COLORS = ['#39f0ff', '#ff4fd8', '#ffd23f', '#7dff6a'];

export class Hub {
  constructor({ maxPlayers = 4 } = {}) {
    this.maxPlayers = maxPlayers;
    /** @type {Map<number, {slot:number, name:string, color:string, lag:number|null, connected:boolean}>} */
    this.players = new Map();
    this.handlers = {};
    this.ws = null;
  }

  on(event, fn) { (this.handlers[event] ||= []).push(fn); return this; }
  emit(event, ...args) { (this.handlers[event] || []).forEach((fn) => fn(...args)); }

  connect() {
    const ws = new WebSocket(`ws://${location.host}/?role=tv`);
    this.ws = ws;
    ws.onmessage = (e) => this.#handle(JSON.parse(e.data));
    ws.onclose = (e) => {
      if (e.code === 4000) return; // another TV screen took over
      setTimeout(() => this.connect(), 1000);
    };
  }

  /** Send to one phone. */
  send(slot, msg) { this.#raw({ ...msg, to: slot }); }
  /** Send to every phone. */
  broadcast(msg) { this.#raw(msg); }

  #raw(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }

  #handle(msg) {
    const { slot } = msg;
    switch (msg.t) {
      case 'join': {
        const existing = this.players.get(slot);
        const p = {
          slot, name: msg.name, color: PLAYER_COLORS[slot],
          lag: existing?.lag ?? null, connected: true,
        };
        this.players.set(slot, p);
        this.send(slot, { t: 'you', color: p.color, name: p.name });
        this.emit(existing ? 'rejoin' : 'join', p);
        break;
      }
      case 'leave': {
        const p = this.players.get(slot);
        if (!p) return;
        this.players.delete(slot);
        this.emit('leave', p);
        break;
      }
      case 'ping':
        // Answer straight away so the phone measures phone -> TV -> phone.
        this.send(slot, { t: 'pong', id: msg.id });
        break;
      case 'lag': {
        const p = this.players.get(slot);
        if (p) { p.lag = msg.ms; this.emit('lag', p); }
        break;
      }
      case 'in':
        this.emit('input', slot, msg);
        break;
      default:
        this.emit(msg.t, slot, msg);
    }
  }
}

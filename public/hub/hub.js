// Hub: the reusable TV-side layer that every party game plugs into.
// It owns the connection to the local server, the player slots and colors,
// and the lag meter. Games only see players, inputs and a send() function.

export const PLAYER_COLORS = ['#39f0ff', '#ff4fd8', '#ffd23f', '#7dff6a', '#ff8a3d', '#a77bff', '#ff4f6a', '#f2f5ff'];

export class Hub {
  constructor({ maxPlayers = 8 } = {}) {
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

  /** Remove a player from the room (e.g. idle). The phone is told why and can rejoin. */
  kick(slot, reason) {
    const p = this.players.get(slot);
    this.#raw({ t: 'kick', slot, reason });
    if (p) { this.players.delete(slot); this.emit('leave', p, reason); }
  }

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
      case 'config':
        this.maxPlayers = msg.maxPlayers;
        this.emit('config', msg);
        break;
      case 'leave': {
        // reason: 'quit' (pressed Exit) or 'lost' (connection dropped, may come back)
        const p = this.players.get(slot);
        if (!p) return;
        if (msg.reason === 'lost') { p.connected = false; this.emit('lost', p); break; }
        this.players.delete(slot);
        this.emit('leave', p, msg.reason);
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

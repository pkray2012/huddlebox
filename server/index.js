// Local party server.
// Serves the TV page and the phone controller page, and relays messages
// between phones and the TV over WebSocket. The TV runs all game logic;
// this server only routes messages and hands out player slots.

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

const PORT = Number(process.env.PORT) || 8080;
const MAX_PLAYERS = Math.min(8, Number(process.env.MAX_PLAYERS) || 8);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

/** First non-internal IPv4 address, so phones on the same Wi-Fi can reach us. */
function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return 'localhost';
}

const HOST = process.env.PUBLIC_HOST || lanAddress();
const JOIN_URL = `http://${HOST}:${PORT}/play`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = url.pathname;

  if (p === '/join.json') {
    res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
    res.end(JSON.stringify({ url: JOIN_URL }));
    return;
  }
  if (p === '/qr.svg') {
    const svg = await QRCode.toString(JOIN_URL, {
      type: 'svg', margin: 1, color: { dark: '#0b0f1aff', light: '#ffffffff' },
    });
    res.writeHead(200, { 'content-type': MIME['.svg'], 'cache-control': 'no-store' });
    res.end(svg);
    return;
  }

  if (p === '/') p = '/tv/index.html';
  if (p === '/play' || p === '/play/') p = '/controller/index.html';

  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

// ---- Rooms -------------------------------------------------------------
// One room per server: one TV and up to 8 phones.

const wss = new WebSocketServer({ server, perMessageDeflate: false });

/** @type {import('ws').WebSocket | null} */
let tv = null;
/** slot -> { ws, token, name } */
const slots = new Array(MAX_PLAYERS).fill(null);

const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function freeSlot(token) {
  const again = slots.findIndex((s) => s && s.token === token);
  if (again !== -1) return again;
  // An empty slot first; only take a dropped player's slot when the room is otherwise full.
  const empty = slots.indexOf(null);
  return empty !== -1 ? empty : slots.findIndex((s) => s.ws === null);
}

wss.on('connection', (ws, req) => {
  const role = new URL(req.url, 'http://x').searchParams.get('role');

  if (role === 'tv') {
    if (tv) tv.close(4000, 'replaced');
    tv = ws;
    send(tv, { t: 'config', maxPlayers: MAX_PLAYERS });
    // Tell the new TV about phones already connected.
    slots.forEach((s, slot) => {
      if (s && s.ws) send(tv, { t: 'join', slot, name: s.name });
    });
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      // TV removes an idle or disconnected player: free the slot and tell the phone why.
      if (msg.t === 'kick' && slots[msg.slot]) {
        const s = slots[msg.slot];
        slots[msg.slot] = null;
        send(s.ws, { t: 'kicked', reason: msg.reason });
        s.ws?.close(4002, 'kicked');
        return;
      }
      // TV -> one phone ({to: slot}) or all phones.
      if (typeof msg.to === 'number') send(slots[msg.to]?.ws, msg);
      else slots.forEach((s) => s && send(s.ws, msg));
    });
    ws.on('close', () => { if (tv === ws) tv = null; });
    return;
  }

  // Phone controller.
  let slot = -1;
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }

    if (msg.t === 'hello') {
      const token = String(msg.token || '').slice(0, 64);
      const name = String(msg.name || 'Player').slice(0, 12);
      slot = freeSlot(token);
      if (slot === -1) { send(ws, { t: 'full' }); ws.close(); return; }
      const old = slots[slot];
      if (old && old.ws && old.ws !== ws) old.ws.close(4001, 'replaced');
      slots[slot] = { ws, token, name };
      send(ws, { t: 'welcome', slot });
      send(tv, { t: 'join', slot, name });
      return;
    }
    if (slot === -1) return;
    if (msg.t === 'bye') {
      // Player pressed Exit: give the slot away now.
      slots[slot] = null;
      send(tv, { t: 'leave', slot, reason: 'quit' });
      slot = -1;
      ws.close(4003, 'bye');
      return;
    }
    // Everything else from a phone goes to the TV, tagged with its slot.
    msg.slot = slot;
    send(tv, msg);
  });
  ws.on('close', () => {
    if (slot !== -1 && slots[slot]?.ws === ws) {
      // Keep the token so the same phone gets its slot back if it reconnects.
      slots[slot].ws = null;
      send(tv, { t: 'leave', slot, reason: 'lost' });
    }
  });
});

server.listen(PORT, () => {
  console.log('\n  Party Hub server running\n');
  console.log(`  TV screen:   http://${HOST}:${PORT}/`);
  console.log(`  Phones join: ${JOIN_URL}\n`);
  console.log('  Open the TV screen on the big display, then scan the QR code with phones.\n');
});

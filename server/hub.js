// The hub's server, as a function so tests can start one of their own.
// Serves the TV page and the phone controller page, and relays messages
// between phones and the TV over WebSocket. The TV runs all game logic;
// this server only routes messages and hands out player slots.

import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

/** Largest message a phone or the TV may send. Same limit as the Kotlin server. */
const MAX_MESSAGE = 64 * 1024;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

/** A message from a phone or the TV, or null if it isn't a JSON object. */
function parse(data) {
  try {
    const msg = JSON.parse(data);
    return msg && typeof msg === 'object' && !Array.isArray(msg) ? msg : null;
  } catch { return null; }
}

/** The file a URL path points to inside public/, or null if it points outside. */
function publicFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  const file = path.join(ROOT, p);
  return file.startsWith(ROOT + path.sep) ? file : null;
}

/**
 * One room: a TV and up to `maxPlayers` phones.
 *
 * `joinUrl` goes in the QR code. `tls` ({ key, cert }) turns on the second,
 * HTTPS server, and `secureUrl` is the join address on it.
 * Returns the servers without starting them; the caller picks the ports.
 */
export function createHub({ joinUrl, secureUrl = null, tls = null, maxPlayers = 8 }) {
  async function serve(req, res) {
    let p = req.url.split('?')[0];

    if (p === '/join.json') {
      res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
      res.end(JSON.stringify({ url: joinUrl, secureUrl: secureServer?.listening ? secureUrl : null }));
      return;
    }
    if (p === '/qr.svg') {
      const svg = await QRCode.toString(joinUrl, {
        type: 'svg', margin: 1, color: { dark: '#0b0f1aff', light: '#ffffffff' },
      });
      res.writeHead(200, { 'content-type': MIME['.svg'], 'cache-control': 'no-store' });
      res.end(svg);
      return;
    }

    if (p === '/') p = '/tv/index.html';
    if (p === '/play' || p === '/play/') p = '/controller/index.html';

    const file = publicFile(p);
    if (!file) { res.writeHead(403).end('Forbidden'); return; }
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
  }

  const server = http.createServer(serve);
  const secureServer = tls && https.createServer(tls, serve);

  // ---- Rooms -------------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: MAX_MESSAGE });
  for (const srv of [server, secureServer]) {
    srv?.on('upgrade', (req, socket, head) => wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req)));
  }

  /** @type {import('ws').WebSocket | null} */
  let tv = null;
  /** slot -> { ws, token, name } */
  const slots = new Array(maxPlayers).fill(null);

  const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

  function freeSlot(token) {
    const again = slots.findIndex((s) => s && s.token === token);
    if (again !== -1) return again;
    // An empty slot first; only take a dropped player's slot when the room is otherwise full.
    const empty = slots.indexOf(null);
    return empty !== -1 ? empty : slots.findIndex((s) => s.ws === null);
  }

  wss.on('connection', (ws, req) => {
    // A broken frame or dropped connection ends that connection only ('close' follows).
    ws.on('error', () => {});
    const role = new URLSearchParams(req.url.split('?')[1]).get('role');

    if (role === 'tv') {
      if (tv) tv.close(4000, 'replaced');
      tv = ws;
      send(tv, { t: 'config', maxPlayers });
      // Tell the new TV about phones already connected.
      slots.forEach((s, slot) => {
        if (s && s.ws) send(tv, { t: 'join', slot, name: s.name });
      });
      ws.on('message', (data) => {
        const msg = parse(data);
        if (!msg) return;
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
      const msg = parse(data);
      if (!msg) return;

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

  return { server, secureServer };
}

// The hub's server: joining, relaying, reconnecting, and staying up when it's sent rubbish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import WebSocket from 'ws';

import { createHub } from '../server/hub.js';

/** Start a hub on a free port. Everything is closed when the test ends. */
async function startHub(t, options = {}) {
  const { server } = createHub({ joinUrl: 'http://tv.test/play', ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  const sockets = [];
  t.after(() => {
    sockets.forEach((ws) => ws.terminate());
    server.close();
    server.closeAllConnections();
  });
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    /** Connect a TV (role 'tv') or a phone. `next(type)` waits for a message of that type. */
    async connect(role = 'phone') {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/?role=${role}`);
      sockets.push(ws);
      const seen = [], waiting = [];
      ws.on('message', (data) => { seen.push(JSON.parse(data)); waiting.forEach((check) => check()); });
      await once(ws, 'open');
      const next = (type) => new Promise((resolve) => {
        const check = () => {
          const i = seen.findIndex((m) => m.t === type);
          if (i === -1) return false;
          resolve(seen.splice(i, 1)[0]);
          return true;
        };
        if (!check()) { const again = () => { if (check()) waiting.splice(waiting.indexOf(again), 1); }; waiting.push(again); }
      });
      return { ws, next, send: (msg) => ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)) };
    },
  };
}

/** Send raw bytes and return what comes back. */
function raw(port, text) {
  return new Promise((resolve, reject) => {
    let reply = '';
    const socket = net.connect(port, '127.0.0.1', () => socket.end(text));
    socket.on('data', (d) => { reply += d; });
    socket.on('close', () => resolve(reply));
    socket.on('error', reject);
  });
}

test('serves the pages, the join address and the QR code', async (t) => {
  const hub = await startHub(t);
  for (const path of ['/', '/play', '/games/index.json']) assert.equal((await fetch(hub.url + path)).status, 200, path);
  assert.deepEqual(await (await fetch(`${hub.url}/join.json`)).json(), { url: 'http://tv.test/play', secureUrl: null });
  assert.match(await (await fetch(`${hub.url}/qr.svg`)).text(), /<svg/);
  assert.equal((await fetch(`${hub.url}/nope.js`)).status, 404);
});

test('never serves files outside public/', async (t) => {
  const hub = await startHub(t);
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/%']) {
    assert.match(await raw(hub.port, `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 403/, path);
  }
});

test('relays messages between the TV and phones', async (t) => {
  const hub = await startHub(t);
  const tv = await hub.connect('tv');
  assert.equal((await tv.next('config')).maxPlayers, 8);
  const a = await hub.connect(), b = await hub.connect();
  a.send({ t: 'hello', token: 'a', name: 'Asha' });
  assert.equal((await a.next('welcome')).slot, 0);
  b.send({ t: 'hello', token: 'b', name: 'Ben' });
  assert.equal((await b.next('welcome')).slot, 1);
  assert.deepEqual(await tv.next('join'), { t: 'join', slot: 0, name: 'Asha' });

  b.send({ t: 'in', x: 1, slot: 0 }); // a phone can't pretend to be another
  assert.deepEqual(await tv.next('in'), { t: 'in', x: 1, slot: 1 });
  tv.send({ t: 'only-b', to: 1 });
  tv.send({ t: 'all' });
  await b.next('only-b');
  const first = await Promise.race([a.next('only-b'), a.next('all')]);
  assert.equal(first.t, 'all');
});

test('a phone that drops gets its slot back, and a full room says so', async (t) => {
  const hub = await startHub(t, { maxPlayers: 1 });
  const tv = await hub.connect('tv');
  const phone = await hub.connect();
  phone.send({ t: 'hello', token: 'a', name: 'Asha' });
  await phone.next('welcome');
  const other = await hub.connect();
  other.send({ t: 'hello', token: 'b', name: 'Ben' });
  await other.next('full');

  phone.ws.terminate();
  assert.equal((await tv.next('leave')).reason, 'lost');
  const again = await hub.connect();
  again.send({ t: 'hello', token: 'a', name: 'Asha' });
  assert.equal((await again.next('welcome')).slot, 0);
  tv.send({ t: 'kick', slot: 0, reason: 'idle' });
  assert.equal((await again.next('kicked')).reason, 'idle');
});

test('bad requests and messages do not stop the server', async (t) => {
  const hub = await startHub(t);
  await raw(hub.port, 'GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  const phone = await hub.connect();
  for (const text of ['null', '5', '[]', '{', '""']) phone.send(text);
  phone.send({ t: 'hello', token: 'a', name: 'Asha' });
  await phone.next('welcome');
  const broken = await hub.connect();
  broken.ws.on('error', () => {});
  broken.ws._socket.write(Buffer.from([0xff, 0xff, 1, 2, 3])); // not a WebSocket frame
  await once(broken.ws, 'close');
  assert.equal((await fetch(hub.url)).status, 200);
});

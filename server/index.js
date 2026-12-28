// Runs the hub on this computer: `npm start`. Settings come from the environment (see README.md).

import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHub } from './hub.js';
import { loadOrCreate } from './tls.js';

const PORT = Number(process.env.PORT) || 8080;
// HTTPS for games that read phone motion sensors (browsers only allow them on secure pages).
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 8443;
const MAX_PLAYERS = Math.min(8, Number(process.env.MAX_PLAYERS) || 8);
const CERT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '.cert');

/** First non-internal IPv4 address, so phones on the same Wi-Fi can reach us. */
function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return 'localhost';
}

const host = process.env.PUBLIC_HOST || lanAddress();
const joinUrl = `http://${host}:${PORT}/play`;
const secureUrl = `https://${host}:${HTTPS_PORT}/play`;
const { server, secureServer } = createHub({ joinUrl, secureUrl, tls: loadOrCreate(CERT_DIR), maxPlayers: MAX_PLAYERS });

server.listen(PORT, () => {
  console.log('\n  Huddlebox server running\n');
  console.log(`  TV screen:   http://${host}:${PORT}/`);
  console.log(`  Phones join: ${joinUrl}\n`);
  console.log('  Open the TV screen on the big display, then scan the QR code with phones.\n');
});
secureServer.on('error', (e) => console.log(`  HTTPS off (${e.code}): games can't use phone motion sensors.`));
secureServer.listen(HTTPS_PORT, () => console.log(`  Motion games: ${secureUrl} (phones accept the certificate once)\n`));

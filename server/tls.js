// A self-signed certificate for the hub's HTTPS port.
//
// Phone browsers only give motion sensors (gyro aiming, tilt steering) to
// secure pages. There's no certificate authority on a home network, so the
// server makes its own certificate once, keeps it in server/.cert/, and each
// phone accepts it once. Same approach as android/server Tls.kt.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function tlv(tag, body) {
  const n = body.length;
  const len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : [0x82, n >> 8, n & 0xff];
  return Buffer.concat([Buffer.from([tag, ...len]), body]);
}
const seq = (...parts) => tlv(0x30, Buffer.concat(parts));

function utcTime(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

/** Minimal X.509 v3 certificate (DER) for an EC P-256 key pair, signed by itself. */
export function selfSigned({ publicKey, privateKey }, name = 'Party Hub', now = new Date()) {
  const ecdsaSha256 = seq(tlv(0x06, Buffer.from([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])));
  const cn = seq(tlv(0x31, seq(tlv(0x06, Buffer.from([0x55, 0x04, 0x03])), tlv(0x0c, Buffer.from(name)))));
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x3f) | 0x10;
  const day = 864e5;
  const validity = seq(
    tlv(0x17, Buffer.from(utcTime(new Date(now - day)))),
    tlv(0x17, Buffer.from(utcTime(new Date(+now + 3650 * day)))),
  );
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const tbs = seq(tlv(0xa0, tlv(0x02, Buffer.from([2]))), tlv(0x02, serial), ecdsaSha256, cn, validity, cn, spki);
  const sig = crypto.sign('sha256', tbs, privateKey);
  return seq(tbs, ecdsaSha256, tlv(0x03, Buffer.concat([Buffer.from([0]), sig])));
}

const pem = (label, der) => `-----BEGIN ${label}-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

/** { key, cert } in PEM, made on first use and kept in `dir`. */
export function loadOrCreate(dir) {
  const keyFile = path.join(dir, 'key.pem'), certFile = path.join(dir, 'cert.pem');
  try {
    return { key: fs.readFileSync(keyFile, 'utf8'), cert: fs.readFileSync(certFile, 'utf8') };
  } catch { /* first run */ }
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const key = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const cert = pem('CERTIFICATE', selfSigned(pair));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, key, { mode: 0o600 });
  fs.writeFileSync(certFile, cert);
  return { key, cert };
}

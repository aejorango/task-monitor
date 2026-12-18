// public/connector/pair.mjs — run once by connect.sh: trades the pairing code
// the app showed for a sign-in on this Mac.
//
//   node pair.mjs <code>
//
// 1. Reads connectorPairings/<id> (readable without signing in, for 15
//    minutes, by whoever has the id — and the token in it is encrypted with a
//    key that is only in the code, never in Firestore).
// 2. Decrypts the refresh token, signs in with it, checks it is the person
//    the pairing was made for.
// 3. Puts the token in the Keychain, records this Mac as a connected device,
//    and deletes the pairing so the code in the shell history is dead.

import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  client, decodeCode, decryptToken, exchangeRefreshToken, setSecret, writeConfig,
  writeJson, tokenEmail, readConfig, isMain,
} from './tm.mjs';

function computerName() {
  try { return execFileSync('scutil', ['--get', 'ComputerName'], { encoding: 'utf8' }).trim(); } catch { return os.hostname(); }
}

export async function pair(code) {
  const c = decodeCode(code);
  if (!c) throw new Error('That is not a Task Monitor connection code. Copy the whole line from Settings again.');
  const cfg = { origin: c.o, projectId: c.p, apiKey: c.k };

  const pairing = await client(cfg, { token: false }).get(`connectorPairings/${c.id}`)
    .catch((e) => { throw new Error(e.status === 403 ? 'This code has expired. Press Connect again in Settings for a new one.' : `Could not reach Task Monitor: ${e.message}`); });
  if (!pairing) throw new Error('This code has expired or was already used. Press Connect again in Settings for a new one.');

  let refresh;
  try { refresh = decryptToken(pairing, c.s); } catch { throw new Error('This code does not match its pairing. Copy the whole line again.'); }
  const t = await exchangeRefreshToken(c.k, refresh, c.o);
  if (t.uid !== pairing.userId) throw new Error('The sign-in in this code belongs to somebody else.');

  setSecret(t.refreshToken);
  const old = readConfig();
  const deviceId = old?.userId === t.uid && old?.deviceId ? old.deviceId : crypto.randomBytes(10).toString('hex');
  const full = { ...cfg, userId: t.uid, deviceId, pairedAt: new Date().toISOString() };
  writeConfig(full);
  writeJson('token.json', { idToken: t.idToken, uid: t.uid, expiresAt: t.expiresAt });
  writeJson('device.json', { checkedAt: Date.now(), revoked: false });

  const db = client(full, { token: t.idToken });
  await db.patch(`connectorDevices/${deviceId}`, {
    userId: t.uid, name: computerName(), platform: `${os.platform()} ${os.release()}`,
    createdAt: new Date(), lastSeenAt: new Date(), revoked: false,
  });
  await db.remove(`connectorPairings/${c.id}`).catch(() => { /* it expires anyway */ });
  return { email: tokenEmail(t.idToken), deviceName: computerName() };
}

if (isMain(import.meta.url)) {
  pair(process.argv[2]).then(
    ({ email }) => { console.log(`  ✓ Signed in${email ? ` as ${email}` : ''}`); },
    (e) => { console.error(`  ✗ ${e.message}`); process.exit(1); },
  );
}

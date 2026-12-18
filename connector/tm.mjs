// public/connector/tm.mjs — the connector's one door to Task Monitor.
//
// The connector is the small program the one-paste installer puts in
// ~/.task-monitor. It has no dependencies (Node's own fetch and crypto) and
// no server of its own: it signs in AS THE PERSON, with the refresh token the
// app handed it once through a pairing code, and talks to Firestore's REST API
// with that person's ID token — so firestore.rules decide what it may do,
// exactly as they do for the browser.
//
// The refresh token lives in the macOS Keychain, never in a plain file.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Its own folder inside ~/.task-monitor: the AI bridge keeps its settings and
// token in ~/.task-monitor itself, and nothing here may ever touch those.
export const DIR = process.env.TM_CONNECTOR_DIR || path.join(os.homedir(), '.task-monitor', 'connector');
export const KEYCHAIN_SERVICE = 'task-monitor-connector';
export const VERSION = '1';

/** True when this module is the program being run, not an import. */
export const isMain = (metaUrl) => !!process.argv[1] && metaUrl === pathToFileURL(process.argv[1]).href;

// ── Local files ─────────────────────────────────────────────────────────────
const file = (name) => path.join(DIR, name);

export function readJson(name, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}
export function writeJson(name, value) {
  fs.mkdirSync(path.dirname(file(name)), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file(name), JSON.stringify(value, null, 2), { mode: 0o600 });
}
export const readConfig = () => readJson('config.json');
export const writeConfig = (cfg) => writeJson('config.json', cfg);

/** Append to ~/.task-monitor/connector/connector.log; the hook must never print. */
export function log(msg) {
  try {
    const f = file('connector.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, `${f}.1`);
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`, { mode: 0o600 });
  } catch { /* nowhere left to say it */ }
}

// ── The secret: macOS Keychain (a file only when testing) ──────────────────
export function getSecret() {
  if (process.env.TASK_MONITOR_SECRET_FILE) {
    try { return fs.readFileSync(process.env.TASK_MONITOR_SECRET_FILE, 'utf8').trim(); } catch { return ''; }
  }
  try {
    return execFileSync('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
}
export function setSecret(value) {
  if (process.env.TASK_MONITOR_SECRET_FILE) {
    fs.writeFileSync(process.env.TASK_MONITOR_SECRET_FILE, value, { mode: 0o600 });
    return;
  }
  execFileSync('security', ['add-generic-password', '-U', '-a', os.userInfo().username,
    '-s', KEYCHAIN_SERVICE, '-w', value], { stdio: 'ignore' });
}
export function deleteSecret() {
  if (process.env.TASK_MONITOR_SECRET_FILE) {
    try { fs.unlinkSync(process.env.TASK_MONITOR_SECRET_FILE); } catch { /* gone */ }
    return;
  }
  try { execFileSync('security', ['delete-generic-password', '-s', KEYCHAIN_SERVICE], { stdio: 'ignore' }); } catch { /* gone */ }
}

// ── The pairing code ────────────────────────────────────────────────────────
// Built by src/services/claudeConnector.js (connectionCode). base64url JSON:
// { v, o: app origin, p: Firebase project id, k: web API key (public),
//   id: pairing document id, s: AES-256 key (base64url) for the token in it }.
export function decodeCode(code) {
  const raw = String(code || '').trim().replace(/^tmc_/, '');
  let obj;
  try { obj = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); } catch { return null; }
  if (!obj || obj.v !== 1 || !obj.o || !obj.p || !obj.k || !obj.id || !obj.s) return null;
  return obj;
}

/** AES-256-GCM, as WebCrypto writes it: ciphertext with the 16-byte tag last. */
export function decryptToken({ cipher, iv }, secretB64url) {
  const key = Buffer.from(secretB64url, 'base64url');
  const data = Buffer.from(cipher, 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]).toString('utf8');
}

// ── Network (injectable for tests) ──────────────────────────────────────────
let fetchImpl = (...a) => globalThis.fetch(...a);
export function setFetch(fn) { fetchImpl = fn; }

// The app's own address rides on every call as the Referer: a Firebase web
// key restricted to the app's sites would otherwise refuse a call from a Mac.
const refererOf = (origin) => (origin ? { referer: `${String(origin).replace(/\/+$/, '')}/` } : {});

/** Refresh token → { idToken, refreshToken, uid, expiresAt }. */
export async function exchangeRefreshToken(apiKey, refreshToken, origin = '') {
  const res = await fetchImpl(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...refererOf(origin) },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`sign-in refused (${body?.error?.message || res.status})`);
  return {
    idToken: body.id_token,
    refreshToken: body.refresh_token || refreshToken,
    uid: body.user_id,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
}

/** A live ID token for the paired person, refreshed and cached as needed. */
export async function idToken(cfg) {
  const cached = readJson('token.json');
  if (cached?.idToken && cached.uid === cfg.userId && cached.expiresAt > Date.now() + 120000) return cached.idToken;
  const refresh = getSecret();
  if (!refresh) throw new Error('not connected: no sign-in on this Mac');
  const t = await exchangeRefreshToken(cfg.apiKey, refresh, cfg.origin);
  if (t.uid !== cfg.userId) throw new Error('signed in as somebody else');
  if (t.refreshToken !== refresh) setSecret(t.refreshToken);
  writeJson('token.json', { idToken: t.idToken, uid: t.uid, expiresAt: t.expiresAt });
  return t.idToken;
}

/** The email inside an ID token, for the installer's "connected as" line. */
export function tokenEmail(jwt) {
  try { return JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8')).email || ''; } catch { return ''; }
}

// ── Firestore REST ──────────────────────────────────────────────────────────
export function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } };
  return { stringValue: String(v) };
}
export const encodeFields = (obj) => Object.fromEntries(
  Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encodeValue(v)]),
);
export function decodeValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('referenceValue' in v) return v.referenceValue;
  return null;
}
export const decodeFields = (fields) => Object.fromEntries(Object.entries(fields || {}).map(([k, v]) => [k, decodeValue(v)]));
const docOut = (d) => ({ id: d.name.split('/').pop(), ...decodeFields(d.fields) });

export function client(cfg, { token = null } = {}) {
  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents`;
  const headers = async () => {
    const h = { 'content-type': 'application/json', ...refererOf(cfg.origin) };
    const t = token === false ? null : (token || await idToken(cfg));
    if (t) h.authorization = `Bearer ${t}`;
    return h;
  };
  const call = async (url, init = {}) => {
    const res = await fetchImpl(url, { ...init, headers: await headers() });
    if (res.status === 404) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body?.error?.message || `Firestore ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return body;
  };
  return {
    async get(docPath) {
      const d = await call(`${base}/${docPath}?key=${cfg.apiKey}`);
      return d ? docOut(d) : null;
    },
    /** Create-or-update the named fields only. */
    async patch(docPath, data) {
      const mask = Object.keys(data).filter((k) => data[k] !== undefined)
        .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
      const d = await call(`${base}/${docPath}?key=${cfg.apiKey}&${mask}`, {
        method: 'PATCH', body: JSON.stringify({ fields: encodeFields(data) }),
      });
      return d ? docOut(d) : null;
    },
    async remove(docPath) {
      await call(`${base}/${docPath}?key=${cfg.apiKey}`, { method: 'DELETE' });
    },
    /** filters: [[field, op, value]] with op EQUAL | ARRAY_CONTAINS. */
    async query(collectionId, filters = [], limit = 0) {
      const where = filters.map(([f, op, value]) => ({ fieldFilter: { field: { fieldPath: f }, op, value: encodeValue(value) } }));
      const structuredQuery = {
        from: [{ collectionId }],
        ...(where.length === 1 ? { where: where[0] } : where.length ? { where: { compositeFilter: { op: 'AND', filters: where } } } : {}),
        ...(limit ? { limit } : {}),
      };
      const rows = await call(`${base}:runQuery?key=${cfg.apiKey}`, { method: 'POST', body: JSON.stringify({ structuredQuery }) });
      return (rows || []).filter((r) => r.document).map((r) => docOut(r.document));
    },
  };
}

// ── This device ─────────────────────────────────────────────────────────────
/**
 * Is this Mac still allowed? The app's Disconnect sets `revoked`; the
 * connector checks at most every ten minutes and stops when it sees it.
 */
export async function deviceAllowed(cfg, db) {
  const cache = readJson('device.json');
  if (cache && cache.checkedAt > Date.now() - 10 * 60 * 1000) return !cache.revoked;
  let revoked = false;
  try {
    const d = await db.get(`connectorDevices/${cfg.deviceId}`);
    revoked = !d || !!d.revoked;
    if (!revoked) await db.patch(`connectorDevices/${cfg.deviceId}`, { lastSeenAt: new Date() });
  } catch (e) {
    log(`device check failed: ${e.message}`);
    return !cache?.revoked;
  }
  writeJson('device.json', { checkedAt: Date.now(), revoked });
  return !revoked;
}

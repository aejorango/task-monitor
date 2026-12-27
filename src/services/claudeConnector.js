// src/services/claudeConnector.js — the app's half of "Claude logs the work".
//
// The other half is the connector in public/connector/, which the one-paste
// line installs on a Mac: a Stop hook that drafts an activity entry from every
// Claude Code session, and Task Monitor tools inside Claude. This module is
// pure (WebCrypto is the only thing it touches), so node --test covers it.
//
// Pairing, in one paragraph: Connect makes a random id and a random AES key.
// The person's Firebase refresh token is encrypted with the key and stored at
// connectorPairings/<id> for PAIRING_TTL_MIN minutes; the id and the key go
// into the code, and the code into the command. The Mac reads the pairing
// once, decrypts the token, signs in as the person, and deletes it. Firestore
// never holds the key, and the shell history never holds a live credential.

import { friendlyError, isPermissionDenied } from './access.js';

export const PAIRING_TTL_MIN = 15;
export const DRAFTS = 'activityDrafts';

const b64url = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const utf8 = (s) => new TextEncoder().encode(s);

export const randomId = (bytes = 16) => b64url(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));

/** The token, encrypted with a fresh key: { cipher, iv } for Firestore, `secret` for the code. */
export async function sealToken(token) {
  const raw = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await globalThis.crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8(token)));
  return { cipher: b64url(cipher), iv: b64url(iv), secret: b64url(raw) };
}

/** The one argument the paste-in line carries. The connector's decodeCode reads it. */
export function connectionCode({ origin, projectId, apiKey, id, secret }) {
  return `tmc_${b64url(utf8(JSON.stringify({ v: 1, o: origin, p: projectId, k: apiKey, id, s: secret })))}`;
}

export const connectCommand = (origin, code) => `curl -fsSL ${origin}/connect.sh | bash -s -- ${code}`;
export const UNINSTALL_COMMAND = 'bash ~/.task-monitor/connector/connect.sh --uninstall';

// ── Drafts ──────────────────────────────────────────────────────────────────

/** What a draft becomes when it is accepted: addActivity's `activity` argument. */
export function draftToActivity(draft, edits = {}) {
  const hours = Math.max(0, Math.round((Number(edits.hours ?? draft.hours) || 0) * 100) / 100);
  let comment = String(edits.summary ?? draft.summary ?? '').trim();
  const files = draft.files || [];
  if (files.length && !edits.summary) {
    const shown = files.slice(0, 8).join(', ');
    comment += `${comment ? '\n\n' : ''}Files changed: ${shown}${files.length > 8 ? ` and ${files.length - 8} more` : ''}`;
  }
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(edits.date || draft.date || '') ? (edits.date || draft.date) : undefined,
    comment,
    hoursSpent: hours,
    completionStatus: edits.completionStatus || 'in-progress',
  };
}

/** Newest first; a draft that already knows its task before one that does not, on a tie. */
export function sortDrafts(drafts) {
  const at = (d) => String(d.untilTs || d.updatedAt || '');
  return [...drafts].sort((a, b) => at(b).localeCompare(at(a)) || Number(!a.taskId) - Number(!b.taskId));
}

/** "Claude Code · task-monitor" / "Claude chat". */
export function draftSource(d) {
  if (d.source === 'claude-chat') return 'Claude chat';
  return d.folder ? `Claude Code · ${d.folder}` : 'Claude Code';
}

/** "1h 25m" from minutes; the draft's real active time, shown beside the hours. */
export function fmtMinutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}

/** Last seen, in words: "just now", "5 min ago", "3 h ago", "on 2026-12-14". */
export function seenAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return 'never';
  const min = Math.round((now - t) / 60000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `on ${new Date(t).toLocaleDateString('en-CA')}`;
}

/**
 * Open tasks to offer in a draft's task picker: A–Z within project, done ones
 * out, and only from the workspaces the page is showing (`workspaceIds`: the
 * one chosen in the left sidebar, or every one under "All workspaces").
 */
export function pickableTasks(tasks, projectsById = {}, workspaceIds = []) {
  const shown = new Set(workspaceIds);
  return tasks
    .filter((t) => !t.deleted && !t.archived && t.status !== 'done' && shown.has(t.workspaceId))
    .map((t) => ({ id: t.id, title: t.title || 'Untitled', project: projectsById[t.projectId]?.name || 'No project' }))
    .sort((a, b) => a.project.localeCompare(b.project) || a.title.localeCompare(b.title));
}

// Everything the connector writes is the person's own: their pairing, their
// Mac, their drafts, their folder links. So a refusal is never "you are not
// an admin" — the generic sentence for permission-denied, which sent the one
// person who IS the admin looking for somebody else. It can only mean the
// server's rules do not know about Claude connections yet.
export const CONNECTOR_NOT_ENABLED =
  'The server is not accepting Claude connections yet: its security rules have '
  + 'not been updated for this feature. Being an admin does not change that — '
  + 'it starts working once the updated rules are published.';
export const CONNECTOR_OPERATOR_HINT =
  'connectorPairings / connectorDevices / activityDrafts / claudeFolders were refused: '
  + 'the deployed firestore.rules predate them. Run `npm run deploy:rules:firestore`.';

/** One sentence for a failed connector write: the true reason for a denial. */
export function connectorError(err, fallback) {
  return isPermissionDenied(err) ? CONNECTOR_NOT_ENABLED : friendlyError(err, fallback);
}

// A Firestore listener that fails is closed for good: nothing asks again. The
// first time that bit was the Connect panel itself — the page was opened in the
// minute before the connector's rules were published, the listener for "my
// Macs" was refused, and the Mac that then connected never appeared. So a
// connector listener that fails is opened again: soon at first, then once a
// minute, for as long as the page is open.
export const RETRY_DELAYS_MS = [5000, 15000, 30000, 60000];

/**
 * subscribe(onData, onError) → unsubscribe. Returns one unsubscribe that also
 * cancels a pending retry. `timers` is injectable for tests.
 */
export function subscribeWithRetry(subscribe, onData, { delays = RETRY_DELAYS_MS, timers = globalThis } = {}) {
  let stop = null;
  let timer = null;
  let attempt = 0;
  let closed = false;
  const open = () => {
    if (closed) return;
    let failed = false;
    stop = subscribe((data) => { attempt = 0; onData(data); }, () => {
      if (failed || closed) return;
      failed = true;
      const wait = delays[Math.min(attempt, delays.length - 1)];
      attempt += 1;
      try { stop?.(); } catch { /* already closed */ }
      timer = timers.setTimeout(open, wait);
    });
  };
  open();
  return () => {
    closed = true;
    if (timer) timers.clearTimeout(timer);
    try { stop?.(); } catch { /* already closed */ }
  };
}

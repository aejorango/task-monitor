// public/connector/hook.mjs — turns every Claude Code session into a DRAFT
// activity entry in Task Monitor. Installed as a Stop hook in
// ~/.claude/settings.json, so it runs at the end of every turn, in the
// terminal and in the desktop app's Code tab alike.
//
// Two halves, because a hook that makes Claude wait is a hook people remove:
//   called by Claude  → read the hook input, hand it to a detached worker,
//                       exit 0 at once, print nothing;
//   --work <file>     → read the transcript, write the draft.
//
// One draft per session, rewritten as the session goes on, so a long session
// is one entry that keeps growing, not one entry per turn. Once the person
// Accepts or Discards it in the app, the next turn starts a new draft that
// counts only the work after that point (`segment`).

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DIR, client, deviceAllowed, isMain, log, readConfig, readJson, writeJson } from './tm.mjs';
import { localDay, parseTranscript, summarizeSegment, worthDrafting } from './transcript.mjs';

const safeId = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 120);

/** The folder link that covers `cwd`: the longest one that contains it. */
export function folderFor(links, cwd) {
  const norm = (p) => String(p || '').replace(/\/+$/, '');
  const here = norm(cwd);
  return (links || [])
    .filter((l) => l.path && (here === norm(l.path) || here.startsWith(`${norm(l.path)}/`)))
    .sort((a, b) => norm(b.path).length - norm(a.path).length)[0] || null;
}

/** The draft document for a session segment: the first keeps the session id. */
export const draftId = (sessionId, segment) => (segment > 1 ? `${sessionId}~${segment}` : sessionId);

// "Is there a draft for this session yet?" For a new session there is not —
// and the rules read a draft only when it is yours, which a missing document
// cannot show, so the server answers 403, not 404. That refusal stopped the
// very first draft ever written. A refused read of a draft is "not there yet";
// if the person genuinely may not write drafts, the write that follows says so.
export async function readDraft(db, id) {
  try { return await db.get(`activityDrafts/${id}`); } catch (err) {
    if (err?.status === 403) return null;
    throw err;
  }
}

async function work(payloadFile) {
  const cfg = readConfig();
  if (!cfg?.userId) return;
  const payload = readJson(path.relative(DIR, payloadFile));
  try { fs.unlinkSync(payloadFile); } catch { /* another worker took it */ }
  if (!payload?.session_id || !payload.transcript_path) return;
  const sid = safeId(payload.session_id);

  const db = client(cfg);
  if (!await deviceAllowed(cfg, db)) { log('this Mac was disconnected in the app; no draft written'); return; }

  const entries = parseTranscript(fs.readFileSync(payload.transcript_path, 'utf8'));
  const stateName = `sessions/${sid}.json`;
  const state = readJson(stateName, { segment: 1, fromTs: null });

  // Accepted or discarded already? Then this turn starts the next segment.
  let existing = await readDraft(db, draftId(sid, state.segment));
  for (let i = 0; existing && existing.status !== 'pending' && i < 5; i += 1) {
    state.fromTs = existing.untilTs || state.fromTs;
    state.segment += 1;
    existing = await readDraft(db, draftId(sid, state.segment));
  }

  const cwd = payload.cwd || '';
  const seg = summarizeSegment(entries, { fromTs: state.fromTs, cwd });
  writeJson(stateName, state);
  if (!worthDrafting(seg)) return;

  // Which task? Started from the app → it says. Otherwise a folder the
  // person linked. Otherwise none: the app asks when they accept.
  let link = process.env.TASK_MONITOR_TASK_ID ? { taskId: process.env.TASK_MONITOR_TASK_ID } : null;
  if (!link) {
    const links = await db.query('claudeFolders', [['userId', 'EQUAL', cfg.userId]]).catch(() => []);
    link = folderFor(links, cwd);
  }
  let task = null;
  if (link?.taskId) task = await db.get(`tasks/${link.taskId}`).catch(() => null);

  await db.patch(`activityDrafts/${draftId(sid, state.segment)}`, {
    userId: cfg.userId,
    deviceId: cfg.deviceId,
    source: 'claude-code',
    sessionId: sid,
    segment: state.segment,
    cwd,
    folder: path.basename(cwd) || cwd,
    title: seg.title,
    taskId: task && !task.deleted ? task.id : null,
    taskTitle: task && !task.deleted ? (task.title || '') : '',
    projectId: task?.projectId || link?.projectId || null,
    workspaceId: task?.workspaceId || null,
    date: localDay(seg.endedAt),
    hours: seg.hours,
    activeMinutes: seg.activeMinutes,
    startedAt: seg.startedAt,
    untilTs: seg.endedAt,
    prompt: seg.prompt,
    summary: seg.summary,
    files: seg.files,
    status: 'pending',
    createdAt: existing?.createdAt ? new Date(existing.createdAt) : new Date(),
    updatedAt: new Date(),
  });
}

async function enqueue() {
  if (process.env.TASK_MONITOR_NO_DRAFT) return;
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  if (!input?.session_id || !readConfig()?.userId) return;
  const q = path.join(DIR, 'queue');
  fs.mkdirSync(q, { recursive: true, mode: 0o700 });
  const f = path.join(q, `${safeId(input.session_id)}-${Date.now()}.json`);
  fs.writeFileSync(f, JSON.stringify(input), { mode: 0o600 });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--work', f], {
    detached: true, stdio: 'ignore', env: process.env,
  });
  child.unref();
}

if (isMain(import.meta.url)) {
  const run = process.argv[2] === '--work' ? work(process.argv[3]) : enqueue();
  run.catch((e) => log(`hook: ${e?.message || e}`)).finally(() => process.exit(0));
}

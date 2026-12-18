// public/connector/transcript.mjs — what a Claude Code session DID, read off
// its own transcript. Pure: no file system, no network, so it is tested by
// tests/connector/transcript.test.mjs against real-shaped lines.
//
// A transcript is JSONL. The lines that matter:
//   { type: 'user', message: { content: '<what the person typed>' }, timestamp }
//   { type: 'assistant', message: { content: [{ type: 'text' | 'tool_use', … }] }, timestamp }
//   { type: 'custom-title', customTitle }     ← the session's name, if it has one
// Everything else (attachments, snapshots, request records) is skipped.

/** A gap longer than this is somebody away from the desk, not work. */
export const IDLE_CAP_MS = 10 * 60 * 1000;
/** How much of the closing message becomes the draft's summary. */
export const SUMMARY_MAX = 1200;
/** Tools whose `file_path` is a file the session changed. */
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
/** The desktop app's end-of-turn recap: the best summary there is. */
const RECAP_TOOL = 'mcp__ccd_turn__wrap_up';

export function parseTranscript(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a half-written last line */ }
  }
  return out;
}

const textOf = (content) => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((c) => c?.type === 'text').map((c) => c.text || '').join('\n');
};

/**
 * Something a PERSON typed — not a tool result, not a slash-command echo, not
 * the "session is being continued" summary the app injects after a compact.
 */
export function isHumanPrompt(e) {
  if (e?.type !== 'user' || e.isMeta || e.isSidechain) return false;
  if (e.origin && e.origin.kind && e.origin.kind !== 'human') return false;
  const c = e.message?.content;
  if (Array.isArray(c) && c.some((x) => x?.type === 'tool_result')) return false;
  const t = textOf(c).trim();
  if (!t) return false;
  if (t.startsWith('<')) return false; // <command-name>, <local-command-…>, <system-reminder>
  if (/^This session is being continued from a previous conversation/.test(t)) return false;
  return true;
}

/** Minutes of active work: gaps between steps, each capped at IDLE_CAP_MS. */
export function activeMinutes(times) {
  const ts = times.filter(Number.isFinite).sort((a, b) => a - b);
  let ms = 0;
  for (let i = 1; i < ts.length; i += 1) ms += Math.min(ts[i] - ts[i - 1], IDLE_CAP_MS);
  return ms / 60000;
}

/** Hours to one decimal, never below 0.1 once there is any work at all. */
export function roundHours(minutes) {
  if (!(minutes > 0)) return 0;
  return Math.max(0.1, Math.round((minutes / 60) * 10) / 10);
}

const clip = (s, n) => {
  const t = String(s || '').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

const relativeTo = (file, cwd) => {
  if (cwd && file.startsWith(`${cwd}/`)) return file.slice(cwd.length + 1);
  return file;
};

/**
 * The part of a session after `fromTs` (an ISO time; null = the whole thing),
 * as a draft activity entry: when, how long, what was asked, what was done,
 * which files changed.
 */
export function summarizeSegment(entries, { fromTs = null, cwd = '' } = {}) {
  const from = fromTs ? Date.parse(fromTs) : -Infinity;
  let title = '';
  for (const e of entries) if (e?.type === 'custom-title' && e.customTitle) title = e.customTitle;

  const inSegment = entries.filter((e) => {
    if (!e?.timestamp) return false;
    const t = Date.parse(e.timestamp);
    return Number.isFinite(t) && t > from && (e.type === 'user' || e.type === 'assistant');
  });
  const times = inSegment.map((e) => Date.parse(e.timestamp));
  const prompts = inSegment.filter(isHumanPrompt).map((e) => textOf(e.message.content).trim());

  let recap = '';
  let closing = '';
  const files = [];
  for (const e of inSegment) {
    if (e.type !== 'assistant' || e.isSidechain || !Array.isArray(e.message?.content)) continue;
    for (const c of e.message.content) {
      if (c?.type === 'text' && c.text?.trim()) closing = c.text;
      if (c?.type === 'tool_use' && c.name === RECAP_TOOL && c.input?.recap) recap = c.input.recap;
      if (c?.type === 'tool_use' && EDIT_TOOLS.has(c.name)) {
        const f = c.input?.file_path || c.input?.notebook_path;
        if (f) {
          const rel = relativeTo(f, cwd);
          if (!files.includes(rel)) files.push(rel);
        }
      }
    }
  }

  const minutes = activeMinutes(times);
  const startedAt = times.length ? new Date(Math.min(...times)).toISOString() : null;
  const endedAt = times.length ? new Date(Math.max(...times)).toISOString() : null;
  return {
    title: clip(title, 120),
    startedAt,
    endedAt,
    activeMinutes: Math.round(minutes),
    hours: roundHours(minutes),
    humanCount: prompts.length,
    prompt: clip(prompts[0] || '', 300),
    summary: clip(recap || closing, SUMMARY_MAX),
    files: files.slice(0, 30),
  };
}

/** Worth a draft? A session nobody typed into, or under a minute, is not. */
export function worthDrafting(seg) {
  return !!seg && seg.humanCount > 0 && seg.activeMinutes >= 1;
}

/** The local calendar day of an ISO time, as YYYY-MM-DD (the app's date form). */
export function localDay(iso, timeZone) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('en-CA', timeZone ? { timeZone } : undefined);
}

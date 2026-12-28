// public/connector/mcp.mjs — Task Monitor as tools inside Claude (an MCP
// server over stdio). The installer registers it with Claude Code and with
// the Claude desktop app, so in either one you can say "what's on my plate
// today?", "show me the SBLAF task", "log this to that task".
//
// It only ever READS tasks and WRITES DRAFTS: nothing here changes a task or
// files an activity entry directly. A draft waits on the Dashboard until the
// person accepts it, the same as a draft the session hook writes.
//
// The protocol is newline-delimited JSON-RPC 2.0; there is no SDK, so the
// handler is a plain function the tests can call (createHandler).

import crypto from 'node:crypto';
import readline from 'node:readline';
import { client, deviceAllowed, isMain, log, readConfig, VERSION } from './tm.mjs';
import { localDay } from './transcript.mjs';

const STATUS_WORD = { todo: 'Not started', doing: 'Working on it', review: 'In review', done: 'Done' };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const TOOLS = [
  {
    name: 'my_tasks',
    description: 'List the open Task Monitor tasks assigned to me: overdue first, then due today, in progress, and the next 7 days. Each line starts with the task id in [brackets].',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'find_tasks',
    description: 'Search Task Monitor tasks by words in their title (case and accents ignored). Returns up to 15 with their ids.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to look for' } }, required: ['query'] },
  },
  {
    name: 'get_task',
    description: 'Everything about one task, as a brief to work from: status, dates, project, description, checklist, and its most recent activity log entries.',
    inputSchema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] },
  },
  {
    name: 'link_folder',
    description: 'Say which task the work in a folder belongs to. From then on every Claude Code session in that folder (or below it) is drafted against that task automatically. Defaults to the current folder.',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        folder: { type: 'string', description: 'Absolute path; omit for the current folder' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'log_work',
    description: 'Record work done as a DRAFT activity entry; the person accepts it in Task Monitor. Use this in a chat. In Claude Code it is rarely needed: every session is drafted automatically when it ends.',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        summary: { type: 'string', description: 'What was done, in plain sentences' },
        hours: { type: 'number', description: 'Time spent, in hours' },
        date: { type: 'string', description: 'YYYY-MM-DD; today if omitted' },
      },
      required: ['summary', 'hours'],
    },
  },
];

const dueOf = (t) => t.plan?.endDate || '';
const line = (t, projectName) => {
  const bits = [projectName(t.projectId), dueOf(t) && `due ${dueOf(t)}`, STATUS_WORD[t.status] || t.status].filter(Boolean);
  return `- [${t.id}] ${t.title || 'Untitled'}${bits.length ? ` — ${bits.join(' · ')}` : ''}`;
};
const isOpen = (t) => !t.deleted && !t.archived && t.status !== 'done';
/** Mine: assigned to me, or nobody's and I created it. */
export const isMine = (t, uid) => {
  const who = t.assignedTo || [];
  return who.includes(uid) || (!who.length && !(t.assignedToExternal || []).length && t.userId === uid);
};

/** my_tasks as text. Pure, for the tests. */
export function myTasksText(tasks, uid, projectName, today) {
  const mine = tasks.filter((t) => isOpen(t) && isMine(t, uid));
  const in7 = new Date(`${today}T00:00:00`); in7.setDate(in7.getDate() + 7);
  const week = in7.toLocaleDateString('en-CA');
  const used = new Set();
  const take = (pred) => mine.filter((t) => !used.has(t.id) && pred(t))
    .sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || String(a.title).localeCompare(String(b.title)))
    .map((t) => { used.add(t.id); return t; });
  const groups = [
    ['Overdue', take((t) => dueOf(t) && dueOf(t) < today)],
    ['Due today', take((t) => dueOf(t) === today)],
    ['In progress', take((t) => t.status === 'doing' || t.status === 'review')],
    ['Next 7 days', take((t) => dueOf(t) && dueOf(t) <= week)],
  ];
  const rest = mine.length - used.size;
  const out = groups.filter(([, l]) => l.length)
    .map(([h, l]) => `${h} (${l.length})\n${l.map((t) => line(t, projectName)).join('\n')}`);
  if (!out.length) return rest ? `Nothing due this week. ${rest} other open task${rest === 1 ? '' : 's'} have no date this week.` : 'No open tasks assigned to you.';
  if (rest) out.push(`…and ${rest} more open task${rest === 1 ? '' : 's'} with no date this week.`);
  return out.join('\n\n');
}

export function findText(tasks, query, projectName) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return 'Give me a word to look for.';
  const hits = tasks.filter((t) => !t.deleted && words.every((w) => fold(t.title).includes(w)))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || dueOf(a).localeCompare(dueOf(b)))
    .slice(0, 15);
  return hits.length ? hits.map((t) => line(t, projectName)).join('\n') : `No task has "${query}" in its title.`;
}

export function taskBrief(t, projectName, activities = []) {
  const parts = [
    `# ${t.title || 'Untitled'}  [${t.id}]`,
    [`Status: ${STATUS_WORD[t.status] || t.status}`, t.priority && `Priority: ${t.priority}`, projectName(t.projectId) && `Project: ${projectName(t.projectId)}`]
      .filter(Boolean).join(' · '),
    [t.plan?.startDate && `Starts ${t.plan.startDate}`, dueOf(t) && `Due ${dueOf(t)}`, t.estimateHours != null && `Estimate ${t.estimateHours}h`, `Logged ${Number(t.totalHoursLogged) || 0}h`]
      .filter(Boolean).join(' · '),
  ];
  if (t.description) parts.push(`\n## Description\n${t.description}`);
  if ((t.subtasks || []).length) parts.push(`\n## Checklist\n${t.subtasks.map((s) => `- [${s.done ? 'x' : ' '}] ${s.text}`).join('\n')}`);
  const recent = [...activities].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8);
  if (recent.length) {
    parts.push(`\n## Recent activity\n${recent.map((a) => `- ${a.date} · ${Number(a.hoursSpent) || 0}h — ${String(a.comment || '').replace(/\s+/g, ' ').slice(0, 280)}${a.bottleneckRemarks ? ` (blocked: ${a.bottleneckRemarks})` : ''}`).join('\n')}`);
  } else parts.push('\nNo activity logged on it yet.');
  return parts.join('\n');
}

/** The data the tools need, over Firestore. Replaced by a fake in the tests. */
export function firestoreApi(cfg) {
  const db = client(cfg);
  let cache = null;
  const load = async () => {
    if (cache && cache.at > Date.now() - 60000) return cache;
    const workspaces = (await db.query('workspaces', [['members', 'ARRAY_CONTAINS', cfg.userId]])).filter((w) => !w.deleted && !w.archived);
    const per = await Promise.all(workspaces.map(async (w) => ({
      tasks: await db.query('tasks', [['workspaceId', 'EQUAL', w.id]]).catch(() => []),
      projects: await db.query('projects', [['workspaceId', 'EQUAL', w.id]]).catch(() => []),
    })));
    cache = { at: Date.now(), tasks: per.flatMap((p) => p.tasks), projects: per.flatMap((p) => p.projects) };
    return cache;
  };
  return {
    uid: cfg.userId,
    allowed: () => deviceAllowed(cfg, db),
    load,
    activities: (workspaceId, taskId) => db.query('activities', [['workspaceId', 'EQUAL', workspaceId], ['taskId', 'EQUAL', taskId]]).catch(() => []),
    put: (docPath, data) => db.patch(docPath, data),
  };
}

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });

export function createHandler(api, { cwd = process.cwd(), today = () => localDay() } = {}) {
  const callTool = async (name, args = {}) => {
    if (api.allowed && !await api.allowed()) return text('This Mac was disconnected from Task Monitor. Connect it again from Settings.', true);
    const data = await api.load();
    const names = Object.fromEntries(data.projects.map((p) => [p.id, p.name]));
    const projectName = (id) => (id && names[id]) || '';
    const taskById = (id) => data.tasks.find((t) => t.id === String(id || '').replace(/^\[|\]$/g, ''));

    if (name === 'my_tasks') return text(myTasksText(data.tasks, api.uid, projectName, today()));
    if (name === 'find_tasks') return text(findText(data.tasks, args.query, projectName));
    if (name === 'get_task') {
      const t = taskById(args.task_id);
      if (!t) return text(`No task with id ${args.task_id}. Use find_tasks to look it up.`, true);
      return text(taskBrief(t, projectName, await api.activities(t.workspaceId, t.id)));
    }
    if (name === 'link_folder') {
      const t = taskById(args.task_id);
      if (!t) return text(`No task with id ${args.task_id}.`, true);
      const folder = String(args.folder || cwd).replace(/\/+$/, '');
      const id = crypto.createHash('sha1').update(`${api.uid}:${folder}`).digest('hex');
      await api.put(`claudeFolders/${id}`, {
        userId: api.uid, path: folder, taskId: t.id, taskTitle: t.title || '', projectId: t.projectId || null, updatedAt: new Date(),
      });
      return text(`Linked. Claude Code sessions in ${folder} will be drafted against "${t.title}".`);
    }
    if (name === 'log_work') {
      const hours = Math.round((Number(args.hours) || 0) * 10) / 10;
      if (!(hours > 0)) return text('Give the hours as a number above 0.', true);
      if (!String(args.summary || '').trim()) return text('Say what was done.', true);
      const t = args.task_id ? taskById(args.task_id) : null;
      if (args.task_id && !t) return text(`No task with id ${args.task_id}.`, true);
      const id = `chat-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      await api.put(`activityDrafts/${id}`, {
        userId: api.uid, source: 'claude-chat', sessionId: id, segment: 1, cwd: '', folder: '',
        title: '', taskId: t?.id || null, taskTitle: t?.title || '', projectId: t?.projectId || null,
        workspaceId: t?.workspaceId || null, date: /^\d{4}-\d{2}-\d{2}$/.test(args.date || '') ? args.date : today(),
        hours, activeMinutes: Math.round(hours * 60), startedAt: null, untilTs: new Date().toISOString(),
        prompt: '', summary: String(args.summary).trim().slice(0, 4000), files: [],
        status: 'pending', createdAt: new Date(), updatedAt: new Date(),
      });
      return text(`Draft saved${t ? ` on "${t.title}"` : ''}: ${hours}h. It is waiting on the Task Monitor Dashboard for you to accept.`);
    }
    return text(`Unknown tool ${name}.`, true);
  };

  return async function handle(msg) {
    const { id, method, params } = msg || {};
    const reply = (result) => (id === undefined ? null : { jsonrpc: '2.0', id, result });
    const fail = (code, message) => (id === undefined ? null : { jsonrpc: '2.0', id, error: { code, message } });
    if (method === 'initialize') {
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'task-monitor', version: VERSION },
      });
    }
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools: TOOLS });
    if (method === 'tools/call') {
      try { return reply(await callTool(params?.name, params?.arguments || {})); } catch (e) {
        log(`mcp ${params?.name}: ${e.message}`);
        return reply(text(`Task Monitor could not answer: ${e.message}`, true));
      }
    }
    if (typeof method === 'string' && method.startsWith('notifications/')) return null;
    return fail(-32601, `Method not found: ${method}`);
  };
}

if (isMain(import.meta.url)) {
  const cfg = readConfig();
  const handle = cfg?.userId
    ? createHandler(firestoreApi(cfg))
    : createHandler({ uid: null, load: async () => { throw new Error('this Mac is not connected; run the Connect line from Task Monitor → Settings'); } });
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (l) => {
    if (!l.trim()) return;
    let msg;
    try { msg = JSON.parse(l); } catch { return; }
    const out = await handle(msg);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  });
}

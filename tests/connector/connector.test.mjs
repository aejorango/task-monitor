// The Claude connector, end to end where it can be without a network:
// the pairing code the app makes is the one the Mac can read; the installer
// edits Claude's settings by merging, never by overwriting; Claude's Task
// Monitor tools read tasks and write only drafts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionCode, connectCommand, sealToken } from '../../src/services/claudeConnector.js';
import {
  client, decodeCode, decodeFields, decryptToken, encodeFields, setFetch,
} from '../../public/connector/tm.mjs';
import { withHook, withoutHook, withServer } from '../../public/connector/setup.mjs';
import { draftId, folderFor, readDraft } from '../../public/connector/hook.mjs';
import { TOOLS, createHandler, isMine, myTasksText } from '../../public/connector/mcp.mjs';

test('the code the app makes is the code the Mac reads, and only the code opens the token', async () => {
  const sealed = await sealToken('refresh-token-123');
  const code = connectionCode({ origin: 'https://tasks.example', projectId: 'proj', apiKey: 'key', id: 'pair1', secret: sealed.secret });
  assert.match(code, /^tmc_[A-Za-z0-9_-]+$/, 'one shell-safe word');
  const c = decodeCode(code);
  assert.deepEqual({ o: c.o, p: c.p, k: c.k, id: c.id }, { o: 'https://tasks.example', p: 'proj', k: 'key', id: 'pair1' });
  assert.equal(decryptToken(sealed, c.s), 'refresh-token-123');
  const other = await sealToken('x');
  assert.throws(() => decryptToken(sealed, other.secret), 'a different key cannot open it');
  assert.equal(decodeCode('tmc_garbage'), null);
  assert.equal(connectCommand('https://tasks.example', code), `curl -fsSL https://tasks.example/connect.sh | bash -s -- ${code}`);
});

test('the Stop hook is merged into Claude settings once, and comes out cleanly', () => {
  const theirs = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }], PreToolUse: [{ matcher: 'Bash', hooks: [] }] } };
  const once = withHook(theirs, 'node /Users/a/.task-monitor/connector/hook.mjs');
  const twice = withHook(once, 'node /Users/a/.task-monitor/connector/hook.mjs');
  assert.deepEqual(once, twice, 'running the installer again changes nothing');
  assert.equal(once.model, 'opus');
  assert.equal(once.hooks.Stop.length, 2, 'their own Stop hook is kept');
  assert.deepEqual(once.hooks.PreToolUse, theirs.hooks.PreToolUse);
  assert.deepEqual(withoutHook(once), theirs, 'uninstall leaves exactly what was there');
  assert.deepEqual(withoutHook(withHook({}, 'node ~/.task-monitor/connector/hook.mjs')), {}, 'and drops what it alone added');
});

test('the desktop app gets the tools beside its other servers', () => {
  const cfg = { mcpServers: { other: { command: 'x' } }, theme: 'dark' };
  const added = withServer(cfg, { command: '/usr/local/bin/node', args: ['/Users/a/.task-monitor/connector/mcp.mjs'] });
  assert.deepEqual(Object.keys(added.mcpServers).sort(), ['other', 'task-monitor']);
  assert.deepEqual(withServer(added, null), cfg);
});

test('a session is drafted against the most specific linked folder', () => {
  const links = [{ path: '/Users/a/dev', taskId: 'broad' }, { path: '/Users/a/dev/app/', taskId: 'narrow' }];
  assert.equal(folderFor(links, '/Users/a/dev/app/src').taskId, 'narrow');
  assert.equal(folderFor(links, '/Users/a/dev/other').taskId, 'broad');
  assert.equal(folderFor(links, '/Users/a/devx'), null, 'a prefix of a name is not a parent folder');
  assert.equal(draftId('s1', 1), 's1');
  assert.equal(draftId('s1', 3), 's1~3');
});

test('Firestore values go out and come back as they were', () => {
  const v = { s: 'x', n: 3, f: 1.5, b: true, z: null, a: ['p', 2], m: { k: 'v' } };
  assert.deepEqual(decodeFields(encodeFields(v)), v);
  const d = new Date('2026-12-16T00:00:00.000Z');
  assert.equal(decodeFields(encodeFields({ d })).d, d.toISOString());
});

test('a draft is written as a patch of its own fields, with the person’s token', async () => {
  const seen = [];
  setFetch(async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({ name: 'x/activityDrafts/s1', fields: {} }) }; });
  await client({ projectId: 'proj', apiKey: 'key', origin: 'https://tasks.example' }, { token: 'ID' }).patch('activityDrafts/s1', { hours: 1, summary: 'x' });
  assert.equal(seen[0].init.method, 'PATCH');
  assert.match(seen[0].url, /documents\/activityDrafts\/s1\?key=key&updateMask\.fieldPaths=hours&updateMask\.fieldPaths=summary$/);
  assert.equal(seen[0].init.headers.authorization, 'Bearer ID');
  assert.equal(seen[0].init.headers.referer, 'https://tasks.example/', 'a key limited to the app’s sites still answers');
  setFetch((...a) => globalThis.fetch(...a));
});

// ── Claude's tools ──────────────────────────────────────────────────────────
const ME = 'u1';
const TODAY = '2026-12-16';
const TASKS = [
  { id: 't-late', title: 'Send the SOW', status: 'todo', assignedTo: [ME], projectId: 'p1', workspaceId: 'w', plan: { endDate: '2026-12-10' } },
  { id: 't-today', title: 'KYC review', status: 'doing', assignedTo: [ME], projectId: 'p1', workspaceId: 'w', plan: { endDate: TODAY }, description: 'Check the vendor pack.' },
  { id: 't-mine-nobody', title: 'Résumé screening', status: 'todo', assignedTo: [], userId: ME, workspaceId: 'w' },
  { id: 't-theirs', title: 'Their task', status: 'todo', assignedTo: ['u2'], workspaceId: 'w', plan: { endDate: TODAY } },
  { id: 't-done', title: 'Old thing', status: 'done', assignedTo: [ME], workspaceId: 'w' },
];
function fakeApi() {
  const puts = [];
  return {
    puts,
    api: {
      uid: ME,
      load: async () => ({ tasks: TASKS, projects: [{ id: 'p1', name: 'SBLAF' }] }),
      activities: async () => [{ date: '2026-12-15', hoursSpent: 2, comment: 'Read the pack' }],
      put: async (p, d) => { puts.push([p, d]); },
    },
  };
}

test('the server speaks MCP: initialize, list, call, and silence for notifications', async () => {
  const { api } = fakeApi();
  const handle = createHandler(api, { cwd: '/Users/a/dev/app', today: () => TODAY });
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.serverInfo.name, 'task-monitor');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['my_tasks', 'find_tasks', 'get_task', 'link_folder', 'log_work']);
  assert.equal((await handle({ jsonrpc: '2.0', id: 3, method: 'nope' })).error.code, -32601);
  assert.equal(TOOLS.length, 5);
});

test('my_tasks: mine only, open only, overdue first', () => {
  assert.ok(isMine(TASKS[2], ME), 'an unassigned task belongs to whoever created it');
  assert.ok(!isMine(TASKS[3], ME));
  const out = myTasksText(TASKS, ME, (id) => (id === 'p1' ? 'SBLAF' : ''), TODAY);
  assert.ok(out.indexOf('Overdue') < out.indexOf('Due today'));
  assert.match(out, /- \[t-late\] Send the SOW — SBLAF · due 2026-12-10 · Not started/);
  assert.doesNotMatch(out, /Their task|Old thing/);
  assert.match(out, /1 more open task/, 'the undated one is counted, not dropped');
});

test('find and get: accents ignored, and the brief carries the recent log', async () => {
  const { api } = fakeApi();
  const handle = createHandler(api, { today: () => TODAY });
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.match((await call('find_tasks', { query: 'RESUME' })).content[0].text, /t-mine-nobody/);
  const brief = (await call('get_task', { task_id: '[t-today]' })).content[0].text;
  assert.match(brief, /# KYC review {2}\[t-today\]/);
  assert.match(brief, /Check the vendor pack\./);
  assert.match(brief, /2026-12-15 · 2h — Read the pack/);
  assert.equal((await call('get_task', { task_id: 'nope' })).isError, true);
});

test('link_folder and log_work write drafts and links, never a task or an activity', async () => {
  const { api, puts } = fakeApi();
  const handle = createHandler(api, { cwd: '/Users/a/dev/app/', today: () => TODAY });
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('link_folder', { task_id: 't-today' });
  await call('log_work', { task_id: 't-today', summary: 'Reviewed the vendor pack', hours: 1.25 });
  assert.equal((await call('log_work', { summary: 'x', hours: 0 })).isError, true);
  assert.deepEqual(puts.map(([p]) => p.split('/')[0]), ['claudeFolders', 'activityDrafts']);
  assert.equal(puts[0][1].path, '/Users/a/dev/app', 'trailing slash dropped, so one folder is one link');
  const draft = puts[1][1];
  assert.equal(draft.status, 'pending');
  assert.equal(draft.source, 'claude-chat');
  assert.equal(draft.hours, 1.3);
  assert.equal(draft.taskId, 't-today');
  assert.equal(draft.workspaceId, 'w');
  assert.equal(draft.date, TODAY);
});

test('a new session has no draft yet: the server’s 403 for a missing draft is "not there", not a failure', async () => {
  const refuse = (status) => ({ get: async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { status }); } });
  assert.equal(await readDraft(refuse(403), 's1'), null, 'the very first draft was lost to this');
  await assert.rejects(readDraft(refuse(500), 's1'), /insufficient/, 'anything else is still an error');
  assert.deepEqual(await readDraft({ get: async () => ({ id: 's1', status: 'pending' }) }, 's1'), { id: 's1', status: 'pending' });
});

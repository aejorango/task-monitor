// "Claude logs the work" — the app's half.
//
//   1. Given a Mac connected with the one-paste line (Settings → AI)
//   2. When a Claude session on it ends, a DRAFT appears on the Dashboard
//   3. Then Accept files it as a real activity entry (hours, summary and date
//      pre-filled and editable), Discard drops it with Undo — and nothing is
//      in the activity log until somebody presses Accept.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { setupDom, teardownDom, mount, muteConsoleError, text } from './dom.mjs';
import {
  CONNECTOR_NOT_ENABLED, connectorError, connectCommand, subscribeWithRetry, draftSource, draftToActivity, fmtMinutes, pickableTasks, seenAgo, sortDrafts, UNINSTALL_COMMAND,
} from '../../src/services/claudeConnector.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const css = read('src', 'App.css');

setupDom();
const { DraftRow } = await import('../../src/components/ClaudeDraftsPanel.jsx');
const h = React.createElement;
let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

test('a draft becomes an activity: its hours, its words, its day, and the files it touched', () => {
  const d = { hours: 1.4, summary: 'Mapped the IDs.', date: '2026-12-16', files: ['a.js', 'b.js'] };
  assert.deepEqual(draftToActivity(d), {
    date: '2026-12-16', comment: 'Mapped the IDs.\n\nFiles changed: a.js, b.js', hoursSpent: 1.4, completionStatus: 'in-progress',
  });
  const edited = draftToActivity(d, { hours: '2', summary: 'My own words', date: '2026-12-15' });
  assert.equal(edited.hoursSpent, 2);
  assert.equal(edited.comment, 'My own words', 'words the person wrote are not appended to');
  assert.equal(edited.date, '2026-12-15');
  const many = draftToActivity({ hours: 1, summary: '', files: Array.from({ length: 11 }, (_, i) => `f${i}`) });
  assert.match(many.comment, /^Files changed: f0, .*f7 and 3 more$/);
  assert.equal(draftToActivity({ hours: 1, date: 'yesterday' }).date, undefined, 'a malformed date falls back to today');
});

test('the words around a draft', () => {
  assert.equal(draftSource({ source: 'claude-code', folder: 'app' }), 'Claude Code · app');
  assert.equal(draftSource({ source: 'claude-chat' }), 'Claude chat');
  assert.equal(fmtMinutes(84), '1h 24m');
  assert.equal(fmtMinutes(60), '1h');
  assert.equal(fmtMinutes(37), '37m');
  const now = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(seenAgo('2026-12-16T09:59:30Z', now), 'just now');
  assert.equal(seenAgo('2026-12-16T09:40:00Z', now), '20 min ago');
  assert.equal(seenAgo(null, now), 'never');
  const sorted = sortDrafts([{ id: 'old', untilTs: '2026-12-15' }, { id: 'new', untilTs: '2026-12-16' }]);
  assert.deepEqual(sorted.map((d) => d.id), ['new', 'old']);
  const opts = pickableTasks([
    { id: '1', title: 'B', projectId: 'p', workspaceId: 'w1' }, { id: '2', title: 'A', projectId: 'p', workspaceId: 'w1' },
    { id: '3', title: 'Done', projectId: 'p', status: 'done', workspaceId: 'w1' }, { id: '4', title: 'Gone', deleted: true, workspaceId: 'w1' },
  ], { p: { name: 'SBLAF' } }, ['w1']);
  assert.deepEqual(opts.map((o) => o.title), ['A', 'B'], 'open tasks only, A–Z');
});

test('the task picker offers only the tasks of the workspace chosen in the sidebar', () => {
  const tasks = [{ id: '1', title: 'Work', workspaceId: 'w1' }, { id: '2', title: 'Home', workspaceId: 'w2' }];
  const ids = (shown) => pickableTasks(tasks, {}, shown).map((o) => o.id);
  assert.deepEqual(ids(['w1']), ['1']);
  assert.deepEqual(ids(['w2']), ['2']);
  assert.deepEqual(ids(['w1', 'w2']), ['2', '1'], 'All workspaces offers every one');
  assert.deepEqual(ids([]), [], 'no workspace resolved yet: nothing, not everything');
  const panel = read('src', 'components', 'ClaudeDraftsPanel.jsx');
  assert.match(panel, /const \{ ids: shownIds \} = useScopeWorkspaceIds\(\);/);
  assert.match(panel, /pickableTasks\(tasks, byId, shownIds\)/);
});

test('switching workspace drops a task picked by hand, and keeps the one the draft came with', async () => {
  const t1 = { id: 't1', title: 'Work task', workspaceId: 'w1' };
  const t2 = { id: 't2', title: 'Home task', workspaceId: 'w2' };
  const taskById = { t1, t2 };
  const work = [{ id: 't1', title: t1.title, project: 'P' }];
  const home = [{ id: 't2', title: t2.title, project: 'H' }];
  const row = (props) => h(DraftRow, { draft: { id: 'd2', prompt: 'x', hours: 1, date: '2026-12-16' }, task: null, taskById, options: work, ...props });
  const accept = (c) => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Accept');

  const a = await mount(row({}));
  const select = a.container.querySelector('select');
  await React.act(async () => {
    select.value = 't1';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  assert.equal(accept(a.container).disabled, false);
  await a.render(row({ options: home }));
  assert.equal(a.container.querySelector('select').value, '', 'the picker is back to asking');
  assert.equal(accept(a.container).disabled, true, 'nothing can be logged to a task it no longer shows');

  const b = await mount(row({ draft: { id: 'd3', prompt: 'x', hours: 1, taskId: 't1' }, task: t1, linkedFrom: 'Work', options: home }));
  assert.equal(b.container.querySelector('select').value, 't1');
  assert.match(text(b.container), /Work task \(in Work\)/, 'and it says which workspace that is');
  assert.equal(accept(b.container).disabled, false);

  const c = await mount(row({ draft: { id: 'd4', prompt: 'x', hours: 1, taskId: 't1' }, task: null, options: [], loading: true }));
  assert.match(text(c.container), /Choose a task…/, 'still loading is not "none"');
  await c.render(row({ draft: { id: 'd4', prompt: 'x', hours: 1, taskId: 't1' }, task: t1, options: work }));
  assert.equal(c.container.querySelector('select').value, 't1', 'a task that loads after its draft is still selected');
});

test('a draft with no task asks for one before it can be accepted', async () => {
  const draft = { id: 'd1', source: 'claude-code', folder: 'partner-api', cwd: '/x/partner-api', prompt: 'Write the retry policy', hours: 0.6, activeMinutes: 37, date: '2026-12-16', summary: 'Drafted it.', files: [] };
  const task = { id: 't1', title: 'Webhook retry policy doc', workspaceId: 'w' };
  const { container } = await mount(h(DraftRow, { draft, task: null, options: [{ id: 't1', title: task.title, project: 'API' }], taskById: { t1: task } }));
  const accept = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Accept');
  assert.equal(accept.disabled, true, 'no task, no Accept');
  assert.match(text(container), /Claude Code · partner-api/);
  assert.match(text(container), /37m active/);
  assert.match(text(container), /Write the retry policy/);
  assert.equal(container.querySelector('textarea').value, 'Drafted it.');
  assert.equal(container.querySelector('input[type="number"]').value, '0.6');
  assert.ok(!accept.className.includes('btn-primary'), 'a list of drafts is not a column of filled buttons');
});

test('the Dashboard shows the drafts, above My week, and only when there are some', () => {
  const dash = read('src', 'components', 'DashboardView.jsx');
  assert.ok(dash.indexOf('<ClaudeDraftsPanel />') > 0 && dash.indexOf('<ClaudeDraftsPanel />') < dash.indexOf('<WeekPanel />'));
  const panel = read('src', 'components', 'ClaudeDraftsPanel.jsx');
  assert.match(panel, /if \(!drafts\.length\) return null;/);
  assert.match(panel, /acceptActivityDraft\(userId, task, draft,/);
  assert.match(panel, /undo: \(\) => restoreActivityDraft\(draft\.id\)/);
  assert.match(panel, /linkClaudeFolder\(userId, draft\.cwd, task\)/, 'a task picked by hand can be remembered for its folder');
});

test('accepting is one commit: the entry, its counters and the draft’s status together', () => {
  const fb = read('src', 'services', 'firebase.js');
  const fn = fb.slice(fb.indexOf('export async function acceptActivityDraft'), fb.indexOf('export async function discardActivityDraft'));
  assert.match(fn, /const batch = writeBatch\(db\);/);
  assert.match(fn, /stageActivity\(batch, userId, task, draftToActivity\(draft, edits\)\)/);
  assert.match(fn, /batch\.update\(doc\(db, DRAFTS, draft\.id\), \{\s*status: 'accepted'/);
  assert.equal((fn.match(/batch\.commit\(\)/g) || []).length, 1);
  assert.match(fb, /export async function addActivity\(userId, task, activity\) \{\s*const batch = writeBatch\(db\);\s*stageActivity\(batch, userId, task, activity\);/);
});

test('Settings → AI connects a Mac with one line, for the operator only', () => {
  const settings = read('src', 'components', 'SettingsView.jsx');
  assert.match(settings, /'ai-data':\s+\['claude',/);
  assert.match(settings, /\{show\('claude'\) && isSuperadmin && <ClaudeConnectSection \/>\}/);
  const section = read('src', 'components', 'ClaudeConnectSection.jsx');
  assert.match(section, /createConnectorPairing\(userId, origin\)/);
  assert.match(section, /disconnectConnectorDevice\(d\.id\)/);
  assert.equal(connectCommand('https://x', 'tmc_a'), 'curl -fsSL https://x/connect.sh | bash -s -- tmc_a');
  assert.equal(UNINSTALL_COMMAND, 'bash ~/.task-monitor/connector/connect.sh --uninstall');
  // The connector's own folder, and only that, is what uninstall removes: the
  // AI bridge keeps its settings and token in ~/.task-monitor itself.
  const sh = read('public', 'connect.sh');
  assert.match(sh, /DIR="\$\{TM_CONNECTOR_DIR:-\$HOME\/\.task-monitor\/connector\}"/);
  assert.doesNotMatch(sh, /rm -rf "\$HOME\/\.task-monitor"|rm -rf ~\/\.task-monitor\b(?!\/)/);
  assert.match(css, /\.cc-cmd \{[^}]*border: 1px solid var\(--c-input-border\)/);
});

test('the pairing never stores the key that opens it', () => {
  const fb = read('src', 'services', 'firebase.js');
  const fn = fb.slice(fb.indexOf('export async function createConnectorPairing'), fb.indexOf('export function subscribeToConnectorDevices'));
  assert.match(fn, /setDoc\(doc\(db, 'connectorPairings', id\), \{ userId, cipher, iv, expiresAt, createdAt: serverTimestamp\(\) \}\)/);
  assert.doesNotMatch(fn, /setDoc\([^)]*secret/);
  const rules = read('firestore.rules');
  assert.match(rules, /match \/connectorPairings\/\{pairingId\} \{\s*allow get:\s+if resource\.data\.expiresAt > request\.time;\s*allow list:\s+if false;/);
  assert.match(rules, /keys\(\)\.hasOnly\(\['userId', 'cipher', 'iv', 'expiresAt', 'createdAt'\]\)/);
});

test('the installer and the connector ship with the app, and the bridge’s own CLI calls are not drafted', () => {
  for (const f of ['tm.mjs', 'transcript.mjs', 'pair.mjs', 'mcp.mjs', 'hook.mjs', 'setup.mjs']) {
    assert.ok(fs.existsSync(path.join(root, 'public', 'connector', f)), f);
    assert.match(read('public', 'connect.sh'), new RegExp(`\\b${f.replace('.', '\\.')}\\b`), `connect.sh downloads ${f}`);
  }
  assert.match(read('bridge', 'ai.mjs'), /TASK_MONITOR_NO_DRAFT: '1'/);
  assert.match(read('public', 'connector', 'hook.mjs'), /if \(process\.env\.TASK_MONITOR_NO_DRAFT\) return;/);
});

test('the shell twin draws the panel with the same classes', () => {
  const shell = read('dev', 'shell.jsx');
  assert.match(shell, /className="dcard cd-panel"/);
  assert.match(shell, /className="btn btn-sm cd-accept"/);
});

test('the harness answers the connector’s calls, so the panel can be tried', () => {
  const store = read('dev', 'mobileStore.js');
  assert.match(store, /const cb = args\.find\(\(x\) => typeof x === 'function'\);/, 'the data callback is the first function, not the onError after it');
  for (const name of ['subscribeToActivityDrafts', 'subscribeToConnectorDevices', 'acceptActivityDraft', 'discardActivityDraft', 'createConnectorPairing']) {
    assert.match(store, new RegExp(`\\b${name}\\b`), name);
  }
});

test('a refused connector write never tells the admin to ask an admin', () => {
  const denied = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  assert.equal(connectorError(denied, 'x'), CONNECTOR_NOT_ENABLED);
  assert.doesNotMatch(CONNECTOR_NOT_ENABLED, /ask (a|an|the) .*admin/i);
  assert.doesNotMatch(CONNECTOR_NOT_ENABLED, /npm|firestore\.rules|deploy/, 'the command is for the console');
  const other = Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
  assert.notEqual(connectorError(other, 'Could not log that.'), CONNECTOR_NOT_ENABLED, 'only a denial is blamed on the rules');
  for (const f of ['ClaudeConnectSection.jsx', 'ClaudeDraftsPanel.jsx']) {
    const src = read('src', 'components', f);
    assert.doesNotMatch(src, /friendlyError\(/, `${f} speaks through connectorError`);
    assert.match(src, /connectorError\(err,/);
  }
});

test('a refused connector listener asks again, so a Mac that connects later still appears', () => {
  const pending = [];
  const timers = { setTimeout: (fn, ms) => { pending.push({ fn, ms }); return pending.length; }, clearTimeout: () => {} };
  let opened = 0;
  const seen = [];
  const subscribe = (onData, onError) => {
    opened += 1;
    if (opened === 1) onError(Object.assign(new Error('denied'), { code: 'permission-denied' }));
    else onData([{ id: 'mac' }]);
    return () => {};
  };
  const stop = subscribeWithRetry(subscribe, (d) => seen.push(d), { delays: [5, 50], timers });
  assert.equal(opened, 1);
  assert.equal(pending.length, 1, 'the refusal schedules another try');
  assert.equal(pending[0].ms, 5);
  pending.shift().fn();
  assert.equal(opened, 2);
  assert.deepEqual(seen, [[{ id: 'mac' }]], 'and the Mac shows up');
  stop();

  let tries = 0;
  const alwaysRefused = (onData, onError) => { tries += 1; onError(new Error('no')); return () => {}; };
  const queue = [];
  const off = subscribeWithRetry(alwaysRefused, () => {}, { delays: [5, 50], timers: { setTimeout: (fn, ms) => queue.push(ms) && fn, clearTimeout: () => {} } });
  assert.deepEqual(queue, [5]);
  off();
  assert.equal(tries, 1);
  const hook = read('src', 'hooks', 'useClaudeConnector.js');
  assert.equal((hook.match(/subscribeWithRetry\(/g) || []).length, 2, 'both the drafts and the Macs listeners retry');
});

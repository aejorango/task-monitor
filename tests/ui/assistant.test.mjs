// The assistant: it prepares work, reminds at the time, and the person decides.
//
//   1. Given a piece of work that has reached its time
//   2. When the pop-up opens, nothing in it can be approved by accident
//   3. Then Approve, Modify, Later and Decline each hand back exactly what was
//      decided, and nothing is sent by the app itself
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { setupDom, teardownDom, mount, typeInto, muteConsoleError } from './dom.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

setupDom();
const { default: AssistantDialog, AssistantPreparing } = await import('../../src/components/AssistantDialog.jsx');
const h = React.createElement;
let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

const EMAIL = {
  id: 'a1', kind: 'email', status: 'pending', title: 'Chase the sign-off', why: 'It is late.', remindAt: 1000,
  taskId: 't1', taskTitle: 'MSA', toName: 'Mia', to: 'mia@example.test', subject: 'Sign-off', body: 'Hi Mia',
};
async function open(item = EMAIL, extra = {}) {
  const calls = [];
  const log = (name) => async (...args) => { calls.push([name, ...args]); return name === 'rewrite' ? { body: 'Shorter' } : undefined; };
  const view = await mount(h(AssistantDialog, {
    item, now: 2000, aiReady: true, onApprove: log('approve'), onSave: log('save'), onDecline: log('decline'),
    onLater: log('later'), onRewrite: log('rewrite'), onOpenTask: log('open'), onClose: (c) => calls.push(['close', c]), ...extra,
  }));
  const dialog = document.querySelector('.as-dialog');
  const press = (label) => act(async () => { [...dialog.querySelectorAll('button')].find((b) => b.textContent === label).click(); });
  return { view, dialog, calls, press };
}

test('it opens on the close button, never on Approve', async () => {
  const { view, calls } = await open();
  assert.match(document.activeElement.getAttribute('aria-label'), /Close/);
  assert.equal(calls.length, 0);
  view.unmount();
});

test('Approve hands back only what was changed', async () => {
  const { view, dialog, calls, press } = await open();
  await press('Approve');
  assert.deepEqual(calls.pop(), ['approve', {}]);
  await press('Modify');
  await typeInto(dialog.querySelector('input[id$="-subject"]'), 'New subject');
  await press('Approve');
  assert.deepEqual(calls.pop(), ['approve', { subject: 'New subject' }]);
  view.unmount();
});

test('a wrong address or an empty message stops it, in words', async () => {
  const { view, dialog, calls, press } = await open({ ...EMAIL, to: 'mia' });
  await press('Approve');
  assert.equal(calls.length, 0);
  assert.match(dialog.querySelector('[role="alert"]').textContent, /not an email address/);
  view.unmount();
  const blank = await open({ ...EMAIL, body: '' });
  assert.match(blank.dialog.textContent, /draft could not be written/);
  await blank.press('Approve');
  assert.equal(blank.calls.length, 0);
  blank.view.unmount();
});

test('the AI changes the draft in front of you; it is not saved until you say so', async () => {
  const { view, dialog, calls, press } = await open();
  await press('Modify');
  await typeInto(dialog.querySelector('.as-ask input'), 'shorter');
  await press('Change');
  assert.equal(dialog.querySelector('textarea').value, 'Shorter');
  assert.deepEqual(calls.map((c) => c[0]), ['rewrite']);
  await press('Save');
  assert.deepEqual(calls.pop(), ['save', { body: 'Shorter' }]);
  view.unmount();
});

test('closing keeps what was typed', async () => {
  const { view, dialog, calls, press } = await open();
  await press('Modify');
  await typeInto(dialog.querySelector('input[id$="-to"]'), 'raf@example.test');
  await act(async () => { dialog.querySelector('.as-close').click(); });
  assert.deepEqual(calls.pop(), ['close', { to: 'raf@example.test' }]);
  view.unmount();
});

test('the bell is on every page, for the operator only, and the phone has none yet', () => {
  assert.match(read('src', 'components', 'AppShell.jsx'), /<AssistantBell userId=\{userId\} \/>/);
  const bell = read('src', 'components', 'AssistantBell.jsx');
  assert.match(bell, /if \(!isOperator \|\| !prefs\.enabled\) return null;\s*return <Bell/, 'nobody else even opens the listener');
  assert.match(read('src', 'components', 'SettingsView.jsx'), /show\('assistant'\) && isSuperadmin/);
});

test('while a task is being read the window says so, and a failure can be tried again', async () => {
  const calls = [];
  const props = { task: { id: 't1', title: 'MSA' }, onRetry: () => calls.push('retry'), onOpenTask: () => calls.push('open'), onClose: () => calls.push('close') };
  const working = await mount(h(AssistantPreparing, props));
  assert.match(document.querySelector('.as-dialog [role="status"]').textContent, /activity log, comments/);
  working.unmount();
  const view = await mount(h(AssistantPreparing, { ...props, problem: 'The AI is away.' }));
  const buttons = [...document.querySelectorAll('.as-dialog button')];
  assert.equal(document.querySelector('.as-dialog [role="alert"]').textContent, 'The AI is away.');
  for (const label of ['Try again', 'Open task']) await act(async () => { buttons.find((b) => b.textContent === label).click(); });
  assert.deepEqual(calls, ['retry', 'open']);
  view.unmount();
});

test('the pop-up says where the task stands and what was read', async () => {
  const { view, dialog } = await open({ ...EMAIL, stands: 'The vendor has the draft.', readLogs: 3, readComments: 1 });
  assert.match(dialog.textContent, /The vendor has the draft\./);
  assert.match(dialog.textContent, /after reading 3 log entries and 1 comment/);
  view.unmount();
});

test('a click on a due task opens its work to decide on, not the editor', () => {
  const bell = read('src', 'components', 'AssistantBell.jsx');
  assert.ok(bell.indexOf('due.groups.map(') < bell.indexOf('Prepared for you</h3>'), 'tasks first, other prepared work under them');
  assert.match(bell, /displayStatus\(t, blocked,/, 'the one rule for what a status says');
  assert.match(bell, /className="as-row" onClick=\{\(\) => clickTask\(t\)\}/);
  assert.match(bell, /if \(!byTask\[t\.id\] && a\.aiReady\) prepare\(t\)/, 'none yet: it is prepared on the spot');
  assert.match(bell, /<TaskEditor task=\{editing\}/, 'the editor is still one link away');
  assert.equal(bell.match(/chosen\((?:c|changes|\{ \.\.\.c, remindAt: at \})\)/g).length, 3, 'a time the person set is marked as theirs, every way it can be set');
  const hook = read('src', 'hooks', 'useAssistant.js');
  assert.match(hook, /subscribeToDueTasks\(wsKey\.split\(','\), dueDates\(today\)/, 'every workspace, not only the active one');
  assert.match(hook, /getTaskHistory\(task,/, 'the whole history is read first');
});

test('nothing leaves by itself: the app opens Gmail and Claude, it never sends', () => {
  const all = ['components/AssistantBell.jsx', 'hooks/useAssistant.js', 'services/assistant.js', 'services/assistantAi.js']
    .map((f) => read('src', ...f.split('/'))).join('\n');
  assert.doesNotMatch(all, /\bfetch\(|gmail\.googleapis|smtp/i);
  // The question gets names; the addresses are matched here.
  assert.match(read('src', 'services', 'assistantAi.js'), /people: directory\.map\(\(p\) => p\.name\)/);
});

test('it never opens over another dialog, over somebody typing, or in quiet hours', () => {
  const bell = read('src', 'components', 'AssistantBell.jsx');
  assert.match(bell, /querySelector\('\.modal-backdrop, \.celebrate-backdrop'\)/);
  assert.match(bell, /INPUT\|TEXTAREA\|SELECT/);
  assert.match(bell, /isQuietNow\(quiet/);
  assert.match(bell, /for \(const key of \[id, \.\.\.waiting\.map\(\(i\) => i\.id\)/, '× puts off everything waiting, not just this one');
  // …and the question it asks opens above it, not behind it.
  assert.match(read('src', 'App.css'), /\.modal-backdrop:has\(> \.as-dialog\) \{ z-index: 95; \}/);
});

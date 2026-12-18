// Board → Swimlane: the + on a hovered task (on request).
//
//   1. Given a task on the Swimlane
//   2. When the user hovers it, a + appears; clicking it opens a small pop-up
//   3. Then they can search for a task and pick it — it is connected as coming
//      AFTER the hovered one — or, when the search finds nothing, add it with
//      the one blue button, already waiting on the hovered task.
//
// The pop-up is `AddMenu`; the write it hands back is the same
// `connectionUpdate` a drag makes, so the line is real on the Gantt too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { setupDom, teardownDom, mount, typeInto, muteConsoleError, text } from './dom.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

setupDom();
const { AddMenu } = await import('../../src/components/SwimlaneView.jsx');
const h = React.createElement;

let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

const FROM = { id: 'a', title: 'Kick-off deck', workspaceId: 'w', projectId: 'p', status: 'doing' };
const ALL = [
  FROM,
  { id: 'b', title: 'Borrower portal SSO', workspaceId: 'w', projectId: 'p', status: 'todo' },
  { id: 'c', title: 'Résumé screening', workspaceId: 'w', projectId: 'p', status: 'todo' },
  { id: 'd', title: 'Already next', workspaceId: 'w', projectId: 'p', status: 'todo', dependsOn: ['a'] },
  { id: 'e', title: 'Portal in another workspace', workspaceId: 'x', projectId: 'q', status: 'todo' },
];
const q = (t) => `“${t?.title}”`;

async function open(extra = {}) {
  const calls = { connect: [], add: [], compose: [] };
  const view = await mount(h(AddMenu, {
    from: FROM, all: ALL, canEdit: () => true, q,
    onConnect: (res, msg) => calls.connect.push({ res, msg }),
    onAdd: (title) => calls.add.push(title),
    onCompose: (title) => calls.compose.push(title),
    ...extra,
  }));
  const input = view.container.querySelector('input[type="search"]');
  return { view, input, calls };
}
const buttons = (c) => [...c.querySelectorAll('button')];

test('empty, it offers this project’s open tasks, and no Add', async () => {
  const { view } = await open();
  const words = text(view.container);
  assert.match(words, /What comes after “Kick-off deck”\?/);
  assert.match(words, /Borrower portal SSO/);
  assert.doesNotMatch(words, /Portal in another workspace/, 'a task in another workspace cannot be connected');
  assert.ok(!view.container.querySelector('.cmd-primary'), 'nothing typed, nothing to add');
  view.unmount();
});

test('a match is picked and connected as coming after the hovered task', async () => {
  const { view, input, calls } = await open();
  await typeInto(input, 'portal');
  assert.ok(!view.container.querySelector('.cmd-primary'), 'Add is offered only when nothing is found');
  const pick = buttons(view.container).find((b) => b.textContent.includes('Borrower portal SSO'));
  await act(async () => { pick.click(); });
  assert.equal(calls.connect.length, 1);
  const { res } = calls.connect[0];
  assert.equal(res.taskId, 'b', 'the picked task is the one that waits');
  assert.deepEqual(res.updates, { dependsOn: ['a'] });
  view.unmount();
});

test('accents and case are ignored when searching', async () => {
  const { view, input } = await open();
  await typeInto(input, 'RESUME');
  assert.match(text(view.container), /Résumé screening/);
  view.unmount();
});

test('a task already connected is shown, disabled, with the reason', async () => {
  const { view, input } = await open();
  await typeInto(input, 'already');
  const b = buttons(view.container).find((x) => x.textContent.includes('Already next'));
  assert.ok(b.disabled);
  assert.match(b.textContent, /already connected/);
  view.unmount();
});

test('nothing found: the one blue Add button creates it, and Enter does too', async () => {
  const { view, input, calls } = await open();
  await typeInto(input, '  Book the venue ');
  assert.match(text(view.container), /No task is called that yet/);
  const add = view.container.querySelector('button.cmd.cmd-primary');
  assert.ok(add, 'a primary (deep blue) button');
  assert.match(add.textContent, /Add “Book the venue”/);
  await act(async () => { add.click(); });
  assert.deepEqual(calls.add, ['Book the venue']);
  await act(async () => {
    view.container.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });
  assert.deepEqual(calls.add, ['Book the venue', 'Book the venue']);
  view.unmount();
});

test('Add task sits beside the search box and opens the editor with what was typed', async () => {
  const { view, input, calls } = await open();
  const compose = () => buttons(view.container).find((b) => b.textContent.trim() === 'Add task');
  assert.ok(compose(), 'there whether or not anything was typed');
  assert.equal(compose().parentElement, input.parentElement, 'beside the search box');
  assert.ok(!compose().classList.contains('cmd-primary'), 'the pop-up keeps one blue button');
  await act(async () => { compose().click(); });
  await typeInto(input, ' Draft the SOW ');
  await act(async () => { compose().click(); });
  assert.deepEqual(calls.compose, ['', 'Draft the SOW']);
  assert.deepEqual(calls.add, [], 'nothing is written from the pop-up — the editor saves it');
  view.unmount();
});

test('the view: the + is drawn on hover for an editable task, and Add waits on the hovered one', () => {
  const src = read('src', 'components', 'SwimlaneView.jsx');
  assert.match(src, /\{focus === n\.id && !drag && canEdit\(t\) && \(\s*<g className="nd-add"/);
  assert.match(src, /const draft = nextTaskDraft\(from, title, activeWs\)/, 'same project, phase and lane, waiting on it');
  assert.match(src, /setCreating\(\{\s*\.\.\.newTaskDraft\([\s\S]*?\.\.\.nextTaskDraft\(from, title, activeWs\)/,
    'Add task opens the editor on a draft already placed after the task');
  assert.match(src, /<TaskEditor\s+task=\{creating\}/);
  assert.match(src, /notifyAssignment\(\{[\s\S]*?after: draft\.assignedTo/, 'the owner is told, as the editor tells them');
  assert.match(src, /undo: \(\) => softDeleteTask\(ref\.id\)/, 'an Add can be taken back');
  const css = read('src', 'App.css');
  assert.match(css, /\.nd-title \{ font-size: 12px;/, 'the node title was made smaller on request');
  assert.match(css, /\.nd-find \{[\s\S]*?border: 1px solid var\(--c-input-border\)/, 'the search box has a 3:1 outline');
});

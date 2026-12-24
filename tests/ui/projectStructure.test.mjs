// The project editor's Structure panel as a work breakdown (on request):
//
//   1. Given a project open on its Overview
//   2. When the user presses + Add task, or drags a task onto a phase
//   3. Then the task is in that phase, and every task's row shows how far it
//      has got and the hours logged on it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { setupDom, teardownDom, mount, typeInto, muteConsoleError, text } from './dom.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

const window = setupDom();
const { default: ProjectStructure } = await import('../../src/components/ProjectStructure.jsx');
const { NO_PHASE, structureGroups, taskFigures, phaseMove, phasesWith } = await import('../../src/services/projectStructure.js');
const h = React.createElement;

let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

const PHASES = [{ id: 'a', name: 'Discovery' }, { id: 'b', name: 'Build' }];
const TASKS = [
  { id: 't1', title: 'Later', phaseId: 'a', status: 'todo', plan: { startDate: '2026-12-20' } },
  { id: 't2', title: 'Sooner', phaseId: 'a', status: 'done', plan: { startDate: '2026-12-01' }, totalHoursLogged: 6 },
  { id: 't3', title: 'Checklist', phaseId: 'b', status: 'doing', totalHoursLogged: 1.25,
    subtasks: [{ id: '1', done: true }, { id: '2' }, { id: '3' }] },
  { id: 't4', title: 'Loose', phaseId: null, status: 'doing', progress: 40 },
  { id: 't5', title: 'Its phase was removed', phaseId: 'gone', status: 'todo' },
];

/* ── the rules ───────────────────────────────────────────────────────────── */

test('tasks are grouped by phase and numbered like the WBS', () => {
  const g = structureGroups(PHASES, TASKS);
  assert.deepEqual(g.map((x) => [x.id, x.rows.map((r) => `${r.code} ${r.task.title}`)]), [
    ['a', ['1.1 Sooner', '1.2 Later']],
    ['b', ['2.1 Checklist']],
    [NO_PHASE, ['3.1 Its phase was removed', '3.2 Loose']],
  ], 'a removed phase never hides its tasks');
});

test('a task’s percentage is the task editor’s, and its hours are its own counter', () => {
  const pct = (id) => taskFigures(TASKS.find((t) => t.id === id), TASKS);
  assert.deepEqual(pct('t2'), { pct: 100, hours: 6 });
  assert.deepEqual(pct('t3'), { pct: 33, hours: 1.25 }, 'one tick of three');
  assert.deepEqual(pct('t4'), { pct: 40, hours: 0 });
});

test('a drop writes the phase, and nothing when nothing changes', () => {
  const t = (id) => TASKS.find((x) => x.id === id);
  assert.deepEqual(phaseMove(t('t1'), 'b', PHASES), { phaseId: 'b' });
  assert.deepEqual(phaseMove(t('t1'), NO_PHASE, PHASES), { phaseId: null }, 'the group’s own id is never stored');
  assert.equal(phaseMove(t('t1'), 'a', PHASES), null);
  assert.equal(phaseMove(t('t5'), NO_PHASE, PHASES), null, 'already shown as having no phase');
  assert.equal(phaseMove(t('t1'), 'nope', PHASES), null);
});

test('a phase that is not saved yet is saved before a task goes into it', () => {
  const edited = [{ id: 'a', name: 'Renamed but not saved' }, { id: 'n', name: 'New', order: 1 }];
  assert.equal(phasesWith('a', PHASES, edited), null, 'already on the project');
  assert.equal(phasesWith(null, PHASES, edited), null);
  assert.deepEqual(phasesWith('n', PHASES, edited), [...PHASES, { id: 'n', name: 'New', order: 2 }],
    'only that phase: the rename still waits for Save');
  const view = read('src', 'components', 'ProjectsView.jsx');
  for (const write of ['addTask(userId', 'updateTask(task.id, patch)']) {
    const at = view.indexOf(`await ${write}`);
    assert.ok(at > 0 && view.lastIndexOf('await ensurePhase(', at) > at - 120, `${write} waits for the phase`);
  }
});

/* ── the panel ───────────────────────────────────────────────────────────── */

async function open(extra = {}) {
  const calls = { add: [], open: [], busy: [] };
  const onBusyChange = (b) => calls.busy.push(b);
  const view = await mount(h(ProjectStructure, {
    isNew: false, workspaceName: 'BRIDGED', projectName: 'SBLAF', phases: PHASES,
    health: { tasks: TASKS, total: TASKS.length, completePct: 20 },
    phaseStats: () => ({ total: 1, done: 0, overdue: 0, pct: 0 }),
    onAddTask: async (title, phaseId) => { calls.add.push([title, phaseId]); return true; },
    onMoveTask() {}, onOpenTask: (t) => calls.open.push(t.id), onBusyChange, ...extra,
  }));
  return { view, calls };
}
const button = (c, re) => [...c.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') || b.textContent));
const click = (el) => act(async () => { el.click(); });
const press = (el, key) => act(async () => { el.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true })); });

test('every task shows a progress bar, its percentage and its hours, under its phase', async () => {
  const { view, calls } = await open();
  const build = view.container.querySelector('[role="group"][aria-label="Build"]');
  const row = build.querySelector('.pe-task');
  assert.equal(text(row.querySelector('.pe-task-title')), 'Checklist');
  assert.equal(row.querySelector('.pe-bar').getAttribute('aria-label'), '33% complete');
  assert.equal(row.querySelector('.pe-bar > span').style.width, '33%');
  assert.equal(text(row.querySelector('.pe-pct')), '33%');
  assert.equal(text(row.querySelector('.pe-task-hours')), '1.3h');
  await click(row.querySelector('.pe-task-open'));
  assert.deepEqual(calls.open, ['t3'], 'and a click opens the task');
  view.unmount();
});

test('+ Add task adds with no phase; a phase’s own + adds inside it', async () => {
  const { view, calls } = await open();
  await click(button(view.container, /^\+ Add task$/));
  const box = () => view.container.querySelector('input[aria-label="New task name"]');
  await typeInto(box(), 'Write the brief');
  await press(box(), 'Enter');
  assert.deepEqual(calls.add, [['Write the brief', null]]);
  assert.equal(box().value, '', 'ready for the next one');

  await click(button(view.container, /^Add a task to Build$/));
  assert.ok(view.container.querySelector('[aria-label="Build"]').contains(box()));
  await typeInto(box(), 'Set up staging');
  await press(box(), 'Enter');
  assert.deepEqual(calls.add[1], ['Set up staging', 'b']);

  // Escape belongs to the box while it is open, not to the editor around it.
  assert.equal(calls.busy.at(-1), true);
  await press(box(), 'Escape');
  assert.equal(box(), null);
  assert.equal(calls.busy.at(-1), false);
  view.unmount();
});

test('a refused add gives the words back', async () => {
  const { view } = await open({ onAddTask: async () => false });
  await click(button(view.container, /^\+ Add task$/));
  const box = view.container.querySelector('input[aria-label="New task name"]');
  await typeInto(box, 'Write the brief');
  await press(box, 'Enter');
  assert.equal(box.value, 'Write the brief');
  view.unmount();
});

test('a project that is not saved yet has nowhere to put a task, and says so', async () => {
  const { view } = await open({ isNew: true, phases: [], health: { tasks: [], total: 0, completePct: 0 } });
  assert.equal(button(view.container, /^\+ Add task$/), undefined);
  assert.match(text(view.container), /Create the project first/);
  assert.match(text(view.container), /No phases yet/);
  view.unmount();
});

test('only a task this person may change can be moved', async () => {
  const { view } = await open({ canMove: (t) => t.id !== 't3' });
  assert.equal(button(view.container, /^Move Checklist/), undefined);
  assert.ok(button(view.container, /^Move Sooner to another phase$/));
  view.unmount();
});

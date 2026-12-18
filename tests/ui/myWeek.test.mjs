// T-0131 / NEW-020 — My Week, on screen. Since its tab was removed on
// request it is the Dashboard's "My week" panel (components/WeekPanel.jsx):
// the seven day columns moved onto the Overview, the rails did not.
//
//   1. Given tasks assigned to the user in two different workspaces
//   2. When they open My Week
//   3. Then both appear on their due days with their workspace named, and
//      dragging one to another day writes plan.endDate while preserving its
//      duration
//
// The bucketing and the drop arithmetic are covered in
// src/services/myWeek.test.mjs. This is the page: the registry entry, the
// routing, and the markup the week is actually drawn with.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { setupDom, teardownDom, mount, muteConsoleError, text } from './dom.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const view = () => read('src', 'components', 'WeekPanel.jsx');

setupDom();

const { buildMyWeek } = await import('../../src/services/myWeek.js');
const { VIEW_REGISTRY, NAV_TARGETS, isKnownView } = await import('../../src/services/views.js');

const h = React.createElement;

let quiet;
before(() => { quiet = muteConsoleError(); });
after(() => { quiet?.restore(); teardownDom(); });

const ACE = 'u-ace';
const TODAY = '2026-09-23';
const WORKSPACES = [
  { id: 'ws-1', name: 'BRIDGED', color: '#0051BA' },
  { id: 'ws-2', name: 'AIM', color: '#7B2D8F' },
];

/* ── the page exists, and can be found ─────────────────────────────────── */

test('the week is a panel on the Overview, and its old address forwards there', () => {
  assert.ok(!VIEW_REGISTRY.some((v) => v.id === 'my-week'), 'the tab and its page are gone');
  assert.ok(!fs.existsSync(path.join(root, 'src', 'components', 'MyWeekView.jsx')));
  assert.ok(isKnownView('my-week'), 'a bookmark is a redirect, not a not-found');
  assert.match(read('src', 'services', 'views.js'), /'my-week': 'dashboard'/);
  assert.match(read('src', 'components', 'DashboardView.jsx'), /<WeekPanel \/>/);

  // ⌘K still finds it, on the page that now holds it.
  const target = NAV_TARGETS.find((t) => t.view === 'dashboard');
  for (const phrase of ['my week', 'my tasks', 'mine']) {
    assert.ok(target.words.includes(phrase), `⌘K should find it by "${phrase}"`);
  }
});

test('it is deliberately not given a project filter', () => {
  // The whole point is that it spans workspaces; a one-project filter would be
  // the opposite of what the panel is for.
  assert.doesNotMatch(view(), /projectFilter/);
});

/* ── what it reads ─────────────────────────────────────────────────────── */

test('it reads the bounded, per-person subscription', () => {
  assert.match(view(), /useMyTasksAcrossWorkspaces/);
  assert.doesNotMatch(view(), /useAllWorkspaceTasks/,
    'that one downloads every task in every workspace, and this screen stays open all day');
});

test('the drop goes through the one module that decides what a drop means', () => {
  // The sequencing moved to hooks/useMyWeek.js for T-0132, so a test could
  // actually perform a drop. The rule is unchanged: one module works out the
  // patch, and nothing else writes plan dates by hand.
  const hook = read('src', 'hooks', 'useMyWeek.js');
  assert.match(hook, /moveTaskToDay\(task, over\.id\)/);
  assert.doesNotMatch(hook, /'plan\.endDate'/,
    'a second place computing the patch is how a drop comes to mean two things');
  assert.doesNotMatch(view(), /'plan\.endDate'/);
});

test('the Calendar was moved onto the same helper rather than left as a copy', () => {
  const cal = read('src', 'components', 'CalendarView.jsx');
  assert.match(cal, /moveTaskToDay\(task, newDate\)/);
  assert.doesNotMatch(cal, /if \(!oldEnd \|\| oldEnd === newDate\) return;/,
    'that early return is why an undated task could not be dropped onto a day');
  assert.doesNotMatch(cal, /const DAY = 24 \* 60 \* 60 \* 1000/, 'the arithmetic went with it');
});

/* ── the week it draws ─────────────────────────────────────────────────── */
//
// The panel itself needs a live workspace to render, so what is checked here
// is the shape it is handed and the markup contract it renders against — the
// same split the task table uses.

const week = buildMyWeek({
  tasks: [
    { id: 'a', title: 'Ledger', status: 'todo', priority: 'high', workspaceId: 'ws-1', assignedTo: [ACE], plan: { endDate: '2026-09-22' } },
    { id: 'b', title: 'Board pack', status: 'todo', priority: 'low', workspaceId: 'ws-2', assignedTo: [ACE], plan: { endDate: '2026-09-24' } },
    { id: 'c', title: 'Someday', status: 'todo', workspaceId: 'ws-1', assignedTo: [ACE], plan: {} },
    { id: 'd', title: 'Late thing', status: 'todo', workspaceId: 'ws-2', assignedTo: [ACE], plan: { endDate: '2026-09-01' } },
  ],
  userId: ACE, workspaces: WORKSPACES, today: TODAY, weekStart: 1,
});

// The acceptance case.
test('two workspaces, two days, each card naming where it came from', () => {
  const tue = week.days.find((d) => d.date === '2026-09-22');
  const thu = week.days.find((d) => d.date === '2026-09-24');
  assert.deepEqual(tue.tasks.map((t) => t.title), ['Ledger']);
  assert.deepEqual(thu.tasks.map((t) => t.title), ['Board pack']);
  assert.equal(tue.tasks[0].workspaceName, 'BRIDGED');
  assert.equal(thu.tasks[0].workspaceName, 'AIM');
});

test('the card renders the workspace name it was given', () => {
  // The card is what makes the mixing legible; a card that drops the workspace
  // makes the whole screen ambiguous.
  assert.match(view(), /\{task\.workspaceName\}/);
});

test('the rails stayed behind: the panel is the seven days', () => {
  const code = view().replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /No date yet|Still open from before|DAY_UNSCHEDULED/);
  assert.match(view(), /week\.days\.map/);
});

test('today is marked and the weekend is drawn, not dropped', () => {
  assert.match(view(), /day\.isToday \? 'is-today' : ''/);
  assert.match(view(), /day\.isWeekend \? 'is-weekend' : ''/);
  assert.equal(week.days.length, 7);
});

test('a day column announces itself to a screen reader', () => {
  assert.match(view(), /aria-label=\{`\$\{weekday\} \$\{date\}\$\{day\.isToday \? ', today' : ''\}/,
    'a column of cards with no name is a column a screen reader cannot use');
});

test('the week arrows say which way they go', () => {
  assert.match(view(), /aria-label="The week before this one"/);
  assert.match(view(), /aria-label="The week after this one"/);
  // T-0121's rule: the glyph and the name must agree.
  assert.match(view(), /aria-label="The week before this one"\s*\n\s*>←</);
  assert.match(view(), /aria-label="The week after this one"\s*\n\s*>→</);
});

test('a failed move is reported in a plain sentence, not an SDK one', () => {
  const hook = read('src', 'hooks', 'useMyWeek.js');
  assert.match(hook, /friendlyError\(err, 'Could not move that task\. Please try again\.'\)/);
  assert.match(hook, /console\.error\('\[my-week\] reschedule failed:', err\)/,
    "the operator's version goes to the console, not to the screen");
});

/* ── the card is the handle ────────────────────────────────────────────── */

test('the card has no inner button to swallow the drag', () => {
  // The workload chip learned this the hard way: a control small enough to sit
  // on a card this size makes the card undraggable.
  const card = view().slice(view().indexOf('function TaskCard('));
  assert.doesNotMatch(card, /<button/, 'the card IS the drag handle and the button');
  assert.match(card, /activationConstraint: \{ distance: 5 \}|onClick=\{\(\) => \{ if \(!overlay && !isDragging\)/,
    'and a click at the end of a drag must not also open the task');
});

test('a drag in progress is visible, and the overlay is not itself draggable', () => {
  const src = view();
  assert.match(src, /useDraggable\(\{\s*id: task\.id, disabled: overlay,\s*\}\)/);
  assert.match(src, /is-dragging/);
});

/* ── it renders ────────────────────────────────────────────────────────── */

test('the panel mounts without a workspace and says it is loading', async () => {
  const { default: WeekPanel } = await import('../../src/components/WeekPanel.jsx');
  const { ToastProvider } = await import('../../src/components/Toast.jsx');
  const ui = await mount(h(ToastProvider, null, h(WeekPanel)));
  assert.match(text(ui.container), /Loading your week…|My week/,
    'it must not throw before the data arrives');
  ui.unmount();
});

test('the Overview opens on My week: no counter tiles and no brief line above it', () => {
  // Removed on request (minimalism). The brief sentence moved behind the
  // title's ⓘ; the Tile component itself stays, other pages use it.
  const dash = read('src', 'components', 'DashboardView.jsx');
  assert.doesNotMatch(dash, /<div className="tiles">/);
  assert.doesNotMatch(dash, /db-brief-line/);
  assert.match(dash, /<PageSubtitle>[\s\S]*?\{brief\}[\s\S]*?<\/PageSubtitle>/);
  assert.match(dash, /export function Tile\(/);
});

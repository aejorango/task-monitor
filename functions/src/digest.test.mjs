// The daily reminder email: which tasks go in it, and what it says.
//
// Every rule here is one somebody would otherwise have to take on trust from
// an inbox — "top 5" quietly meaning "the 5 we happened to read first", a
// Manila morning filed under yesterday, a blank email arriving every day
// until it is filtered away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIGEST_SIZE, addDays, buildDigest, daysBetween, digestIsEmpty, digestWindow,
  isMine, isOpen, isoInZone, lateness, renderDigest, statusLabel, subjectFor,
} from './digest.js';

const TODAY = '2026-12-07';

const task = (over = {}) => ({
  id: over.id || Math.random().toString(36).slice(2),
  title: 'A task',
  status: 'todo',
  priority: 'medium',
  plan: { startDate: null, endDate: TODAY },
  ...over,
});
const due = (endDate, over = {}) => task({ ...over, plan: { endDate } });

/* ── dates ─────────────────────────────────────────────────────────────── */

test('a Manila morning is filed as today, not yesterday', () => {
  // 00:30 on the 8th in Manila is 16:30 on the 7th UTC. `toISOString()` would
  // say the 7th and the whole digest would be a day out.
  const atHalfPastMidnightManila = new Date('2026-12-07T16:30:00Z');
  assert.equal(isoInZone(atHalfPastMidnightManila, 'Asia/Manila'), '2026-12-08');
  assert.equal(isoInZone(atHalfPastMidnightManila, 'UTC'), '2026-12-07');
});

test('the window is today, tomorrow and the seven days before', () => {
  const w = digestWindow(TODAY);
  assert.equal(w.tomorrow, '2026-12-08');
  assert.equal(w.weekStart, '2026-11-30');
  assert.equal(w.weekEnd, '2026-12-06', 'last week ends yesterday, not today');
});

test('day arithmetic crosses a month boundary', () => {
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(daysBetween('2026-12-01', '2026-12-07'), 6);
});

/* ── which tasks ───────────────────────────────────────────────────────── */

test('finished, binned and filed-away work is not reminded about', () => {
  assert.equal(isOpen(task({ status: 'done' })), false);
  assert.equal(isOpen(task({ deleted: true })), false);
  assert.equal(isOpen(task({ archived: true })), false);
  assert.equal(isOpen(task({ status: 'review' })), true, 'in review is still open work');
});

test('the three buckets are cut on the dates they name', () => {
  const d = buildDigest([
    due(TODAY, { title: 'Today A' }),
    due(TODAY, { title: 'Today B' }),
    due('2026-12-08', { title: 'Tomorrow' }),
    due('2026-12-03', { title: 'Last week' }),
    due('2026-11-20', { title: 'Older than last week' }),
    due('2026-12-20', { title: 'Next fortnight' }),
  ], { today: TODAY });

  assert.deepEqual(d.dueToday.map((t) => t.title), ['Today A', 'Today B']);
  assert.deepEqual(d.dueTomorrow.map((t) => t.title), ['Tomorrow']);
  assert.deepEqual(d.pendingLastWeek.map((t) => t.title), ['Last week']);
});

test('a task with no due date is in no bucket', () => {
  // It cannot be late, and a reminder about something with no date is noise.
  const d = buildDigest([task({ plan: {} }), task({ plan: null })], { today: TODAY });
  assert.ok(digestIsEmpty(d));
});

test('“top 5” is the five most overdue, and says what it cut from', () => {
  const many = ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03',
    '2026-12-02', '2026-12-01', '2026-11-30']
    .map((date, i) => due(date, { title: `T${i}` }));

  const d = buildDigest(many, { today: TODAY });
  assert.equal(d.pendingLastWeek.length, DIGEST_SIZE);
  assert.equal(d.pendingLastWeekTotal, 7, 'the email prints 5 of 7, never a bare 5');
  // Most overdue first: the 30 Nov one is the latest, so it leads.
  assert.deepEqual(d.pendingLastWeek.map((t) => t.title), ['T6', 'T5', 'T4', 'T3', 'T2']);
});

test('equally late work is ordered by priority, then title', () => {
  const d = buildDigest([
    due('2026-12-03', { title: 'B low', priority: 'low' }),
    due('2026-12-03', { title: 'A high', priority: 'high' }),
    due('2026-12-03', { title: 'C high', priority: 'high' }),
  ], { today: TODAY });
  assert.deepEqual(d.pendingLastWeek.map((t) => t.title), ['A high', 'C high', 'B low']);
});

/* ── what it says ──────────────────────────────────────────────────────── */

test('nothing in any bucket is not an email', () => {
  assert.equal(digestIsEmpty(buildDigest([], { today: TODAY })), true);
  assert.equal(digestIsEmpty(buildDigest([due(TODAY)], { today: TODAY })), false);
});

test('lateness is said in words, and today is not called late', () => {
  assert.equal(lateness(due(TODAY), TODAY), 'due today');
  assert.equal(lateness(due('2026-12-06'), TODAY), '1 day late');
  assert.equal(lateness(due('2026-12-04'), TODAY), '3 days late');
  assert.match(lateness(due('2026-12-08'), TODAY), /^due /);
});

test('the status word is the board’s own', () => {
  assert.equal(statusLabel(task({ status: 'doing' })), 'Working on it');
  assert.equal(statusLabel(task({ status: 'review' })), 'In review');
  assert.equal(statusLabel(task({ status: 'todo' })), 'Not started');
});

test('the subject line leads with what is due today', () => {
  const withToday = buildDigest([due(TODAY), due(TODAY)], { today: TODAY });
  assert.match(subjectFor(withToday), /^2 tasks due today/);

  const onlyOld = buildDigest([due('2026-12-02')], { today: TODAY });
  assert.match(subjectFor(onlyOld), /Nothing due today/);
});

test('both bodies carry every task, and the cut is visible in each', () => {
  const rows = ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03',
    '2026-12-02', '2026-12-01']
    .map((date, i) => due(date, { title: `Leftover ${i}` }));
  const d = buildDigest([due(TODAY, { title: 'Today thing' }), ...rows], { today: TODAY });

  const { subject, text, html } = renderDigest(d, {
    name: 'Ace', appUrl: 'https://tasks.blueinnovation.ph',
    projectName: () => 'BSP 2026',
  });

  assert.match(subject, /1 task due today/);
  for (const body of [text, html]) {
    assert.ok(body.includes('Today thing'), 'the task due today is in both bodies');
    assert.ok(body.includes('Ace'), 'and the greeting');
    assert.ok(body.includes('BSP 2026'), 'and the project it belongs to');
    assert.match(body, /top 5 of 6/i, 'the cut is stated, not implied');
    assert.ok(body.includes('tasks.blueinnovation.ph'), 'and a way back into the app');
  }
});

test('every email says how to stop getting it', () => {
  const d = buildDigest([due(TODAY)], { today: TODAY });
  const { text, html } = renderDigest(d, {});
  for (const body of [text, html]) {
    assert.match(body, /Settings/);
    assert.match(body, /Notifications/);
  }
});

test('a title with HTML in it cannot break out of the markup', () => {
  const d = buildDigest([due(TODAY, { title: '<script>alert(1)</script> & "quotes"' })], { today: TODAY });
  const { html } = renderDigest(d, {});
  assert.ok(!html.includes('<script>'), 'a task title is content, never markup');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&amp;'));
});

test('an empty digest still renders rather than throwing', () => {
  // The sender skips these, but a caller that renders one anyway (a preview,
  // a test harness) must not get an exception.
  const { text } = renderDigest(buildDigest([], { today: TODAY }), {});
  assert.match(text, /Nothing is due today/);
  assert.match(text, /Nothing is due tomorrow/);
  assert.match(text, /Nothing left over from last week/);
});

/* ── whose task is it ──────────────────────────────────────────────────── */

const ME = 'me-uid';
const THEM = 'them-uid';

test('an UNASSIGNED task belongs to whoever created it', () => {
  // The bug this was written for. Nobody assigns a task to themselves in a
  // tool they mostly use alone, so most tasks here carry `assignedTo: []`.
  // Requiring an assignee meant the commonest kind of task reached nobody —
  // five of the eight open tasks in the window on the day it was found,
  // including one due the next morning.
  assert.equal(isMine(task({ assignedTo: [], userId: ME }), ME), true);
  assert.equal(isMine(task({ userId: ME }), ME), true, 'the field may be absent entirely');
  assert.equal(isMine(task({ assignedTo: [], userId: THEM }), ME), false,
    "somebody else's note to self is not everyone's");
});

test('an assigned task belongs to the people it was given to', () => {
  assert.equal(isMine(task({ assignedTo: [ME], userId: THEM }), ME), true);
  assert.equal(isMine(task({ assignedTo: [THEM, ME] }), ME), true);
  // Handing work over is what assigning MEANS — so it stops being the
  // creator's the moment it is given to somebody else.
  assert.equal(isMine(task({ assignedTo: [THEM], userId: ME }), ME), false);
});

test('a task given to a name that is not an account yet is not the creator’s', () => {
  assert.equal(isMine(task({ assignedTo: [], assignedToExternal: ['Diana'], userId: ME }), ME), false);
});

test('the digest is built from the tasks that are mine', () => {
  const mine = [
    due(TODAY, { title: 'Set up FB ads', assignedTo: [], userId: ME }),
    due('2026-12-08', { title: 'Given to me', assignedTo: [ME] }),
  ];
  const theirs = [
    due(TODAY, { title: 'Their note to self', assignedTo: [], userId: THEM }),
    due(TODAY, { title: 'Given to them', assignedTo: [THEM], userId: ME }),
  ];
  const d = buildDigest([...mine, ...theirs].filter((t) => isMine(t, ME)), { today: TODAY });
  assert.deepEqual(d.dueToday.map((t) => t.title), ['Set up FB ads']);
  assert.deepEqual(d.dueTomorrow.map((t) => t.title), ['Given to me']);
});

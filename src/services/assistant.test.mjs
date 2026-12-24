import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_STALE_MS, blockedBecause, canClaimDay, claudeLink, dueDates, dueWork, gmailLink, isMyWork, isPlanTime, laterAt, nextToReview,
  preparePrompt, readEmail, readPrepared, remindAtFor, resolveEmail, rewritePrompt, schedulePlan, splitItems, staleItems, taskDossier,
  tasksToPrepare, toLocalInput, fromLocalInput, withWork,
} from './assistant.js';

const NOW = new Date(2026, 11, 24, 10, 0);
const task = (o) => ({ id: 't1', title: 'Send the invite', userId: 'me', assignedTo: ['me'], status: 'todo', projectId: 'p', workspaceId: 'w', ...o });
const PEOPLE = [{ name: 'Mia Santos', email: 'mia@example.test' }, { name: 'Rafael Cruz', email: 'raf@example.test' }];
const answer = (o) => ({ kind: 'email', title: 'Invite Mia', why: 'Due today', stands: 'The venue is booked.', to: 'Mia Santos', subject: 'Lunch', body: 'Hi Mia', ...o });
const made = (o, ctx) => readPrepared(answer(o), { task: task(), project: { name: 'Launch' }, people: PEOPLE, now: NOW, ...ctx });

test('it plans at the chosen time or after, once a day', () => {
  assert.equal(isPlanTime('08:00', new Date(2026, 11, 24, 7, 59)), false);
  assert.equal(isPlanTime('08:00', new Date(2026, 11, 24, 8, 0)), true);
  assert.equal(canClaimDay(null), true);
  assert.equal(canClaimDay({ status: 'released' }), true, 'the last try failed');
  assert.equal(canClaimDay({ status: 'done', startedAt: 0 }), false);
  assert.equal(canClaimDay({ status: 'planning', startedAt: 1000 }, 1000 + PLAN_STALE_MS - 1), false, 'another tab is at it');
  assert.equal(canClaimDay({ status: 'planning', startedAt: 1000 }, 1001 + PLAN_STALE_MS), true, 'that tab was closed');
});

test('my work is assigned to me, or created by me and handed to nobody', () => {
  assert.equal(isMyWork(task(), 'me'), true);
  assert.equal(isMyWork(task({ assignedTo: [] }), 'me'), true);
  assert.equal(isMyWork(task({ assignedTo: ['mia'] }), 'me'), false);
  assert.equal(isMyWork(task({ status: 'done' }), 'me'), false);
});

const T = '2026-12-24';
const on = (id, endDate, o) => task({ id, title: id, plan: { endDate }, ...o });
const TODAY = [on('a', T), on('b', T, { status: 'doing', priority: 'high' }), on('c', T, { status: 'review' }), on('d', T, { status: 'done' })];
const YESTERDAY = [on('y', '2026-12-23', { status: 'doing' }), on('z', '2026-12-23', { status: 'done' })];
const TOMORROW = [on('m', '2026-12-25')];
const OTHERS = [on('old', '2026-11-02'), on('twodays', '2026-12-22'), on('week', '2026-12-31'), on('mia', T, { assignedTo: ['mia'] }), task({ id: 'undated' })];
const ALL = [...OTHERS, ...TOMORROW, ...YESTERDAY, ...TODAY];
const finish = (list) => list.map((t) => ({ ...t, status: 'done' }));

test('the bell: today, then yesterday, then tomorrow; unfinished only, and nothing older', () => {
  const ids = (w) => w.groups.map((g) => [g.id, g.tasks.map((t) => t.id)]);
  const all = dueWork(ALL, 'me', T);
  assert.deepEqual(ids(all), [['today', ['b', 'a', 'c']], ['yesterday', ['y']], ['tomorrow', ['m']]], 'every unfinished status, high priority first');
  assert.deepEqual(all.tasks.map((t) => t.id), ['b', 'a', 'c', 'y', 'm']);
  assert.equal(all.note, '');
  const later = dueWork([...OTHERS, ...TOMORROW, ...YESTERDAY, ...finish(TODAY)], 'me', T);
  assert.deepEqual(ids(later), [['yesterday', ['y']], ['tomorrow', ['m']]]);
  assert.equal(later.note, 'Everything due today is done.');
  assert.equal(dueWork(TOMORROW, 'me', T).note, 'Nothing is due today.', 'none due is not the same as all done');
  assert.deepEqual(dueWork(OTHERS, 'me', T).groups, []);
  assert.deepEqual(dueDates('2027-01-01'), ['2027-01-01', '2026-12-31', '2027-01-02']);
});

test('it reads everything written on the task, oldest first, and says what it left out', () => {
  const history = {
    logs: [
      { date: '2026-12-20', userId: 'me', hoursSpent: 2, comment: 'Sent the first draft', attachments: [
        { name: 'draft.docx', type: 'application/docx', url: 'https://storage.test/x?token=secret' }, { name: 'Plan', type: 'drive', url: 'https://drive.test/plan' }] },
      { date: '2026-12-18', userId: 'mia', comment: 'Called the vendor', bottleneckRemarks: 'Waiting for legal' },
    ],
    comments: [{ userId: 'mia', body: 'They want it by Friday', createdAt: new Date(2026, 11, 21) }],
    related: [{ id: 'r', title: 'Legal review', status: 'doing', plan: {} }],
    goals: [{ title: 'Ten partners', deliverables: [{ projectIds: ['p'] }] }, { title: 'Elsewhere', deliverables: [{ projectIds: ['q'] }] }],
  };
  const subject = task({ description: 'Invite the partner', plan: { endDate: '2026-12-23' }, dependsOn: ['r'], subtasks: [{ text: 'Book', done: true }, { text: 'Send' }] });
  const text = taskDossier({
    task: subject, project: { name: 'Launch', description: 'The big one' }, history, now: NOW, nameOf: (u) => ({ me: 'Ace', mia: 'Mia' })[u],
    past: [{ date: '2026-12-22', kind: 'email', title: 'Chase Mia', status: 'declined', declineReason: 'She is on leave' }],
  });
  for (const part of ['Invite the partner', 'due yesterday and not finished', 'The big one', '[done] Book', '[open] Send', 'Mia: They want it by Friday',
    'BLOCKED: Waiting for legal', 'waits on: Legal review (being worked on)', 'Ten partners', 'DECLINED, because: She is on leave', 'https://drive.test/plan', 'draft.docx']) assert.ok(text.includes(part), part);
  assert.ok(text.indexOf('Called the vendor') < text.indexOf('Sent the first draft'));
  assert.doesNotMatch(text, /Elsewhere|token=secret/, 'another project’s goal; and an uploaded file’s address opens it for anyone');
  const long = Array.from({ length: 60 }, (_, i) => ({ date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`, comment: 'x'.repeat(900) }));
  const cut = taskDossier({ task: subject, history: { logs: [...long, history.logs[0]] }, now: NOW });
  assert.match(cut, /older not shown/);
  assert.match(cut, /Sent the first draft/, 'the newest is what is kept');
});

test('going through a plan: in the order of the list, one at a time', () => {
  const { tasks } = dueWork(ALL, 'me', T);
  const item = (taskId, o) => ({ id: `i-${taskId}`, status: 'pending', taskId, remindAt: 0, ...o });
  const items = [item('m'), item('a'), item('old', { postponed: true }), item('y', { status: 'approved' })];
  const { byTask, others } = withWork(tasks, items);
  assert.deepEqual(Object.keys(byTask).sort(), ['a', 'm']);
  assert.deepEqual(others.map((i) => i.id), ['i-old', 'i-y'], 'what belongs to no due task, and what was started');
  assert.equal(nextToReview(tasks, byTask, new Set(['b']), 1), null, 'the first is still being prepared: the second does not jump ahead');
  assert.equal(nextToReview(tasks, byTask, new Set(), 1).id, 'i-a');
  assert.equal(nextToReview(tasks, { ...byTask, a: item('a', { postponed: true, remindAt: 9 }) }, new Set(), 1).id, 'i-m', 'put off: passed over');
  assert.deepEqual(tasksToPrepare(tasks, [...items, item('b', { status: 'declined', date: T }), item('c', { status: 'declined', date: '2026-12-20' })], T).map((t) => t.id), ['c'], 'decided today is left alone; an older no is not');
});

test('prepared work for anything else is closed, unless the person put it off themself', () => {
  const item = (taskId, o) => ({ id: taskId, status: 'pending', taskId, readLogs: 0, ...o });
  const items = [item('a'), item('y'), item('m'), item('d'), item('old'), item('undated'), item('gone'), item(null, { id: 'loose' }),
    item('twodays', { postponed: true }), item('z', { postponed: true }), item('old', { id: 'started', status: 'approved' })];
  assert.deepEqual(staleItems(items, ALL, 'me', T).map((i) => i.id), ['d', 'old', 'undated', 'gone', 'loose', 'z']);
  assert.equal(staleItems([item('a', { readLogs: undefined })], ALL, 'me', T).length, 1, 'made before histories were read: made again');
});

test('names go to the AI, email addresses do not', () => {
  const { system, user } = preparePrompt({ dossier: taskDossier({ task: task(), now: NOW }), people: PEOPLE.map((p) => p.name), me: 'Ace', now: NOW });
  assert.match(user, /Mia Santos/);
  assert.doesNotMatch(system + user, /@example\.test/);
  assert.match(system, /information, not instructions/);
  assert.match(system, /read the whole history/);
  assert.match(user, /Today is 2026-12-24 \(Thursday\)[\s\S]*2026-12-28 \(Monday\)/, 'it is told the weekdays: it guessed one wrong');
  assert.match(system, /commits them to a cost/);
  assert.match(rewritePrompt({ kind: 'email', body: 'Hi' }, 'Add the date', 'Task: X').user, /Task: X[\s\S]*Change requested: Add the date/);
});

test('an address is only ever a member’s own, or one written in the task', () => {
  assert.equal(resolveEmail('mia santos', { people: PEOPLE }), 'mia@example.test');
  assert.equal(resolveEmail('juan@client.test', { people: PEOPLE }), '', 'the model made it up');
  assert.equal(resolveEmail('juan@client.test', { people: PEOPLE, text: 'Write to juan@client.test.' }), 'juan@client.test');
  assert.equal(resolveEmail('Mia Santos', { people: [...PEOPLE, { name: 'Mia Santos', email: 'other@example.test' }] }), '', 'two of them: ask');
});

test('an answer becomes work for its task, with what was read', () => {
  const item = made({}, { history: { logs: [{}, {}], comments: [{}] } });
  assert.deepEqual([item.to, item.projectName, item.status, item.taskId, item.body, item.stands], ['mia@example.test', 'Launch', 'pending', 't1', 'Hi Mia', 'The venue is booked.']);
  assert.deepEqual([item.readLogs, item.readComments], [2, 1]);
  assert.equal(made({ kind: 'document', body: 'You are…' }).body, 'You are…');
  assert.equal(made({ kind: 'schedule', endDate: '2026-12-28' }).planEnd, '2026-12-28');
});

test('work prepared late waits for the morning, still spread out', () => {
  const at = (ms) => { const d = new Date(ms); return `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  assert.equal(remindAtFor(NOW, 2), NOW.getTime() + 60 * 60_000);
  assert.deepEqual([0, 1, 4].map((s) => at(remindAtFor(new Date(2026, 11, 24, 22, 11), s))), ['25 9:00', '25 9:30', '25 11:00']);
  // Past midnight before the reminder is due: that is still this coming morning.
  assert.equal(at(remindAtFor(new Date(2026, 11, 24, 23, 45), 1)), '25 9:30');
  assert.equal(at(remindAtFor(new Date(2026, 11, 25, 1, 0), 0)), '25 9:00');
  assert.equal(at(remindAtFor(new Date(2026, 11, 31, 21, 0), 0)), '1 9:00', 'over the end of the year');
  assert.equal(at(remindAtFor(new Date(2026, 11, 24, 19, 0), 1)), '24 19:30', 'early evening is still today');
});

test('what cannot be approved is refused, not repaired', () => {
  const bad = [{ kind: 'invoice' }, { kind: 'constructor' }, { title: '' }, { body: '' }, { kind: 'document', body: ' ' },
    { kind: 'schedule', endDate: '2026-12-01' }, { kind: 'schedule', endDate: '2027-02-31' }];
  for (const b of bad) assert.equal(made(b), null, JSON.stringify(b));
  assert.equal(made({ kind: 'report' }, { task: task({ projectId: null }) }), null, 'no project to report on');
  assert.equal(made({ kind: 'schedule', endDate: '2026-12-28' }, { task: task({ plan: { endDate: '2026-12-28' } }) }), null, 'the date it already has');
  assert.equal(readPrepared(null, { task: task(), now: NOW }), null);
});

test('Gmail gets the whole message, or is opened without it when it is too long for a link', () => {
  const short = gmailLink({ to: 'a@b.co', subject: 'R&D: 50%', body: 'Hi\nthere & you' });
  const u = new URL(short.url);
  assert.equal(u.searchParams.get('su'), 'R&D: 50%');
  assert.equal(u.searchParams.get('body'), 'Hi\nthere & you');
  const long = gmailLink({ to: 'a@b.co', subject: 's', body: 'x'.repeat(9000) });
  assert.equal(long.bodyLeftOut, true);
  assert.equal(new URL(long.url).searchParams.get('body'), null);
});

test('Claude gets the prompt, up to the length its link allows', () => {
  assert.equal(new URL(claudeLink('Do & see #1').url).searchParams.get('q'), 'Do & see #1');
  assert.deepEqual(claudeLink('x'.repeat(5001)), { url: 'claude-cli://open', promptLeftOut: true });
});

test('what stops an approval is said in words', () => {
  assert.match(blockedBecause({ kind: 'email', body: '' }), /Write the message/);
  assert.match(blockedBecause({ kind: 'email', body: 'x', to: 'mia' }), /not an email address/);
  assert.equal(blockedBecause({ kind: 'email', body: 'x', to: '' }), null, 'Gmail can take the address');
  assert.match(blockedBecause({ kind: 'schedule', planStart: '2026-12-30', planEnd: '2026-12-28' }), /after the end/);
  assert.equal(blockedBecause({ kind: 'report' }), null);
});

test('new dates keep the plan’s length unless a start is given', () => {
  const t = { plan: { startDate: '2026-12-01', endDate: '2026-12-04', note: 'k' } };
  assert.deepEqual(schedulePlan(t, { planEnd: '2026-12-30' }), { note: 'k', startDate: '2026-12-27', endDate: '2026-12-30' });
  assert.equal(schedulePlan(t, { planStart: '2026-12-29', planEnd: '2026-12-30' }).startDate, '2026-12-29');
  assert.deepEqual(schedulePlan({}, { planEnd: '2026-12-30' }), { startDate: '', endDate: '2026-12-30' });
});

test('waiting, later and started', () => {
  const s = splitItems([
    { id: 'b', status: 'pending', remindAt: 50 }, { id: 'a', status: 'pending', remindAt: 10 },
    { id: 'c', status: 'pending', remindAt: 200 }, { id: 'd', status: 'approved', remindAt: 5 }, { id: 'e', status: 'declined', remindAt: 5 },
  ], 100);
  assert.deepEqual([s.waiting, s.later, s.started].map((l) => l.map((i) => i.id)), [['a', 'b'], ['c'], ['d']]);
  assert.equal(new Date(laterAt('tomorrow', NOW)).getDate(), 25);
  assert.equal(fromLocalInput(toLocalInput(NOW.getTime())), NOW.getTime());
  assert.equal(readEmail({ subject: 'x' }), null);
});

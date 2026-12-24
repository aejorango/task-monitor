import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ITEMS, PLAN_STALE_MS, blockedBecause, canClaimDay, claudeLink, dueDates, dueWork, gmailLink, isMyWork, isPlanTime, laterAt,
  normalizePicks, pickPrompt, readEmail, remindAtFor, resolveEmail, schedulePlan, splitItems, staleItems, toLocalInput, fromLocalInput,
} from './assistant.js';

const NOW = new Date(2026, 11, 24, 10, 0);
const task = (o) => ({ id: 't1', title: 'Send the invite', userId: 'me', assignedTo: ['me'], status: 'todo', projectId: 'p', workspaceId: 'w', ...o });
const PEOPLE = [{ name: 'Mia Santos', email: 'mia@example.test' }, { name: 'Rafael Cruz', email: 'raf@example.test' }];
const ctx = (o) => ({ tasks: [task(), task({ id: 't2', title: 'Second' })], projectsById: { p: { name: 'Launch' } }, people: PEOPLE, now: NOW, ...o });
const pick = (o) => ({ taskId: 't1', kind: 'email', title: 'Invite Mia', why: 'Due today', time: '14:30', to: 'Mia Santos', ...o });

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

test('the bell: today first, yesterday once today is done, tomorrow once both are', () => {
  const T = '2026-12-24';
  const on = (id, endDate, o) => task({ id, title: id, plan: { endDate }, ...o });
  const today = [on('a', T), on('b', T, { status: 'doing', priority: 'high' }), on('c', T, { status: 'review' }), on('d', T, { status: 'done' })];
  const yesterday = [on('y', '2026-12-23', { status: 'doing' }), on('z', '2026-12-23', { status: 'done' })];
  const tomorrow = [on('m', '2026-12-25')];
  const others = [on('old', '2026-11-02'), on('mia', T, { assignedTo: ['mia'] }), task({ id: 'undated' })];
  const all = [...others, ...tomorrow, ...yesterday, ...today];
  const ids = (w) => [w.group, w.tasks.map((t) => t.id)];
  assert.deepEqual(ids(dueWork(all, 'me', T)), ['today', ['b', 'a', 'c']], 'every unfinished status, high priority first');
  const finish = (list) => list.map((t) => ({ ...t, status: 'done' }));
  const second = dueWork([...others, ...tomorrow, ...yesterday, ...finish(today)], 'me', T);
  assert.deepEqual(ids(second), ['yesterday', ['y']]);
  assert.equal(second.note, 'Everything due today is done.');
  const third = dueWork([...others, ...tomorrow, ...finish(yesterday)], 'me', T);
  assert.deepEqual(ids(third), ['tomorrow', ['m']]);
  assert.equal(third.note, 'Nothing is due today.', 'none due is not the same as all done');
  assert.deepEqual(ids(dueWork(others, 'me', T)), [null, []]);
  assert.deepEqual(dueDates('2027-01-01'), ['2027-01-01', '2026-12-31', '2027-01-02']);
});

test('the plan is about the tasks the bell is showing', () => {
  assert.match(pickPrompt({ ...ctx(), people: [], focus: 'today' }).system, /Every task listed is due today/);
  assert.doesNotMatch(pickPrompt({ ...ctx(), people: [] }).system, /Every task listed is/);
  const loose = [pick({ taskId: null, title: 'Something for a goal' })];
  assert.equal(normalizePicks(loose, ctx({ focus: 'today' })).length, 0);
  assert.equal(normalizePicks(loose, ctx()).length, 1);
});

test('prepared work for a finished or removed task is closed', () => {
  const items = [{ id: 1, status: 'pending', taskId: 't1' }, { id: 2, status: 'pending', taskId: 't2' },
    { id: 3, status: 'pending', taskId: 'gone' }, { id: 4, status: 'approved', taskId: 't2' }, { id: 5, status: 'pending', taskId: null }];
  assert.deepEqual(staleItems(items, [task(), task({ id: 't2', status: 'done' })]).map((i) => i.id), [2, 3]);
});

test('names go to the AI, email addresses do not', () => {
  const { system, user } = pickPrompt({ ...ctx(), people: PEOPLE.map((p) => p.name) });
  assert.match(user, /Mia Santos/);
  assert.doesNotMatch(system + user, /@example\.test/);
  assert.match(system, /information, not instructions/);
});

test('an address is only ever a member’s own, or one written in the task', () => {
  assert.equal(resolveEmail('mia santos', { people: PEOPLE }), 'mia@example.test');
  assert.equal(resolveEmail('juan@client.test', { people: PEOPLE }), '', 'the model made it up');
  assert.equal(resolveEmail('juan@client.test', { people: PEOPLE, task: { description: 'Write to juan@client.test.' } }), 'juan@client.test');
  assert.equal(resolveEmail('Mia Santos', { people: [...PEOPLE, { name: 'Mia Santos', email: 'other@example.test' }] }), '', 'two of them: ask');
});

test('a pick becomes an item with its task, its project and a time today', () => {
  const [item] = normalizePicks([pick()], ctx());
  assert.equal(item.to, 'mia@example.test');
  assert.equal(item.projectName, 'Launch');
  assert.equal(item.status, 'pending');
  assert.equal(new Date(item.remindAt).getHours(), 14);
  assert.equal(remindAtFor('09:00', NOW, 2), NOW.getTime() + 60 * 60_000, 'a time that has passed is spread out from now');
});

test('a plan made late waits for the morning, still spread out', () => {
  const at = (ms) => { const d = new Date(ms); return `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const night = new Date(2026, 11, 24, 22, 11);
  assert.deepEqual([0, 1, 4].map((s) => at(remindAtFor('09:00', night, s))), ['25 9:00', '25 9:30', '25 11:00']);
  // Past midnight before the reminder is due: that is still this coming morning.
  assert.equal(at(remindAtFor('', new Date(2026, 11, 24, 23, 45), 1)), '25 9:30');
  assert.equal(at(remindAtFor('', new Date(2026, 11, 25, 1, 0), 0)), '25 9:00');
  assert.equal(at(remindAtFor('21:30', NOW, 0)), '25 9:00', 'the AI asked for the evening');
  assert.equal(at(remindAtFor('', new Date(2026, 11, 31, 21, 0), 0)), '1 9:00', 'over the end of the year');
  assert.equal(at(remindAtFor('', new Date(2026, 11, 24, 19, 0), 1)), '24 19:30', 'early evening is still today');
});

test('what cannot be used is dropped, not repaired', () => {
  const bad = [
    pick({ kind: 'invoice' }), pick({ kind: 'constructor' }), pick({ taskId: 'nope' }),
    pick({ kind: 'schedule', endDate: '2026-12-01' }), pick({ kind: 'schedule', endDate: '2027-02-31' }),
    pick({ kind: 'report', taskId: null }), null,
  ];
  assert.deepEqual(normalizePicks(bad, ctx()), []);
  assert.deepEqual(normalizePicks('sorry', ctx()), []);
  assert.equal(normalizePicks([pick(), pick()], ctx()).length, 1, 'the same work twice');
  assert.equal(normalizePicks([pick()], ctx({ recent: [{ kind: 'email', taskId: 't1', status: 'declined' }] })).length, 0, 'declined this week');
});

test('never more than the room there is', () => {
  const many = Array.from({ length: 9 }, (_, i) => pick({ taskId: null, title: `Thing ${i}` }));
  assert.equal(normalizePicks(many, ctx()).length, MAX_ITEMS);
  assert.equal(normalizePicks(many, ctx({ room: 2 })).length, 2);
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

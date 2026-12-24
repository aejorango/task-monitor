// The assistant's two collections, against the real rules engine: one person's
// prepared work and their "today is planned" marker, and nobody else's.
import { test, before, after, beforeEach } from 'node:test';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { as, reset, seed, shutdown, userDoc } from './harness.mjs';

const ACE = 'aceuid';
const OTHER = 'otheruid';
before(async () => { await reset(); });
after(async () => { await shutdown(); });
beforeEach(async () => {
  await reset();
  await seed(async (db) => {
    await setDoc(doc(db, `users/${ACE}`), userDoc({ email: 'ace@example.com' }));
    await setDoc(doc(db, `users/${OTHER}`), userDoc({ email: 'other@example.com' }));
    await setDoc(doc(db, 'assistantItems/i1'), { userId: ACE, status: 'pending', date: '2026-12-24' });
  });
});

test('the two lists the app reads are allowed, for their owner', async () => {
  const items = collection(await as(ACE), 'assistantItems');
  await assertSucceeds(getDocs(query(items, where('userId', '==', ACE), where('status', 'in', ['pending', 'approved']))));
  await assertSucceeds(getDocs(query(items, where('userId', '==', ACE), where('date', 'in', ['2026-12-23', '2026-12-24']))));
  await assertSucceeds(getDocs(query(items, where('userId', '==', ACE), where('taskId', '==', 't1'))));
  await assertFails(getDocs(query(collection(await as(OTHER), 'assistantItems'), where('userId', '==', ACE))));
});

test('the due tasks of a workspace can be listed by a member, and by nobody else', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'workspaces/w1'), { members: [ACE], acl: { [ACE]: 'owner' }, createdByUserId: ACE });
    await setDoc(doc(db, 'tasks/t1'), { userId: ACE, workspaceId: 'w1', status: 'todo', plan: { endDate: '2026-12-24' } });
  });
  const due = (db) => getDocs(query(collection(db, 'tasks'), where('workspaceId', '==', 'w1'),
    where('plan.endDate', 'in', ['2026-12-24', '2026-12-23', '2026-12-25'])));
  await assertSucceeds(due(await as(ACE)));
  await assertFails(due(await as(OTHER)));
});

test('nobody else reads, changes or plants an item', async () => {
  const mine = await as(ACE);
  const theirs = await as(OTHER);
  await assertFails(getDoc(doc(theirs, 'assistantItems/i1')));
  await assertFails(updateDoc(doc(theirs, 'assistantItems/i1'), { body: 'x' }));
  await assertFails(setDoc(doc(theirs, 'assistantItems/i2'), { userId: ACE, status: 'pending' }));
  await assertSucceeds(updateDoc(doc(mine, 'assistantItems/i1'), { status: 'approved' }));
  await assertFails(updateDoc(doc(mine, 'assistantItems/i1'), { userId: OTHER }));
});

test('the day can be claimed when nothing is there yet, by its owner only', async () => {
  const claim = async (db, id, userId) => runTransaction(db, async (tx) => {
    await tx.get(doc(db, 'assistantDays', id));
    tx.set(doc(db, 'assistantDays', id), { userId, status: 'planning' });
  });
  const mine = await as(ACE);
  const theirs = await as(OTHER);
  await assertSucceeds(claim(mine, `${ACE}_2026-12-24`, ACE));
  await assertFails(claim(theirs, `${ACE}_2026-12-24`, OTHER));
  await assertFails(claim(theirs, `${ACE}_2026-12-25`, OTHER));
  await assertSucceeds(setDoc(doc(mine, `assistantDays/${ACE}_2026-12-24`), { userId: ACE, status: 'done' }));
  // A failed plan gives the day back by saying so; nothing here is deleted.
  await assertSucceeds(setDoc(doc(mine, `assistantDays/${ACE}_2026-12-24`), { userId: ACE, status: 'released' }));
  await assertFails(deleteDoc(doc(mine, `assistantDays/${ACE}_2026-12-24`)));
});

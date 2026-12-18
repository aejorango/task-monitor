// The Claude connector's four collections, against the real rules engine.
//
// The pairing is the one document a signed-OUT reader may open, because the
// connector has no sign-in until it has read it. So the rules that matter
// most are the ones that keep that door narrow: get by id only, never list,
// and only while it is live.
import { test, before, after, beforeEach } from 'node:test';
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { anon, as, reset, seed, shutdown, userDoc } from './harness.mjs';

const ACE = 'ace-uid';
const OTHER = 'other-uid';
const inMin = (m) => Timestamp.fromMillis(Date.now() + m * 60000);

before(async () => { await reset(); });
after(async () => { await shutdown(); });

beforeEach(async () => {
  await reset();
  await seed(async (db) => {
    await setDoc(doc(db, `users/${ACE}`), userDoc({ email: 'ace@example.com' }));
    await setDoc(doc(db, `users/${OTHER}`), userDoc({ email: 'other@example.com' }));
    await setDoc(doc(db, 'connectorPairings/live'), { userId: ACE, cipher: 'c', iv: 'i', expiresAt: inMin(10), createdAt: new Date() });
    await setDoc(doc(db, 'connectorPairings/dead'), { userId: ACE, cipher: 'c', iv: 'i', expiresAt: inMin(-1), createdAt: new Date() });
    await setDoc(doc(db, 'activityDrafts/s1'), { userId: ACE, status: 'pending', hours: 1 });
  });
});

const pairing = (over = {}) => ({ userId: ACE, cipher: 'c', iv: 'i', expiresAt: inMin(15), createdAt: new Date(), ...over });

test('a person can make a pairing for themselves, short-lived and nothing else in it', async () => {
  const db = await as(ACE);
  await assertSucceeds(setDoc(doc(db, 'connectorPairings/p1'), pairing()));
  await assertFails(setDoc(doc(db, 'connectorPairings/p2'), pairing({ userId: OTHER })));
  await assertFails(setDoc(doc(db, 'connectorPairings/p3'), pairing({ expiresAt: inMin(120) })));
  await assertFails(setDoc(doc(db, 'connectorPairings/p4'), pairing({ refreshToken: 'plain' })));
});

test('a signed-out reader can open a LIVE pairing by id, never a dead one, never a list', async () => {
  const db = await anon();
  await assertSucceeds(getDoc(doc(db, 'connectorPairings/live')));
  await assertFails(getDoc(doc(db, 'connectorPairings/dead')));
  await assertFails(getDocs(collection(db, 'connectorPairings')));
  await assertFails(deleteDoc(doc(db, 'connectorPairings/live')));
});

test('only its owner deletes a pairing', async () => {
  await assertFails(deleteDoc(doc(await as(OTHER), 'connectorPairings/live')));
  await assertSucceeds(deleteDoc(doc(await as(ACE), 'connectorPairings/live')));
});

test('drafts are their owner’s alone', async () => {
  const mine = await as(ACE);
  const theirs = await as(OTHER);
  await assertSucceeds(getDocs(query(collection(mine, 'activityDrafts'), where('userId', '==', ACE), where('status', '==', 'pending'))));
  await assertFails(getDoc(doc(theirs, 'activityDrafts/s1')));
  await assertFails(updateDoc(doc(theirs, 'activityDrafts/s1'), { status: 'discarded' }));
  await assertSucceeds(updateDoc(doc(mine, 'activityDrafts/s1'), { status: 'discarded' }));
  await assertFails(updateDoc(doc(mine, 'activityDrafts/s1'), { userId: OTHER }));
  await assertFails(setDoc(doc(theirs, 'activityDrafts/s2'), { userId: ACE, status: 'pending' }));
});

test('devices and folder links follow the same owner rule', async () => {
  const mine = await as(ACE);
  await assertSucceeds(setDoc(doc(mine, 'connectorDevices/mac'), { userId: ACE, name: 'Mac', revoked: false }));
  await assertSucceeds(updateDoc(doc(mine, 'connectorDevices/mac'), { revoked: true }));
  await assertFails(getDoc(doc(await as(OTHER), 'connectorDevices/mac')));
  await assertSucceeds(setDoc(doc(mine, 'claudeFolders/f1'), { userId: ACE, path: '/x', taskId: 't1' }));
  await assertFails(setDoc(doc(await as(OTHER), 'claudeFolders/f2'), { userId: ACE, path: '/y', taskId: 't1' }));
});

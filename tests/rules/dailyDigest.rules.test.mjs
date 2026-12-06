// The daily-reminder switch, against the real rules engine.
//
// `users/{uid}` is the most dangerous document in the app to open up: the
// self-edit rule is an allowlist precisely because a member who could write
// their own `companyId` would then be able to read that company's shared
// Anthropic key through the isMyCompany() branch. Adding a preference to it
// is therefore guarded here, not just reasoned about — including the part
// that is easy to get wrong, which is that the switch must not be a way to
// change the ADDRESS the email is sent to.
import { test, before, after, beforeEach } from 'node:test';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { as, reset, seed, shutdown, userDoc } from './harness.mjs';

const ACE = 'ace-uid';
const OTHER = 'other-uid';
const PENDING = 'pending-uid';
const email = (uid) => `${uid}@example.com`;

before(async () => { await reset(); });
after(async () => { await shutdown(); });

beforeEach(async () => {
  await reset();
  await seed(async (db) => {
    for (const uid of [ACE, OTHER]) {
      await setDoc(doc(db, `users/${uid}`), userDoc({
        email: email(uid), status: 'approved', companyId: null,
      }));
    }
  });
});

const mine = async () => doc((await as(ACE, { email: email(ACE) })), `users/${ACE}`);

test('a person can switch their own daily reminders on and off', async () => {
  await assertSucceeds(updateDoc(await mine(), { dailyDigest: { enabled: true } }));
  await assertSucceeds(updateDoc(await mine(), { dailyDigest: { enabled: false } }));
});

test('the switch cannot be used to change where the email goes', async () => {
  // The digest is sent to users/{uid}.email. If one write could set both the
  // switch and the address, turning reminders on would be a way to have the
  // app post somebody else's tasks to an address of your choosing.
  await assertFails(updateDoc(await mine(), {
    dailyDigest: { enabled: true },
    email: 'somewhere-else@example.com',
  }));
});

test('it is not a way in to the fields that were never yours', async () => {
  // `companyId` is the one that matters most: a member who could set their
  // own would then read that company's shared Anthropic key through the
  // isMyCompany() branch. That is why the self-edit rule is an allowlist.
  //
  // Note these values all DIFFER from the seeded ones on purpose.
  // `affectedKeys()` reports what changed, not what was sent — writing a
  // field back as the value it already holds is a no-op, and the rule is
  // right to allow it. An earlier version of this test re-sent the status
  // the account already had and read the pass as a hole.
  for (const sneak of [
    { dailyDigest: { enabled: true }, companyId: 'acme' },
    { dailyDigest: { enabled: true }, role: 'superadmin' },
    { dailyDigest: { enabled: true }, status: 'rejected' },
  ]) {
    await assertFails(updateDoc(await mine(), sneak));
  }
});

test('a pending account cannot approve itself by switching reminders on', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, `users/${PENDING}`), userDoc({
      email: email(PENDING), status: 'pending', companyId: null,
    }));
  });
  const db = await as(PENDING, { email: email(PENDING) });
  await assertFails(updateDoc(doc(db, `users/${PENDING}`), {
    dailyDigest: { enabled: true }, status: 'approved',
  }));
  // …and the switch alone is still theirs to set. It simply gets them
  // nothing: the sender skips anyone who is not approved.
  await assertSucceeds(updateDoc(doc(db, `users/${PENDING}`), { dailyDigest: { enabled: true } }));
});

test('the switch has to be a boolean', async () => {
  // The scheduler queries `where('dailyDigest.enabled', '==', true)`. A string
  // "true" would never match, so somebody would switch it on and quietly get
  // nothing — the worst kind of failure for a reminder.
  await assertFails(updateDoc(await mine(), { dailyDigest: { enabled: 'yes' } }));
});

test('nobody can subscribe somebody else', async () => {
  const db = await as(OTHER, { email: email(OTHER) });
  await assertFails(updateDoc(doc(db, `users/${ACE}`), { dailyDigest: { enabled: true } }));
});

test('the send log is not writable from a browser at all', async () => {
  // digestSends/{uid}_{date} is what makes "once a day" true. A client that
  // could delete today's row could make the app email somebody repeatedly.
  const db = await as(ACE, { email: email(ACE) });
  await assertFails(setDoc(doc(db, `digestSends/${ACE}_2026-12-07`), { uid: ACE }));
});

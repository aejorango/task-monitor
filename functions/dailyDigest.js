// functions/dailyDigest.js — the daily reminder email.
//
// Asked for directly: the app should not only take down what it is told, it
// should come back and say what is due. Once a day, one email, carrying what
// is due TODAY, what is due TOMORROW, and the top five still open from LAST
// WEEK. Which tasks and what it says are in ./src/digest.js, which is pure and
// tested; this file does the reading, the de-duplicating and the sending.
//
// This is the first thing in `functions/` that is not the AI proxy, and it is
// a deliberate widening of what CLAUDE.md used to call out of scope ("Email
// digests / SMTP"). It stays narrow on purpose: one schedule, one template,
// no inbound API, nothing another feature can grow out of.
//
// It is OPT-IN per account. `users/{uid}.dailyDigest.enabled` has to be true,
// set from Settings → Notifications. Nobody is emailed because they signed up:
// a teammate who never asked for post is how a Gmail sender gets filtered.
//
// Sending needs two things that are not in this repo and must not be:
//   · the Blaze plan (outbound SMTP is not available on Spark), already on;
//   · GMAIL_APP_PASSWORD, a 16-character Google App Password for the sender
//     account, held in Secret Manager — never in a file, never in the client.
//       npx firebase functions:secrets:set GMAIL_APP_PASSWORD

import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import nodemailer from 'nodemailer';
import { buildDigest, digestIsEmpty, isMine, isoInZone, renderDigest, digestWindow } from './src/digest.js';

const REGION = 'asia-southeast1';
const ZONE = 'Asia/Manila';
const APP_URL = 'https://tasks.blueinnovation.ph';

// The account the post comes from, as asked for. An override exists for a
// staging run; it is not a secret, so it lives in the environment, not here.
const SENDER = process.env.DIGEST_SENDER || 'blueinnovation.ph@gmail.com';

const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');

/**
 * One transport per invocation.
 *
 * Built lazily, inside the handler, because `defineSecret().value()` is only
 * readable at runtime — reading it at module scope makes the DEPLOY fail
 * rather than the call.
 */
function transport() {
  const pass = GMAIL_APP_PASSWORD.value();
  if (!pass) throw new Error('GMAIL_APP_PASSWORD is not set — run firebase functions:secrets:set GMAIL_APP_PASSWORD');
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user: SENDER, pass },
  });
}

/* ── reading ───────────────────────────────────────────────────────────── */

/**
 * Everyone who has asked for the post.
 *
 * `status == 'approved'` as well as the switch: an account still waiting at
 * the gate, or turned away, has no business being written to.
 */
async function recipients(db) {
  const snap = await db.collection('users')
    .where('dailyDigest.enabled', '==', true)
    .get();
  return snap.docs
    .map((d) => ({ uid: d.id, ...d.data() }))
    .filter((u) => u.status === 'approved' && u.email);
}

/**
 * Every open task with a due date anywhere in the window, in ONE query.
 *
 * A range on a single field needs no composite index, and reading the window
 * once beats a query per person: twenty recipients would otherwise be twenty
 * round trips over mostly the same rows. The grouping happens in memory.
 */
async function tasksInWindow(db, today) {
  const w = digestWindow(today);
  const snap = await db.collection('tasks')
    .where('plan.endDate', '>=', w.weekStart)
    .where('plan.endDate', '<=', w.tomorrow)
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Project names, and who is allowed to be told about what.
 *
 * Both come from one pass over `workspaces` and `projects`, because the
 * sender needs them for every recipient and they do not change inside a run.
 *
 * The visibility half is not decoration. This runs on the Admin SDK, which
 * bypasses `firestore.rules` entirely — so the check a browser gets for free
 * has to be made here by hand. Without it, somebody removed from a workspace
 * would keep receiving its task titles by email every morning: the same
 * "rules are not filters" trap, seen from the server's side.
 */
async function context(db) {
  const [wsSnap, projSnap] = await Promise.all([
    db.collection('workspaces').get(),
    db.collection('projects').get(),
  ]);

  const wsMembers = new Map();
  const archivedWs = new Set();
  wsSnap.docs.forEach((d) => {
    wsMembers.set(d.id, new Set(d.data()?.members || []));
    if (d.data()?.archived) archivedWs.add(d.id);
  });

  const projName = new Map();
  const projMembers = new Map();
  projSnap.docs.forEach((d) => {
    const data = d.data() || {};
    projName.set(d.id, data.name || null);
    projMembers.set(d.id, new Set(data.members || []));
  });

  return {
    nameOf: (task) => (task?.projectId ? projName.get(task.projectId) || null : null),
    // A shared project reaches members who are not in its workspace, which is
    // why the project ACL is a second way in rather than a narrowing.
    // An archived workspace has been put away: nothing in it is due any more.
    canSee: (uid, task) => !archivedWs.has(task?.workspaceId) && (
      (wsMembers.get(task?.workspaceId)?.has(uid) ?? false)
      || (task?.projectId ? (projMembers.get(task.projectId)?.has(uid) ?? false) : false)
    ),
  };
}

/**
 * This person's share of the window.
 *
 * `isMine` decides whose a task is (assigned to them, or unassigned and
 * theirs); `canSee` decides whether they are still allowed to hear about it.
 * Both, not either.
 */
export function tasksFor(uid, tasks, canSee = () => true) {
  return tasks.filter((t) => isMine(t, uid) && canSee(uid, t));
}

/* ── sending, at most once a day ───────────────────────────────────────── */

/**
 * Claim today's send for one person.
 *
 * `create()` fails if the document is already there, which is what makes this
 * atomic: Cloud Scheduler delivers AT LEAST once, so a retry — or two
 * instances starting together — must not mean two emails. The claim is taken
 * BEFORE the send, deliberately: the requirement is "once, only in a day", so
 * a failure that leaves somebody without today's post is the better of the two
 * ways to be wrong. The outcome is written back onto the same document, so a
 * silent failure is still visible afterwards.
 *
 * @returns {Promise<boolean>} false when today is already claimed.
 */
async function claim(db, uid, today) {
  try {
    await db.doc(`digestSends/${uid}_${today}`).create({
      uid, date: today, at: FieldValue.serverTimestamp(), outcome: 'claimed',
    });
    return true;
  } catch (err) {
    if (err?.code === 6 || /ALREADY_EXISTS/i.test(String(err?.message))) return false;
    throw err;
  }
}

async function record(db, uid, today, patch) {
  try { await db.doc(`digestSends/${uid}_${today}`).set(patch, { merge: true }); }
  catch (err) { console.warn('[digest] could not record outcome', uid, err?.message); }
}

/**
 * Build and send one person's email.
 *
 * Exported so `sendDigestNow` runs exactly this path — a "test send" that
 * takes a different route proves nothing about the real one.
 */
export async function sendOne(db, mailer, user, tasks, { nameOf, canSee }, today, { force = false } = {}) {
  const digest = buildDigest(tasksFor(user.uid, tasks, canSee), { today });
  if (digestIsEmpty(digest)) return { uid: user.uid, skipped: 'nothing-due' };

  if (!force && !(await claim(db, user.uid, today))) {
    return { uid: user.uid, skipped: 'already-sent-today' };
  }

  const { subject, text, html } = renderDigest(digest, {
    name: (user.displayName || '').split(' ')[0] || '',
    appUrl: APP_URL,
    projectName: nameOf,
  });

  try {
    await mailer.sendMail({ from: `Task Monitor <${SENDER}>`, to: user.email, subject, text, html });
    if (!force) await record(db, user.uid, today, { outcome: 'sent', subject });
    return { uid: user.uid, sent: true, subject };
  } catch (err) {
    // The claim stays. A send that failed is not retried inside the same day:
    // the alternative is an inbox that gets the same morning twice because a
    // transient SMTP error looked like a failure after delivery.
    if (!force) await record(db, user.uid, today, { outcome: 'failed', error: String(err?.message || err) });
    console.error('[digest] send failed for', user.uid, err);
    return { uid: user.uid, failed: String(err?.message || err) };
  }
}

/* ── the schedule ──────────────────────────────────────────────────────── */

export const dailyTaskDigest = onSchedule(
  {
    schedule: '0 7 * * *',
    timeZone: ZONE,
    region: REGION,
    secrets: [GMAIL_APP_PASSWORD],
    timeoutSeconds: 540,
    memory: '256MiB',
    retryCount: 0,   // the claim already makes a retry a no-op; do not pay for one
  },
  async () => {
    const db = getFirestore();
    const today = isoInZone(new Date(), ZONE);

    const people = await recipients(db);
    if (people.length === 0) {
      console.log('[digest] nobody has daily reminders switched on');
      return;
    }

    const [tasks, ctx] = await Promise.all([tasksInWindow(db, today), context(db)]);
    const mailer = transport();

    // In series. Twenty at once is twenty SMTP connections to one Gmail
    // account, which is how a sender gets rate-limited into a block.
    const results = [];
    for (const user of people) {
      results.push(await sendOne(db, mailer, user, tasks, ctx, today));
    }

    const sent = results.filter((r) => r.sent).length;
    const failed = results.filter((r) => r.failed).length;
    console.log(`[digest] ${today}: ${sent} sent, ${failed} failed, ${results.length - sent - failed} skipped`);
  },
);

/**
 * Send yourself today's digest now, without waiting for 7am.
 *
 * This exists so the thing can be VERIFIED. Without it the first proof that
 * the credential, the query and the template all work would be an email that
 * either does or does not arrive tomorrow morning, with a day's wait before
 * each attempt at a fix.
 *
 * Deliberately narrow: it sends to the caller's own address and nobody
 * else's, it does not take or release the daily claim (so a test send neither
 * costs you the real one nor lets you mail yourself twice through it), and it
 * needs an approved account.
 */
export const sendDigestNow = onCall(
  { region: REGION, secrets: [GMAIL_APP_PASSWORD], timeoutSeconds: 120, memory: '256MiB', cors: true },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');

    const db = getFirestore();
    const snap = await db.doc(`users/${uid}`).get();
    const user = snap.exists ? { uid, ...snap.data() } : null;
    if (!user?.email || user.status !== 'approved') {
      throw new HttpsError('permission-denied', 'Your account is not approved yet.');
    }

    const today = isoInZone(new Date(), ZONE);
    const [tasks, ctx] = await Promise.all([tasksInWindow(db, today), context(db)]);
    const result = await sendOne(db, transport(), user, tasks, ctx, today, { force: true });

    if (result.skipped === 'nothing-due') {
      return { sent: false, reason: 'Nothing is due today, tomorrow or left over from last week.' };
    }
    if (result.failed) throw new HttpsError('internal', 'The email could not be sent.', { detail: result.failed });
    return { sent: true, to: user.email, subject: result.subject };
  },
);

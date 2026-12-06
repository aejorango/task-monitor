// T-0164 — the daily reminder email, and the four properties that make it
// safe to point at somebody's inbox.
//
// What the email CONTAINS is tested in functions/src/digest.test.mjs, against
// the pure module. These are the decisions that live in the wiring and that a
// later change could undo without any test going red — the kind that are
// invisible until a teammate who never asked starts getting post, or until
// one morning arrives twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const fn = read('functions', 'dailyDigest.js');
const client = read('src', 'services', 'dailyDigest.js');
const settings = read('src', 'components', 'SettingsView.jsx');
const rules = read('firestore.rules');

test('nobody is emailed until they ask, and only if they are approved', () => {
  assert.match(fn, /where\('dailyDigest\.enabled', '==', true\)/,
    'the schedule reads the switch, it does not mail every user');
  assert.match(fn, /u\.status === 'approved' && u\.email/,
    'an account still at the gate, or turned away, is not written to');
  assert.match(client, /DEFAULT_DIGEST = \{ enabled: false \}/,
    'an account that has never been asked wants nothing');
});

test('the preference is on the account, not on one device', () => {
  // useSettings is localStorage. A Cloud Function has no device to read it
  // from, so a switch kept there would be a switch the sender cannot see.
  assert.match(client, /doc\(db, 'users', uid\)/);
  // The word appears in the comment explaining WHY it is not used; what must
  // not appear is a call.
  assert.ok(!/localStorage\s*\./.test(client), 'the switch is a fact about an account');
  assert.match(settings, /subscribeToDigestPref/, 'and Settings reads it from there');
});

test('"once a day" is enforced by the database, not by hoping', () => {
  // Cloud Scheduler delivers at least once. `create()` fails when the document
  // is already there, which is what makes two instances safe.
  assert.match(fn, /digestSends\/\$\{uid\}_\$\{today\}`\)\.create\(/);
  assert.match(fn, /ALREADY_EXISTS/, 'and the collision is caught, not thrown');
  assert.match(fn, /retryCount: 0/, 'a retry is already a no-op — do not pay for one');
  // The claim is taken BEFORE the send: at-most-once beats at-least-once when
  // the thing being delivered is email.
  assert.ok(
    fn.indexOf('await claim(db, user.uid, today)') < fn.indexOf('mailer.sendMail'),
    'the day is claimed before the email goes, never after',
  );
});

test('nothing in the buckets is skipped rather than sent empty', () => {
  assert.match(fn, /if \(digestIsEmpty\(digest\)\) return \{ uid: user\.uid, skipped: 'nothing-due' \}/);
});

test('the credential is never in the repo, and is read at run time', () => {
  assert.match(fn, /defineSecret\('GMAIL_APP_PASSWORD'\)/);
  assert.match(fn, /secrets: \[GMAIL_APP_PASSWORD\]/);
  // Reading a secret at module scope fails the DEPLOY rather than the call.
  assert.match(fn, /function transport\(\) \{\s*\n\s*const pass = GMAIL_APP_PASSWORD\.value\(\);/);
  for (const file of [fn, client, settings]) {
    assert.ok(!/[A-Za-z0-9]{16}@|app[-_ ]?password\s*[:=]\s*['"][^'"]+['"]/i.test(file),
      'no password literal anywhere');
  }
});

test('it sends at 7am Manila, from the account that was asked for', () => {
  assert.match(fn, /schedule: '0 7 \* \* \*'/);
  assert.match(fn, /const ZONE = 'Asia\/Manila'/);
  assert.match(fn, /timeZone: ZONE/, 'the schedule is read in Manila days, not UTC ones');
  assert.match(fn, /blueinnovation\.ph@gmail\.com/);
});

test('the test send runs the real path and does not spend the day', () => {
  // A "test send" that took a different route would prove nothing about the
  // one that runs at 7am.
  assert.match(fn, /export async function sendOne\(/);
  assert.match(fn, /sendOne\(db, transport\(\), user, tasks, ctx, today, \{ force: true \}\)/);
  assert.match(fn, /if \(!force && !\(await claim\(/, 'a forced send neither takes nor releases the claim');
});

test('the switch cannot be used to change where the email goes', () => {
  // users/{uid}.email is the address. isSelfDisplayEdit pins it to the auth
  // token; the digest branch must not be a second way to write it.
  const branch = rules.slice(rules.indexOf('function isSelfDigestEdit'), rules.indexOf('function isSelfDigestEdit') + 420);
  assert.match(branch, /hasOnly\(\['dailyDigest'\]\)/);
  assert.match(branch, /dailyDigest\.enabled is bool/);
  assert.ok(!branch.includes("'email'"), 'the address is not writable from this branch');
});

test('Settings says how to stop it, and the email does too', () => {
  assert.match(settings, /Daily reminder email/);
  assert.match(settings, /Off for everyone until each person switches it on/);
  const digest = read('functions', 'src', 'digest.js');
  assert.match(digest, /Settings/);
  assert.match(digest, /Notifications turns them off/);
});

test('an unassigned task still belongs to somebody', () => {
  // The rule was "assignedTo contains me", which in a tool people mostly use
  // alone meant most tasks belonged to nobody and were never sent. `isMine`
  // is the fix and the pure tests pin its behaviour; this pins that the
  // SENDER actually asks it.
  assert.match(fn, /import \{[^}]*\bisMine\b[^}]*\} from '\.\/src\/digest\.js'/);
  assert.match(fn, /tasks\.filter\(\(t\) => isMine\(t, uid\) && canSee\(uid, t\)\)/);
  assert.ok(!fn.includes("t.assignedTo.includes(uid)"), 'the old narrow rule is gone');
});

test('the Admin SDK has no rules, so membership is checked by hand', () => {
  // Without this, somebody removed from a workspace keeps receiving its task
  // titles by email every morning.
  assert.match(fn, /wsMembers\.get\(task\?\.workspaceId\)\?\.has\(uid\)/);
  assert.match(fn, /projMembers\.get\(task\.projectId\)\?\.has\(uid\)/,
    'a shared project reaches members who are not in its workspace');
  assert.match(fn, /isMine\(t, uid\) && canSee\(uid, t\)/, 'both, not either');
});

test('Settings describes the rule the sender actually applies', () => {
  assert.match(settings, /anything you created that has not been handed to anyone/);
});

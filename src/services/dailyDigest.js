// src/services/dailyDigest.js — the browser half of the daily reminder email.
//
// Two jobs, and nothing else: read and write whether this ACCOUNT wants the
// post, and ask the server to send today's one now so the setting can be
// tested without waiting until tomorrow morning.
//
// The preference lives on `users/{uid}`, not in `useSettings`. That hook is
// per-DEVICE localStorage, and the thing that sends the email is a Cloud
// Function, which has no device and cannot read it. An email preference is a
// fact about an account anyway — switching it off on a laptop should not leave
// a phone still subscribed.
//
// Kept apart from services/firebase.js so the Functions SDK is only fetched
// when somebody actually presses "Send me today's".

import { getApp } from 'firebase/app';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/** Must match the region the function is deployed to (functions/index.js). */
export const FUNCTIONS_REGION = 'asia-southeast1';

/** What an account that has never been asked wants: nothing. */
export const DEFAULT_DIGEST = { enabled: false };

export function digestPrefOf(userDoc) {
  return { ...DEFAULT_DIGEST, ...(userDoc?.dailyDigest || {}) };
}

/**
 * Live view of this account's preference.
 *
 * Nothing in here may throw. A listener that fails answers with the default
 * and a console warning — the same shape as `listenerError` in firebase.js —
 * and the try/catch covers the SYNCHRONOUS half too: `doc()` throws straight
 * away when it is handed something that is not a Firestore instance, and an
 * exception escaping this call took the whole Notifications page down to the
 * error boundary. One switch failing to load must cost that switch, not the
 * browser-notification card and the due-alert settings beside it.
 */
export function subscribeToDigestPref(uid, callback) {
  if (!uid) { callback(DEFAULT_DIGEST); return () => {}; }
  try {
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => callback(digestPrefOf(snap.exists() ? snap.data() : null)),
      (err) => {
        console.warn('[digest] could not read the preference:', err?.code || err);
        callback(DEFAULT_DIGEST);
      },
    );
  } catch (err) {
    console.warn('[digest] could not watch the preference:', err?.message || err);
    callback(DEFAULT_DIGEST);
    return () => {};
  }
}

export async function readDigestPref(uid) {
  if (!uid) return DEFAULT_DIGEST;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return digestPrefOf(snap.exists() ? snap.data() : null);
  } catch (err) {
    console.warn('[digest] could not read the preference:', err?.code || err);
    return DEFAULT_DIGEST;
  }
}

/**
 * Turn the post on or off for this account.
 *
 * `merge` and a nested object, so this writes `dailyDigest` and touches no
 * other field — the rule only lets a person change this one, and a whole-doc
 * write would be refused (and would be wrong anyway).
 */
export async function setDigestEnabled(uid, enabled) {
  if (!uid) throw new Error('setDigestEnabled needs a signed-in account');
  await setDoc(
    doc(db, 'users', uid),
    { dailyDigest: { enabled: !!enabled, updatedAt: Date.now() } },
    { merge: true },
  );
}

/**
 * Send me today's digest now.
 *
 * The same code path the 7am schedule runs — a test that took a different
 * route would prove nothing about the real one. It does not spend the day's
 * one send, and it only ever goes to the caller's own address.
 */
export async function sendDigestNow() {
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const call = httpsCallable(getFunctions(getApp(), FUNCTIONS_REGION), 'sendDigestNow', {
    timeout: 120_000,
  });
  const { data } = await call({});
  return data;
}

/** One sentence somebody can act on, for any way the send can fail. */
export function digestErrorMessage(err) {
  const code = err?.code || '';
  if (code === 'functions/unauthenticated') return 'You are signed out. Reload the page and sign in again.';
  if (code === 'functions/permission-denied') return 'Your account is not approved yet, so there is nowhere to send it.';
  if (code === 'functions/not-found') return 'The reminder service is not deployed yet. Ask whoever runs the app.';
  // Anything else is the mail server or the network; the real text is for
  // whoever has to fix it, and goes to the console instead of the screen.
  return 'Could not send the email just now. Please try again in a minute.';
}

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { defineSecret, defineString } from 'firebase-functions/params';

initializeApp();
export const db = getFirestore();

// Keep in sync with FUNCTIONS_REGION in src/firebase.ts
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 10 });

export const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
/** Public web address of the app, used in links sent to parents (consent page). */
export const APP_URL = defineString('APP_URL', { default: 'https://zen-v-project.web.app' });

export const LIMITS = { chat: 20, firefly: 3, journal: 20, consentEmail: 5, report: 20 };

/**
 * Children under this age need a parent's consent before using AI and community features.
 * [Assumption pending legal review — see PRD section 4.1]
 */
export const CONSENT_AGE = 16;

/** Date string in Vietnam time, so limits reset at local midnight. */
export function today(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

export function lang(value) {
  return value === 'en' ? 'en' : 'vi';
}

export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export function needsConsent(profile) {
  const birthYear = profile?.birthYear;
  if (typeof birthYear !== 'number') return true; // unknown age: treat as a child
  return new Date().getFullYear() - birthYear < CONSENT_AGE;
}

/** Rejects unauthenticated and disabled users. Returns { uid, profile }. */
export async function requireActiveUser(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  const snap = await db.doc(`users/${uid}`).get();
  const profile = snap.exists ? snap.data() : {};
  if (profile.isDisabled === true) {
    throw new HttpsError('permission-denied', 'Account disabled.');
  }
  return { uid, profile };
}

/** For AI and community features: children need an accepted parent consent first. */
export async function requireConsentedUser(request) {
  const user = await requireActiveUser(request);
  if (needsConsent(user.profile) && user.profile.parentConsent !== 'accepted') {
    throw new HttpsError('failed-precondition', 'consent-required');
  }
  return user;
}

export function requireAdmin(request) {
  if (request.auth?.token?.admin !== true) {
    throw new HttpsError('permission-denied', 'Admin only.');
  }
}

/** Atomically takes one unit of today's quota. Returns the new count. */
export async function reserveQuota(uid, kind) {
  const ref = db.doc(`usage/${uid}`);
  const date = today();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists && snap.get('date') === date ? snap.data() : { date };
    const used = data[kind] || 0;
    if (used >= LIMITS[kind]) {
      throw new HttpsError('resource-exhausted', 'Daily limit reached.', { used, limit: LIMITS[kind] });
    }
    tx.set(ref, { ...data, date, [kind]: used + 1 });
    return used + 1;
  });
}

/** Gives a unit back when our side failed, so users are not charged for our errors. */
export async function refundQuota(uid, kind) {
  const ref = db.doc(`usage/${uid}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('date') !== today()) return;
    const used = snap.get(kind) || 0;
    if (used > 0) tx.update(ref, { [kind]: used - 1 });
  }).catch((err) => console.error('refundQuota failed', err));
}

/**
 * Queues an email for the "Trigger Email from Firestore" extension (collection `mail`).
 * Install it once: firebase ext:install firebase/firestore-send-email
 */
export async function sendMail(to, subject, html) {
  await db.collection('mail').add({ to, message: { subject, html }, createdAt: Date.now() });
}

export async function adminLog(request, action, target, extra = {}) {
  await db.collection('adminLogs').add({
    adminUid: request.auth?.uid ?? null,
    adminEmail: request.auth?.token?.email ?? null,
    action,
    target,
    ...extra,
    at: Date.now(),
  });
}

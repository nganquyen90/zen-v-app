import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue } from 'firebase-admin/firestore';
import { db, adminLog, requireActiveUser, requireAdmin, requireConsentedUser, reserveQuota, today } from './common.js';

const MAX_ENERGY_PER_DAY = 5;
const HIDE_AFTER_REPORTS = 3;

function fireflyId(request) {
  const id = request.data?.id;
  if (typeof id !== 'string' || !id || id.includes('/')) throw new HttpsError('invalid-argument', 'Invalid id.');
  return id;
}

async function deleteQuery(query) {
  const snap = await query.get();
  const writer = db.bulkWriter();
  snap.docs.forEach((d) => writer.delete(d.ref));
  await writer.close();
}

/** Moves a document (and nothing below it) to another collection. */
async function moveFirefly(fromCol, toCol, id, patch) {
  const from = db.doc(`${fromCol}/${id}`);
  const snap = await from.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Firefly not found.');
  await db.doc(`${toCol}/${id}`).set({ ...snap.data(), ...patch });
  await db.recursiveDelete(from);
}

export const energizeFirefly = onCall(async (request) => {
  const { uid } = await requireConsentedUser(request);
  const id = fireflyId(request);
  const fireflyRef = db.doc(`fireflies/${id}`);
  // Who tapped is kept in a private subcollection, not on the public document.
  const tapRef = fireflyRef.collection('taps').doc(uid);
  const date = today();

  return db.runTransaction(async (tx) => {
    const [firefly, tap] = await Promise.all([tx.get(fireflyRef), tx.get(tapRef)]);
    if (!firefly.exists) throw new HttpsError('not-found', 'Firefly not found.');
    const count = tap.exists && tap.get('date') === date ? tap.get('count') : 0;
    if (count >= MAX_ENERGY_PER_DAY) return { ok: false, energy: firefly.get('energy') || 0 };
    tx.set(tapRef, { uid, date, count: count + 1 });
    tx.update(fireflyRef, { energy: FieldValue.increment(1) });
    return { ok: true, energy: (firefly.get('energy') || 0) + 1 };
  });
});

/** Anyone can report; after 3 different reporters the firefly is hidden until an admin reviews it. */
export const reportFirefly = onCall(async (request) => {
  const { uid } = await requireActiveUser(request);
  const id = fireflyId(request);
  const reason = ['hurtful', 'personal', 'sad', 'other'].includes(request.data?.reason) ? request.data.reason : 'other';
  await reserveQuota(uid, 'report');

  const ref = db.doc(`fireflies/${id}`);
  const reportRef = ref.collection('reports').doc(uid);
  const hide = await db.runTransaction(async (tx) => {
    const [firefly, existing] = await Promise.all([tx.get(ref), tx.get(reportRef)]);
    if (!firefly.exists) return false;
    if (existing.exists) return false; // one report per person
    const reports = (firefly.get('reports') || 0) + 1;
    tx.set(reportRef, { uid, reason, at: Date.now() });
    tx.update(ref, { reports });
    return reports >= HIDE_AFTER_REPORTS;
  });
  if (hide) await moveFirefly('fireflies', 'fireflies_hidden', id, { hiddenAt: Date.now(), hiddenBy: 'reports' });
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const adminHideFirefly = onCall(async (request) => {
  requireAdmin(request);
  const id = fireflyId(request);
  await moveFirefly('fireflies', 'fireflies_hidden', id, { hiddenAt: Date.now(), hiddenBy: 'admin' });
  await adminLog(request, 'hide-firefly', id);
  return { ok: true };
});

export const adminRestoreFirefly = onCall(async (request) => {
  requireAdmin(request);
  const id = fireflyId(request);
  await moveFirefly('fireflies_hidden', 'fireflies', id, { reports: 0, hiddenAt: FieldValue.delete(), hiddenBy: FieldValue.delete() });
  await adminLog(request, 'restore-firefly', id);
  return { ok: true };
});

export const adminDeleteFirefly = onCall(async (request) => {
  requireAdmin(request);
  const id = fireflyId(request);
  await db.recursiveDelete(db.doc(`fireflies/${id}`));
  await db.recursiveDelete(db.doc(`fireflies_hidden/${id}`));
  await adminLog(request, 'delete-firefly', id);
  return { ok: true };
});

/** Admin: enable or disable a user (Firestore flag + Firebase Auth). */
export const setUserDisabled = onCall(async (request) => {
  requireAdmin(request);
  const { uid, disabled } = request.data || {};
  if (typeof uid !== 'string' || !uid || typeof disabled !== 'boolean') {
    throw new HttpsError('invalid-argument', 'Invalid input.');
  }
  if (uid === request.auth.uid) throw new HttpsError('failed-precondition', 'Cannot disable yourself.');
  const target = await getAuth().getUser(uid);
  if (target.customClaims?.admin === true) throw new HttpsError('failed-precondition', 'Cannot disable an admin.');
  await getAuth().updateUser(uid, { disabled });
  if (disabled) await getAuth().revokeRefreshTokens(uid);
  await db.doc(`users/${uid}`).set({ isDisabled: disabled }, { merge: true });
  await adminLog(request, disabled ? 'disable-user' : 'enable-user', uid);
  return { ok: true };
});

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/** Deletes the caller's account and all of their data. Requires a sign-in within the last 5 minutes. */
export const deleteAccount = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  const authTime = request.auth.token.auth_time;
  if (!authTime || Date.now() / 1000 - authTime > 5 * 60) {
    throw new HttpsError('failed-precondition', 'requires-recent-login');
  }

  for (const col of ['fireflies', 'fireflies_hidden']) {
    const mine = await db.collection(col).where('authorId', '==', uid).get();
    for (const f of mine.docs) await db.recursiveDelete(f.ref);
  }
  // Taps and reports this user left on other people's fireflies.
  await deleteQuery(db.collectionGroup('taps').where('uid', '==', uid));
  await deleteQuery(db.collectionGroup('reports').where('uid', '==', uid));
  // Consent records about this child.
  await deleteQuery(db.collection('consents').where('childUid', '==', uid));
  // Profile with its check-ins and self-care days.
  await db.recursiveDelete(db.doc(`users/${uid}`));
  await db.doc(`usage/${uid}`).delete();
  await getAuth().deleteUser(uid);
  return { ok: true };
});

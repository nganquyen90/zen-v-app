/**
 * Grants (or removes) the admin role. Run on your own machine, never in the app:
 *
 *   gcloud auth application-default login      (or set GOOGLE_APPLICATION_CREDENTIALS to a service-account key)
 *   cd functions && npm run set-admin -- you@example.com          # grant
 *   cd functions && npm run set-admin -- you@example.com --remove # revoke
 *
 * The user must sign out and back in (or wait up to 1 hour) for the new role to apply.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run set-admin -- <email> [--remove]');
  process.exit(1);
}
const isAdmin = flag !== '--remove';

initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'zen-v-project' });
const user = await getAuth().getUserByEmail(email);
await getAuth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin: isAdmin });
// Display-only copy, so the admin list can show who is an admin. Rules never trust it.
await getFirestore().doc(`users/${user.uid}`).set({ role: isAdmin ? 'admin' : 'client' }, { merge: true });
console.log(`${email} admin=${isAdmin}`);

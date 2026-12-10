/**
 * Zen-V Cloud Functions.
 *
 * Every Gemini call runs here, so the API key never ships inside the app.
 * Daily limits are counted in Firestore (usage/{uid}) and cannot be reset by the client.
 *
 * One-time setup:
 *   firebase functions:secrets:set GEMINI_API_KEY
 *   firebase ext:install firebase/firestore-send-email   (sends the emails queued in `mail`)
 * Deploy:
 *   firebase deploy --only functions,firestore
 *
 *   src/common.js     shared helpers: auth checks, quota, email queue, admin log
 *   src/safety.js     crisis detection (layer 1) and parent alerts
 *   src/ai.js         companion chat, journal reflection, firefly moderation
 *   src/family.js     parent consent, parent trends, weekly digest
 *   src/community.js  firefly energy and reports, admin actions, account deletion
 */
export { companionChat, journalReflect, releaseFirefly } from './src/ai.js';
export {
  requestParentConsent, getConsentRequest, decideParentConsent,
  getChildrenTrends, setParentAlerts, revokeConsent, weeklyParentDigest,
} from './src/family.js';
export {
  energizeFirefly, reportFirefly, adminHideFirefly, adminRestoreFirefly, adminDeleteFirefly,
  setUserDisabled, deleteAccount,
} from './src/community.js';

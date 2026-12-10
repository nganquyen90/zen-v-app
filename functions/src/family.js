/**
 * Parent consent and the parent's weekly view.
 *
 * Flow: the child enters a parent's email → the parent gets a link with a one-time token →
 * the parent accepts on the consent page → AI and community features open for the child.
 * Parents only ever see check-in counts and mood trends, never what the child wrote.
 */
import { randomBytes } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, APP_URL, LIMITS, cleanText, lang, reserveQuota, requireActiveUser, sendMail, today } from './common.js';
import { escapeHtml } from './safety.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function consentEmail(childName, link, l) {
  const name = escapeHtml(childName);
  if (l === 'en') {
    return {
      subject: `Zen-V: ${childName} asks for your permission`,
      html: `<p>Hello,</p>
<p><b>${name}</b> wants to use the AI companion and the anonymous community in <b>Zen-V</b>, an app that helps students relax and manage stress.</p>
<p>What you will be able to see: how many days your child checked in and their weekly mood trend. You will <b>never</b> see what your child writes.</p>
<p><a href="${link}">Review and decide</a></p>
<p>If you do not know this request, just ignore this email.</p>`,
    };
  }
  return {
    subject: `Zen-V: ${childName} xin phép anh/chị`,
    html: `<p>Chào anh/chị,</p>
<p><b>${name}</b> muốn dùng tính năng trò chuyện với AI và cộng đồng ẩn danh trong <b>Zen-V</b> — ứng dụng giúp học sinh thư giãn và giảm căng thẳng.</p>
<p>Anh/chị sẽ xem được: số ngày con check-in và xu hướng cảm xúc theo tuần. Anh/chị sẽ <b>không bao giờ</b> đọc được nội dung con viết.</p>
<p><a href="${link}">Xem và quyết định</a></p>
<p>Nếu anh/chị không biết yêu cầu này, vui lòng bỏ qua email.</p>`,
  };
}

/** Child: send (or re-send) the consent request to a parent's email. */
export const requestParentConsent = onCall(async (request) => {
  const { uid, profile } = await requireActiveUser(request);
  const parentEmail = cleanText(request.data?.parentEmail, 200).toLowerCase();
  if (!EMAIL_RE.test(parentEmail)) throw new HttpsError('invalid-argument', 'invalid-email');
  if (parentEmail === (request.auth.token.email || '').toLowerCase()) {
    throw new HttpsError('invalid-argument', 'same-email');
  }
  await reserveQuota(uid, 'consentEmail');

  // Older pending requests for this child stop working.
  const pending = await db.collection('consents').where('childUid', '==', uid).where('status', '==', 'pending').get();
  await Promise.all(pending.docs.map((d) => d.ref.update({ status: 'replaced' })));

  const token = randomBytes(24).toString('hex');
  const childName = cleanText(profile.name, 80) || 'Con';
  await db.doc(`consents/${token}`).set({
    childUid: uid, childName, parentEmail, status: 'pending', alertsEnabled: false, createdAt: Date.now(),
  });
  await db.doc(`users/${uid}`).set({ parentConsent: 'pending', parentEmail }, { merge: true });

  const l = lang(request.data?.lang);
  const { subject, html } = consentEmail(childName, `${APP_URL.value()}/?consent=${token}`, l);
  await sendMail(parentEmail, subject, html);
  return { ok: true };
});

/** Consent page (no sign-in: the secret token from the email is the proof). */
export const getConsentRequest = onCall(async (request) => {
  const token = request.data?.token;
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) throw new HttpsError('invalid-argument', 'bad-token');
  const snap = await db.doc(`consents/${token}`).get();
  if (!snap.exists) throw new HttpsError('not-found', 'not-found');
  return { childName: snap.get('childName'), status: snap.get('status') };
});

export const decideParentConsent = onCall(async (request) => {
  const token = request.data?.token;
  const accept = request.data?.accept === true;
  const alerts = request.data?.alerts === true;
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) throw new HttpsError('invalid-argument', 'bad-token');
  const ref = db.doc(`consents/${token}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'not-found');
    if (snap.get('status') !== 'pending') throw new HttpsError('failed-precondition', 'already-decided');
    const status = accept ? 'accepted' : 'declined';
    tx.update(ref, { status, alertsEnabled: accept && alerts, decidedAt: Date.now() });
    tx.set(db.doc(`users/${snap.get('childUid')}`), { parentConsent: status }, { merge: true });
    return { status };
  });
});

/** Parent: consents they accepted, matched by their verified sign-in email. */
async function parentConsents(request) {
  const email = (request.auth?.token?.email || '').toLowerCase();
  if (!request.auth || !email) throw new HttpsError('unauthenticated', 'Sign in required.');
  if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'email-not-verified');
  const snap = await db.collection('consents').where('parentEmail', '==', email).where('status', '==', 'accepted').get();
  return snap.docs;
}

/** Mood trend only: per day, number of check-ins and average mood. Never text. */
async function weekTrend(childUid) {
  const since = Date.now() - 7 * 24 * 3600 * 1000;
  const snap = await db.collection(`users/${childUid}/checkins`).where('createdAt', '>=', since).get();
  const days = {};
  for (const d of snap.docs) {
    const date = d.get('date');
    const mood = d.get('mood');
    if (!days[date]) days[date] = { date, count: 0, sum: 0 };
    days[date].count += 1;
    days[date].sum += mood;
  }
  const result = [];
  for (let i = 6; i >= 0; i--) {
    const date = today(new Date(Date.now() - i * 24 * 3600 * 1000));
    const d = days[date];
    result.push({ date, checkins: d?.count || 0, avgMood: d ? Math.round((d.sum / d.count) * 10) / 10 : null });
  }
  return result;
}

export const getChildrenTrends = onCall(async (request) => {
  const consents = await parentConsents(request);
  const children = [];
  for (const c of consents) {
    children.push({
      childUid: c.get('childUid'),
      childName: c.get('childName'),
      alertsEnabled: c.get('alertsEnabled') === true,
      days: await weekTrend(c.get('childUid')),
    });
  }
  return { children };
});

export const setParentAlerts = onCall(async (request) => {
  const consents = await parentConsents(request);
  const c = consents.find((d) => d.get('childUid') === request.data?.childUid);
  if (!c) throw new HttpsError('not-found', 'not-found');
  await c.ref.update({ alertsEnabled: request.data?.enabled === true });
  return { ok: true };
});

export const revokeConsent = onCall(async (request) => {
  const consents = await parentConsents(request);
  const c = consents.find((d) => d.get('childUid') === request.data?.childUid);
  if (!c) throw new HttpsError('not-found', 'not-found');
  await c.ref.update({ status: 'revoked', revokedAt: Date.now() });
  await db.doc(`users/${c.get('childUid')}`).set({ parentConsent: 'revoked' }, { merge: true });
  return { ok: true };
});

/**
 * Every Monday 8:00 (Vietnam): parents who turned alerts on get a gentle note
 * when their child had a hard week (5 or more of 7 days with average mood ≤ 2).
 */
export const weeklyParentDigest = onSchedule({ schedule: '0 8 * * 1', timeZone: 'Asia/Ho_Chi_Minh' }, async () => {
  const snap = await db.collection('consents').where('status', '==', 'accepted').where('alertsEnabled', '==', true).get();
  for (const c of snap.docs) {
    const days = await weekTrend(c.get('childUid'));
    const hardDays = days.filter((d) => d.avgMood != null && d.avgMood <= 2).length;
    if (hardDays < 5) continue;
    const name = escapeHtml(c.get('childName'));
    await sendMail(
      c.get('parentEmail'),
      `Zen-V: tuần vừa rồi ${c.get('childName')} có vẻ mệt`,
      `<p>Chào anh/chị,</p>
<p>Tuần vừa rồi, <b>${name}</b> có ${hardDays}/7 ngày cảm thấy căng thẳng hoặc quá tải.</p>
<p>Một vài cách mở lời nhẹ nhàng: "Dạo này con thấy việc học thế nào?", "Có chuyện gì làm con mệt không, kể bố/mẹ nghe nhé?". Hãy lắng nghe trước, góp ý sau.</p>
<p><a href="${APP_URL.value()}">Xem xu hướng trong Zen-V</a></p>`,
    );
  }
});

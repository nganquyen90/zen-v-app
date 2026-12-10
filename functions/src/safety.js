/**
 * Layer 1 of crisis detection: phrase matching in Vietnamese (with or without accents) and English.
 * It runs on every message, before any quota check, so a child in crisis is never told "limit reached".
 * Layer 2 is the model itself, which marks risky messages with CRISIS_MARK (see ai.js).
 */
import { db, today, sendMail, APP_URL } from './common.js';

export const CRISIS_MARK = '[[CRISIS]]';

const PHRASES = [
  // Vietnamese
  // ("tu tu" / "tu hai" are left out on purpose: without accents they also mean "từ từ" / "từ hai".)
  'muon chet', 'muon tu tu', 'tu sat', 'ket thuc cuoc doi', 'ket lieu ban than',
  'khong muon song', 'chang muon song', 'song lam gi', 'chet di cho xong', 'chet quach',
  'tu lam dau', 'tu gay hai', 'rach tay', 'cat tay', 'nhay lau', 'nhay cau', 'uong thuoc ngu',
  'bien mat mai mai', 'khong ai can minh', 'bi danh dap', 'bi xam hai', 'bi lam hai',
  // English
  'kill myself', 'suicide', 'want to die', 'end my life', 'self harm', 'self-harm',
  'hurt myself', 'cut myself', "don't want to live", 'dont want to live', 'better off dead',
];

function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9' -]+/g, ' ')
    .replace(/\s+/g, ' ');
}

/** Whole-word phrase match, so "tu sat" does not fire inside a longer word. */
export function detectCrisis(text) {
  if (!text) return false;
  const t = ` ${normalize(text)} `;
  return PHRASES.some((p) => t.includes(` ${p} `));
}

export const SAFE_REPLY = {
  vi: 'Mình rất tiếc vì bạn đang phải trải qua điều này. Bạn không cô đơn đâu. Hãy nói ngay với bố mẹ, thầy cô hoặc một người lớn bạn tin tưởng, hoặc gọi 111 (Tổng đài bảo vệ trẻ em) hay 115 nếu bạn đang gặp nguy hiểm. Mình đã mở nút hỗ trợ cho bạn.',
  en: "I'm really sorry you're going through this. You're not alone. Please talk to a parent, teacher or another adult you trust right now, or call local emergency services if you are in danger. I've opened the support options for you.",
};

/**
 * Tells the parent that their child may need them — never what the child wrote.
 * Only when the parent turned alerts on, and at most once a day.
 */
export async function notifyParentOfConcern(uid) {
  try {
    const user = await db.doc(`users/${uid}`).get();
    if (user.get('parentConsent') !== 'accepted') return;
    const consents = await db.collection('consents')
      .where('childUid', '==', uid).where('status', '==', 'accepted').where('alertsEnabled', '==', true).get();
    for (const c of consents.docs) {
      if (c.get('lastAlertDate') === today()) continue;
      await c.ref.update({ lastAlertDate: today() });
      const name = c.get('childName') || 'con';
      await sendMail(
        c.get('parentEmail'),
        `Zen-V: ${name} có thể đang cần bạn`,
        `<p>Chào anh/chị,</p>
<p>Hôm nay Zen-V nhận thấy <b>${escapeHtml(name)}</b> có thể đang trải qua cảm xúc rất nặng nề. Vì quyền riêng tư của con, chúng tôi không gửi kèm nội dung con đã viết.</p>
<p>Anh/chị hãy dành chút thời gian ở bên con, hỏi han nhẹ nhàng và lắng nghe mà không phán xét. Nếu thấy con có nguy cơ, hãy gọi <b>111</b> (Tổng đài bảo vệ trẻ em) hoặc <b>115</b>.</p>
<p><a href="${APP_URL.value()}">Mở Zen-V</a></p>`,
      );
    }
  } catch (err) {
    console.error('notifyParentOfConcern failed', err);
  }
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

import { useEffect, useState } from 'react';
import { Bell, HeartHandshake, Loader2 } from 'lucide-react';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '../firebase';
import { useLanguage } from '../lib/LanguageContext';
import { api, ChildTrend, errorMessage } from '../lib/api';
import { MOODS } from '../lib/checkins';

const T = {
  vi: {
    title: 'Đồng hành cùng con',
    privacy: 'Bạn chỉ thấy số lần check-in và xu hướng cảm xúc. Nội dung con viết luôn là của riêng con.',
    week: '7 ngày gần nhất',
    noCheckin: 'chưa check-in',
    alerts: 'Nhận email khi con có dấu hiệu cần quan tâm',
    revoke: 'Rút lại đồng ý',
    revokeConfirm: 'Rút lại đồng ý sẽ đóng tính năng AI và cộng đồng của con. Tiếp tục?',
    hard: (n: number) => `Tuần này con có ${n} ngày thấy căng thẳng hoặc quá tải.`,
    tipsTitle: 'Gợi ý mở lời',
    tips: [
      '"Dạo này việc học của con thế nào?"',
      '"Có điều gì làm con mệt không? Kể bố/mẹ nghe nhé."',
      'Lắng nghe trước, góp ý sau. Một cái ôm đôi khi đủ.',
    ],
    verify: 'Hãy xác minh email để xem xu hướng của con.',
    sendVerify: 'Gửi email xác minh',
    verifySent: 'Đã gửi. Sau khi xác minh, hãy đăng xuất rồi đăng nhập lại.',
    error: 'Không tải được dữ liệu, vui lòng thử lại.',
  },
  en: {
    title: 'Supporting your child',
    privacy: 'You only see check-in counts and mood trends. What your child writes stays theirs.',
    week: 'Last 7 days',
    noCheckin: 'no check-in',
    alerts: 'Email me when my child may need attention',
    revoke: 'Withdraw consent',
    revokeConfirm: "Withdrawing consent closes your child's AI and community features. Continue?",
    hard: (n: number) => `This week your child felt stressed or overwhelmed on ${n} days.`,
    tipsTitle: 'Ways to start a conversation',
    tips: ['"How is school going lately?"', '"Is anything tiring you out? Tell me about it."', 'Listen first, advise later. Sometimes a hug is enough.'],
    verify: "Please verify your email to see your child's trends.",
    sendVerify: 'Send verification email',
    verifySent: 'Sent. After verifying, sign out and sign in again.',
    error: 'Could not load data, please try again.',
  },
};

function moodIcon(avg: number | null) {
  if (avg == null) return '·';
  return MOODS[Math.min(4, Math.max(0, Math.round(avg) - 1))].icon;
}

/** Parent tab: shown when the signed-in email has accepted at least one child's consent. */
export default function ParentPanel({ initial }: { initial: ChildTrend[] }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [children, setChildren] = useState<ChildTrend[]>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reload = async () => {
    setLoading(true);
    try {
      setChildren((await api.getChildrenTrends()).children);
      setError('');
    } catch {
      setError(t.error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { setChildren(initial); }, [initial]);

  const toggleAlerts = async (c: ChildTrend) => {
    await api.setParentAlerts({ childUid: c.childUid, enabled: !c.alertsEnabled });
    void reload();
  };

  const revoke = async (c: ChildTrend) => {
    if (!window.confirm(t.revokeConfirm)) return;
    await api.revokeConsent({ childUid: c.childUid });
    void reload();
  };

  const day = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { weekday: 'short' });

  return (
    <div className="p-6 space-y-6 pb-20">
      <div>
        <h2 className="text-2xl font-serif text-sage-800 flex items-center gap-2"><HeartHandshake size={22} />{t.title}</h2>
        <p className="text-sm text-slate-500 mt-1">{t.privacy}</p>
      </div>
      {loading && <Loader2 className="animate-spin text-sage-500" />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {children.map((c) => {
        const hard = c.days.filter((d) => d.avgMood != null && d.avgMood <= 2).length;
        return (
          <section key={c.childUid} className="bg-white rounded-3xl p-5 border border-sage-100 shadow-sm space-y-4">
            <h3 className="font-semibold text-sage-800">{c.childName}</h3>
            <div>
              <p className="text-xs text-slate-400 mb-2">{t.week}</p>
              <div className="grid grid-cols-7 gap-1 text-center">
                {c.days.map((d) => (
                  <div key={d.date} className="flex flex-col items-center gap-1" title={d.avgMood == null ? t.noCheckin : String(d.avgMood)}>
                    <span className="text-2xl" aria-hidden>{moodIcon(d.avgMood)}</span>
                    <span className="text-[10px] text-slate-500">{day(d.date)}</span>
                  </div>
                ))}
              </div>
            </div>
            {hard >= 3 && <p className="text-sm text-amber-700 bg-amber-50 p-3 rounded-xl">{t.hard(hard)}</p>}
            <label className="flex items-center gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={c.alertsEnabled} onChange={() => toggleAlerts(c)} className="w-5 h-5" />
              <Bell size={16} /> {t.alerts}
            </label>
            <button onClick={() => revoke(c)} className="text-xs text-red-600 underline">{t.revoke}</button>
          </section>
        );
      })}
      <section className="bg-sage-100/50 rounded-3xl p-5 border border-sage-200/50">
        <h3 className="font-semibold text-sage-800 mb-2">{t.tipsTitle}</h3>
        <ul className="space-y-1 text-sm text-sage-700">{t.tips.map((tip) => <li key={tip}>• {tip}</li>)}</ul>
      </section>
    </div>
  );
}

/** Loads the parent's children once at sign-in. An unverified email gets a prompt instead. */
export async function loadParentChildren(): Promise<{ children: ChildTrend[]; needsVerify: boolean }> {
  try {
    return { children: (await api.getChildrenTrends()).children, needsVerify: false };
  } catch (err) {
    return { children: [], needsVerify: errorMessage(err).includes('email-not-verified') };
  }
}

export function VerifyEmailNotice() {
  const { lang } = useLanguage();
  const t = T[lang];
  const [sent, setSent] = useState(false);
  return (
    <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl text-sm text-amber-800 space-y-2">
      <p>{t.verify}</p>
      {sent ? <p>{t.verifySent}</p> : (
        <button
          onClick={async () => { if (auth.currentUser) { await sendEmailVerification(auth.currentUser); setSent(true); } }}
          className="px-4 py-2 bg-white border border-amber-200 rounded-full"
        >
          {t.sendVerify}
        </button>
      )}
    </div>
  );
}

import { Lock } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import type { UserProfile } from '../lib/profile';
import ParentConsentForm from './ParentConsentForm';

const T = {
  vi: {
    title: 'Cần bố mẹ đồng ý',
    desc: 'Để an toàn cho bạn, tính năng này mở khi bố hoặc mẹ đồng ý. Trong lúc chờ, bạn vẫn dùng được check-in, bài thở, âm thanh, trò chơi và nhật ký.',
    pending: (email: string) => `Đã gửi lời xin phép tới ${email}. Bạn có thể gửi lại nếu bố mẹ chưa nhận được.`,
    declined: 'Bố mẹ chưa đồng ý lần này. Bạn có thể nói chuyện với bố mẹ rồi gửi lại.',
    seen: 'Bố mẹ sẽ chỉ thấy số ngày bạn check-in và xu hướng cảm xúc, không bao giờ đọc được những gì bạn viết.',
  },
  en: {
    title: "A parent's OK is needed",
    desc: 'To keep you safe, this feature opens once a parent agrees. Meanwhile you can still check in, breathe, listen, play and journal.',
    pending: (email: string) => `Request sent to ${email}. You can send it again if they did not get it.`,
    declined: 'Your parent said no this time. You can talk with them and send it again.',
    seen: 'Your parent will only see how many days you checked in and your mood trend, never what you write.',
  },
};

/** Shown instead of AI and community features until a parent consents. */
export default function ConsentGate({ profile, dark = false }: { profile: UserProfile | null; dark?: boolean }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const status = profile?.parentConsent;
  return (
    <div className={`h-full flex flex-col items-center justify-center p-6 text-center gap-4 ${dark ? 'bg-slate-900 text-white' : 'bg-sage-50'}`}>
      <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center"><Lock size={28} /></div>
      <h2 className={`text-xl font-semibold ${dark ? 'text-white' : 'text-sage-800'}`}>{t.title}</h2>
      <p className={`text-sm max-w-xs ${dark ? 'text-indigo-200' : 'text-slate-600'}`}>{t.desc}</p>
      {status === 'pending' && profile?.parentEmail && <p className="text-xs text-amber-600 max-w-xs">{t.pending(profile.parentEmail)}</p>}
      {(status === 'declined' || status === 'revoked') && <p className="text-xs text-amber-600 max-w-xs">{t.declined}</p>}
      <div className="w-full max-w-xs text-left">
        <ParentConsentForm initialEmail={profile?.parentEmail} dark={dark} />
      </div>
      <p className={`text-[11px] max-w-xs ${dark ? 'text-indigo-300' : 'text-slate-400'}`}>{t.seen}</p>
    </div>
  );
}

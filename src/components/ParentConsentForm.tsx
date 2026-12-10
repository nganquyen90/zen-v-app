import { useState } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { api, errorCode, errorMessage } from '../lib/api';

const T = {
  vi: {
    label: 'Email của bố hoặc mẹ',
    send: 'Gửi lời xin phép',
    resend: 'Gửi lại',
    sent: 'Đã gửi! Nhờ bố/mẹ mở email và bấm "Xem và quyết định" nhé.',
    invalid: 'Email chưa đúng, bạn kiểm tra lại nhé.',
    same: 'Đây là email của bạn. Hãy nhập email của bố hoặc mẹ.',
    limit: 'Hôm nay bạn đã gửi nhiều lần rồi, thử lại vào ngày mai nhé.',
    error: 'Chưa gửi được, bạn thử lại sau nhé.',
  },
  en: {
    label: "Your parent's email",
    send: 'Ask for permission',
    resend: 'Send again',
    sent: 'Sent! Ask your parent to open the email and tap "Review and decide".',
    invalid: 'That email does not look right, please check it.',
    same: "That is your own email. Please enter a parent's email.",
    limit: 'You have sent this many times today, please try again tomorrow.',
    error: 'Could not send right now, please try again later.',
  },
};

export default function ParentConsentForm({ initialEmail = '', onSent, dark = false }: { initialEmail?: string; onSent?: (email: string) => void; dark?: boolean }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    setSending(true);
    setMessage(null);
    try {
      await api.requestParentConsent({ parentEmail: email.trim(), lang });
      setMessage({ ok: true, text: t.sent });
      onSent?.(email.trim().toLowerCase());
    } catch (err) {
      const msg = errorMessage(err);
      const text = msg.includes('invalid-email') ? t.invalid
        : msg.includes('same-email') ? t.same
        : errorCode(err) === 'resource-exhausted' ? t.limit
        : t.error;
      setMessage({ ok: false, text });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className={`block text-sm font-medium ${dark ? 'text-white' : 'text-slate-700'}`} htmlFor="parent-email">{t.label}</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            id="parent-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sage-400"
          />
        </div>
        <button
          onClick={send}
          disabled={sending || !email.trim()}
          className="px-4 py-2.5 bg-sage-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : initialEmail ? t.resend : t.send}
        </button>
      </div>
      {message && <p className={`text-xs ${message.ok ? 'text-sage-700' : 'text-red-600'}`}>{message.text}</p>}
    </div>
  );
}

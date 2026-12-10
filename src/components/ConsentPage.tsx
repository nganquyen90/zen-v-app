import { useEffect, useState } from 'react';
import { Leaf, Loader2 } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { api } from '../lib/api';

const T = {
  vi: {
    title: (name: string) => `${name} xin phép anh/chị`,
    intro: 'Zen-V là ứng dụng giúp học sinh thư giãn, giảm căng thẳng và điều hoà cảm xúc. Con muốn dùng thêm hai tính năng:',
    f1: 'Trò chuyện với người bạn AI (giới hạn 20 tin/ngày, luôn nhắc con nói chuyện với người lớn khi cần).',
    f2: 'Khu vườn Đom đóm: gửi thông điệp ẩn danh, được AI kiểm duyệt trước khi hiển thị.',
    see: 'Anh/chị sẽ xem được: số ngày con check-in và xu hướng cảm xúc theo tuần. Anh/chị KHÔNG đọc được nội dung con viết.',
    safety: 'Khi phát hiện dấu hiệu nguy cơ, Zen-V luôn hiện ngay số 111 và 115 cho con.',
    alerts: 'Gửi email cho tôi khi con có dấu hiệu cần được quan tâm (không kèm nội dung).',
    accept: 'Tôi đồng ý',
    decline: 'Không đồng ý',
    accepted: 'Cảm ơn anh/chị! Các tính năng đã được mở cho con. Để xem xu hướng của con, hãy đăng nhập Zen-V bằng chính email này.',
    declined: 'Đã ghi nhận. Các tính năng AI và cộng đồng vẫn đóng với con.',
    done: 'Yêu cầu này đã được xử lý trước đó.',
    invalid: 'Liên kết không hợp lệ hoặc đã hết hạn.',
    error: 'Có lỗi xảy ra, vui lòng thử lại.',
    open: 'Mở Zen-V',
  },
  en: {
    title: (name: string) => `${name} asks for your permission`,
    intro: 'Zen-V helps students relax, reduce stress and manage emotions. Your child would like to use two more features:',
    f1: 'Chatting with an AI friend (20 messages a day, always encouraging them to talk to an adult when needed).',
    f2: 'Firefly Garden: anonymous messages, checked by AI before anyone sees them.',
    see: "You will see: how many days your child checked in and their weekly mood trend. You will NOT see what your child writes.",
    safety: 'When risk signs are detected, Zen-V always shows the 111 and 115 hotlines right away.',
    alerts: 'Email me when my child may need attention (no content included).',
    accept: 'I agree',
    decline: 'I do not agree',
    accepted: 'Thank you! The features are now open. To see your child’s trends, sign in to Zen-V with this same email.',
    declined: 'Noted. AI and community features stay closed for your child.',
    done: 'This request was already handled.',
    invalid: 'This link is invalid or has expired.',
    error: 'Something went wrong, please try again.',
    open: 'Open Zen-V',
  },
};

/** Public page opened from the consent email (…/?consent=TOKEN). No sign-in needed. */
export default function ConsentPage({ token }: { token: string }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [state, setState] = useState<'loading' | 'ask' | 'accepted' | 'declined' | 'done' | 'invalid'>('loading');
  const [childName, setChildName] = useState('');
  const [alerts, setAlerts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getConsentRequest({ token })
      .then((r) => { setChildName(r.childName); setState(r.status === 'pending' ? 'ask' : 'done'); })
      .catch(() => setState('invalid'));
  }, [token]);

  const decide = async (accept: boolean) => {
    setBusy(true);
    setError('');
    try {
      await api.decideParentConsent({ token, accept, alerts });
      setState(accept ? 'accepted' : 'declined');
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  };

  const home = () => { window.location.href = window.location.pathname; };

  return (
    <div className="min-h-screen bg-sage-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-sm border border-sage-100 p-6 space-y-4">
        <div className="flex items-center gap-2 text-sage-800 font-semibold"><Leaf size={20} /> Zen-V</div>
        {state === 'loading' && <Loader2 className="animate-spin text-sage-500" />}
        {state === 'invalid' && <p className="text-slate-700">{t.invalid}</p>}
        {state === 'done' && <p className="text-slate-700">{t.done}</p>}
        {state === 'ask' && (
          <>
            <h1 className="text-xl font-semibold text-slate-800">{t.title(childName)}</h1>
            <p className="text-sm text-slate-600">{t.intro}</p>
            <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
              <li>{t.f1}</li>
              <li>{t.f2}</li>
            </ul>
            <p className="text-sm text-slate-700 bg-sage-50 p-3 rounded-xl">{t.see}</p>
            <p className="text-sm text-slate-700">{t.safety}</p>
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} className="mt-1 w-5 h-5" />
              {t.alerts}
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => decide(true)} className="flex-1 py-3 bg-sage-600 text-white rounded-2xl font-medium disabled:opacity-50">{t.accept}</button>
              <button disabled={busy} onClick={() => decide(false)} className="flex-1 py-3 bg-slate-100 text-slate-700 rounded-2xl font-medium disabled:opacity-50">{t.decline}</button>
            </div>
          </>
        )}
        {state === 'accepted' && <p className="text-slate-700">{t.accepted}</p>}
        {state === 'declined' && <p className="text-slate-700">{t.declined}</p>}
        {state !== 'ask' && state !== 'loading' && (
          <button onClick={home} className="px-5 py-2.5 bg-sage-100 text-sage-800 rounded-full text-sm font-medium">{t.open}</button>
        )}
      </div>
    </div>
  );
}

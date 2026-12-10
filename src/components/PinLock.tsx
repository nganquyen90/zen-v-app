import { useState } from 'react';
import { Lock } from 'lucide-react';
import { EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup } from 'firebase/auth';
import { auth } from '../firebase';
import { useLanguage } from '../lib/LanguageContext';
import { checkPin, removePin, setPin } from '../lib/pin';

const T = {
  vi: {
    enter: 'Nhập mã PIN để mở nhật ký',
    create: 'Tạo mã PIN 4 số cho nhật ký',
    confirm: 'Nhập lại mã PIN',
    wrong: 'Mã PIN chưa đúng.',
    mismatch: 'Hai lần nhập chưa khớp, thử lại nhé.',
    forgot: 'Quên mã PIN?',
    password: 'Nhập mật khẩu tài khoản để xoá mã PIN',
    reset: 'Xoá mã PIN',
    google: 'Xác nhận bằng Google',
    badPassword: 'Mật khẩu chưa đúng.',
    cancel: 'Huỷ',
  },
  en: {
    enter: 'Enter your PIN to open the journal',
    create: 'Create a 4-digit journal PIN',
    confirm: 'Enter the PIN again',
    wrong: 'Wrong PIN.',
    mismatch: 'The two PINs do not match, try again.',
    forgot: 'Forgot PIN?',
    password: 'Enter your account password to remove the PIN',
    reset: 'Remove PIN',
    google: 'Confirm with Google',
    badPassword: 'Wrong password.',
    cancel: 'Cancel',
  },
};

function PinInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      aria-label={label}
      className="w-40 text-center tracking-[0.6em] text-2xl px-4 py-3 rounded-2xl border border-sage-200 bg-white"
      autoFocus
    />
  );
}

/** Unlock screen (mode "unlock") or PIN creation (mode "create"). */
export default function PinLock({ uid, mode, onDone, onCancel }: { uid: string; mode: 'unlock' | 'create'; onDone: () => void; onCancel?: () => void }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [pin, setPinValue] = useState('');
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState('');

  const isGoogle = auth.currentUser?.providerData.some((p) => p.providerId === 'google.com');

  const submit = async (value: string) => {
    setPinValue(value);
    if (value.length < 4) return;
    setError('');
    if (mode === 'unlock') {
      if (await checkPin(uid, value)) onDone();
      else { setError(t.wrong); setPinValue(''); }
      return;
    }
    if (first == null) { setFirst(value); setPinValue(''); return; }
    if (first === value) { await setPin(uid, value); onDone(); }
    else { setError(t.mismatch); setFirst(null); setPinValue(''); }
  };

  const resetWithAccount = async () => {
    const user = auth.currentUser;
    if (!user) return;
    try {
      if (isGoogle) await reauthenticateWithPopup(user, new GoogleAuthProvider());
      else await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email || '', password));
      removePin(uid);
      onDone();
    } catch {
      setError(t.badPassword);
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center bg-sage-50">
      <div className="w-14 h-14 rounded-full bg-sage-100 text-sage-600 flex items-center justify-center"><Lock size={24} /></div>
      {!forgot ? (
        <>
          <p className="text-sage-800 font-medium">{mode === 'unlock' ? t.enter : first == null ? t.create : t.confirm}</p>
          <PinInput value={pin} onChange={submit} label={t.enter} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          {mode === 'unlock' && <button onClick={() => { setForgot(true); setError(''); }} className="text-sm text-slate-500 underline">{t.forgot}</button>}
          {onCancel && <button onClick={onCancel} className="text-sm text-slate-500">{t.cancel}</button>}
        </>
      ) : (
        <>
          {isGoogle ? (
            <button onClick={resetWithAccount} className="px-5 py-3 bg-white border border-slate-200 rounded-2xl text-sm">{t.google}</button>
          ) : (
            <>
              <p className="text-sm text-slate-600">{t.password}</p>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-64 px-4 py-3 rounded-2xl border border-slate-200" />
              <button onClick={resetWithAccount} disabled={!password} className="px-5 py-3 bg-sage-600 text-white rounded-2xl text-sm disabled:opacity-50">{t.reset}</button>
            </>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button onClick={() => setForgot(false)} className="text-sm text-slate-500">{t.cancel}</button>
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Bell, ExternalLink, HeartHandshake, LogOut, ShieldAlert, Trash2, X } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useLanguage } from '../lib/LanguageContext';
import { getReminder, remindersSupported, setReminder } from '../lib/reminders';
import { needsConsent, UserProfile } from '../lib/profile';
import ParentConsentForm from './ParentConsentForm';
import { loadParentChildren, VerifyEmailNotice } from './ParentPanel';

const T = {
  vi: {
    settings: 'Cài đặt',
    emergencyNumber: 'Số điện thoại người thân',
    emergencyNumberPlaceholder: 'Nhập số điện thoại...',
    invalidNumber: 'Số điện thoại không hợp lệ.',
    saveError: 'Đã xảy ra lỗi khi lưu, bạn thử lại nhé.',
    save: 'Lưu',
    reminder: 'Nhắc check-in mỗi ngày',
    reminderAt: 'Lúc',
    reminderWeb: 'Nhắc nhở chỉ có trên ứng dụng điện thoại.',
    reminderDenied: 'Bạn chưa cho phép thông báo. Hãy bật trong cài đặt của điện thoại.',
    parentTitle: 'Bố mẹ của bạn',
    parentAccepted: (e: string) => `Bố/mẹ (${e}) đã đồng ý.`,
    parentSees: 'Bố mẹ chỉ thấy: số ngày bạn check-in và xu hướng cảm xúc theo tuần. Bố mẹ không đọc được nhật ký, tin nhắn hay đom đóm của bạn.',
    forParents: 'Dành cho phụ huynh',
    forParentsDesc: 'Nếu bạn là phụ huynh đã đồng ý cho con, bấm để xem xu hướng của con.',
    checkParent: 'Xem xu hướng của con',
    noChildren: 'Chưa có con nào gắn với email này. Hãy đăng nhập bằng đúng email đã nhận lời xin phép.',
    privacyPolicy: 'Chính sách bảo mật',
    signOut: 'Đăng xuất',
    deleteAccount: 'Xóa tài khoản',
  },
  en: {
    settings: 'Settings',
    emergencyNumber: 'Trusted contact number',
    emergencyNumberPlaceholder: 'Enter phone number...',
    invalidNumber: 'Invalid phone number.',
    saveError: 'Could not save, please try again.',
    save: 'Save',
    reminder: 'Daily check-in reminder',
    reminderAt: 'At',
    reminderWeb: 'Reminders are available in the phone app only.',
    reminderDenied: 'Notifications are not allowed. Please enable them in your phone settings.',
    parentTitle: 'Your parent',
    parentAccepted: (e: string) => `Your parent (${e}) agreed.`,
    parentSees: 'Your parent only sees how many days you checked in and your weekly mood trend. They cannot read your journal, chats or fireflies.',
    forParents: 'For parents',
    forParentsDesc: "If you are a parent who gave consent, tap to see your child's trends.",
    checkParent: "See my child's trends",
    noChildren: 'No child is linked to this email yet. Sign in with the exact email that received the request.',
    privacyPolicy: 'Privacy Policy',
    signOut: 'Sign Out',
    deleteAccount: 'Delete Account',
  },
};

export default function SettingsSheet({
  uid, profile, onProfileChange, onClose, onSignOut, onDeleteAccount, onOpenParent,
}: {
  uid: string;
  profile: UserProfile | null;
  onProfileChange: (patch: Partial<UserProfile>) => void;
  onClose: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onOpenParent: (children: Awaited<ReturnType<typeof loadParentChildren>>['children']) => void;
}) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [number, setNumber] = useState(profile?.emergencyNumber || '');
  const [saving, setSaving] = useState(false);
  const [reminder, setReminderState] = useState(getReminder());
  const [reminderMsg, setReminderMsg] = useState('');
  const [parentCheck, setParentCheck] = useState<'idle' | 'loading' | 'verify' | 'none'>('idle');

  useEffect(() => { setNumber(profile?.emergencyNumber || ''); }, [profile?.emergencyNumber]);

  const saveNumber = async () => {
    const value = number.trim();
    if (!/^[0-9+ ()-]{0,20}$/.test(value)) { alert(t.invalidNumber); return; }
    setSaving(true);
    try {
      await setDoc(doc(db, 'users', uid), { emergencyNumber: value }, { merge: true });
      onProfileChange({ emergencyNumber: value });
    } catch (err) {
      console.error('Error saving emergency number:', err);
      alert(t.saveError);
    } finally {
      setSaving(false);
    }
  };

  const updateReminder = async (next: typeof reminder) => {
    setReminderState(next);
    setReminderMsg('');
    const ok = await setReminder(next, lang).catch(() => false);
    if (!ok) { setReminderState({ ...next, enabled: false }); setReminderMsg(t.reminderDenied); }
  };

  const checkParent = async () => {
    setParentCheck('loading');
    const r = await loadParentChildren();
    if (r.needsVerify) setParentCheck('verify');
    else if (r.children.length === 0) setParentCheck('none');
    else { setParentCheck('idle'); onOpenParent(r.children); }
  };

  const isChild = needsConsent(profile);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        className="w-full max-w-md max-h-[90%] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t.settings}
      >
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-semibold text-sage-800">{t.settings}</h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 rounded-full" aria-label="close"><X size={20} /></button>
        </div>

        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
            <label className="block text-sm font-medium text-slate-700 mb-2" htmlFor="emergency">{t.emergencyNumber}</label>
            <div className="flex gap-2">
              <input
                id="emergency"
                type="tel"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder={t.emergencyNumberPlaceholder}
                className="flex-1 px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sage-400"
              />
              <button onClick={saveNumber} disabled={saving} className="px-4 py-2 bg-sage-600 text-white rounded-xl font-medium disabled:opacity-50">
                {saving ? '...' : t.save}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700 flex items-center gap-2"><Bell size={16} />{t.reminder}</span>
              <input
                type="checkbox"
                className="w-5 h-5"
                disabled={!remindersSupported()}
                checked={reminder.enabled}
                onChange={(e) => updateReminder({ ...reminder, enabled: e.target.checked })}
                aria-label={t.reminder}
              />
            </div>
            {remindersSupported() ? (
              <div className="flex items-center gap-2 mt-2 text-sm text-slate-600">
                {t.reminderAt}
                <input
                  type="time"
                  value={reminder.time}
                  onChange={(e) => updateReminder({ ...reminder, time: e.target.value })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
            ) : <p className="text-xs text-slate-400 mt-1">{t.reminderWeb}</p>}
            {reminderMsg && <p className="text-xs text-red-600 mt-1">{reminderMsg}</p>}
          </div>

          {isChild && (
            <div className="p-4 rounded-2xl bg-sage-50 border border-sage-100 space-y-3">
              <p className="text-sm font-medium text-slate-700 flex items-center gap-2"><HeartHandshake size={16} />{t.parentTitle}</p>
              {profile?.parentConsent === 'accepted' && profile.parentEmail
                ? <p className="text-sm text-sage-700">{t.parentAccepted(profile.parentEmail)}</p>
                : <ParentConsentForm initialEmail={profile?.parentEmail} onSent={(e) => onProfileChange({ parentEmail: e, parentConsent: 'pending' })} />}
              <p className="text-xs text-slate-500">{t.parentSees}</p>
            </div>
          )}

          {!isChild && (
            <div className="p-4 rounded-2xl bg-sage-50 border border-sage-100 space-y-2">
              <p className="text-sm font-medium text-slate-700 flex items-center gap-2"><HeartHandshake size={16} />{t.forParents}</p>
              <p className="text-xs text-slate-500">{t.forParentsDesc}</p>
              <button onClick={checkParent} disabled={parentCheck === 'loading'} className="px-4 py-2 bg-white border border-sage-200 rounded-full text-sm text-sage-800">
                {parentCheck === 'loading' ? '...' : t.checkParent}
              </button>
              {parentCheck === 'verify' && <VerifyEmailNotice />}
              {parentCheck === 'none' && <p className="text-xs text-slate-500">{t.noChildren}</p>}
            </div>
          )}

          <a
            href="https://sites.google.com/view/zen-vpolicy/home-page"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between w-full p-4 rounded-2xl bg-slate-50 hover:bg-slate-100 text-left"
          >
            <span className="flex items-center gap-3 text-slate-700 font-medium"><ShieldAlert size={20} className="text-softblue-500" />{t.privacyPolicy}</span>
            <ExternalLink size={16} className="text-slate-400" />
          </a>

          <button onClick={onSignOut} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-slate-50 hover:bg-slate-100 text-left text-slate-700 font-medium">
            <LogOut size={20} className="text-slate-500" />{t.signOut}
          </button>

          <div className="pt-4 mt-4 border-t border-slate-100">
            <button onClick={onDeleteAccount} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 hover:bg-red-100 text-left text-red-600 font-medium">
              <Trash2 size={20} />{t.deleteAccount}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

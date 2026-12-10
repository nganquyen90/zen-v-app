import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wind, MessageCircleHeart, Sprout, ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { CONSENT_AGE } from '../lib/profile';
import ParentConsentForm from './ParentConsentForm';

const TRANSLATIONS = {
  vi: {
    skip: 'Bỏ qua',
    next: 'Tiếp tục',
    start: 'Bắt đầu',
    later: 'Để sau',
    steps: [
      { title: 'Không gian của riêng bạn', desc: 'Mỗi ngày chỉ cần 2 phút: cho Zen-V biết bạn thấy thế nào, thở cùng mình một chút, rồi quay lại việc học nhẹ nhõm hơn.', icon: Wind, color: 'text-softblue-500', bg: 'bg-softblue-100' },
      { title: 'Lắng nghe & viết ra', desc: 'Viết nhật ký hoặc trò chuyện với người bạn AI không phán xét. Những gì bạn viết là của riêng bạn.', icon: MessageCircleHeart, color: 'text-sage-600', bg: 'bg-sage-100' },
      { title: 'Khu vườn lớn lên cùng bạn', desc: 'Mỗi ngày chăm sóc bản thân, cây của bạn lớn thêm. Lỡ một ngày cũng không sao, cây không bao giờ héo.', icon: Sprout, color: 'text-amber-500', bg: 'bg-amber-100' },
    ],
    profileTitle: 'Làm quen một chút nhé',
    nickname: 'Bạn muốn Zen-V gọi bạn là gì?',
    nicknamePlaceholder: 'Tên gọi thân mật',
    birthYear: 'Bạn sinh năm nào?',
    birthYearNote: 'Năm sinh giúp Zen-V giữ an toàn cho bạn và không đổi được sau này.',
    choose: 'Chọn năm',
    parentTitle: 'Xin phép bố mẹ',
    parentDesc: 'Để dùng trò chuyện AI và cộng đồng, bạn cần bố hoặc mẹ đồng ý. Check-in, bài thở, âm thanh, trò chơi và nhật ký thì dùng được ngay.',
    parentSees: 'Bố mẹ chỉ thấy số ngày bạn check-in và xu hướng cảm xúc, không bao giờ đọc được những gì bạn viết.',
  },
  en: {
    skip: 'Skip',
    next: 'Next',
    start: 'Get started',
    later: 'Later',
    steps: [
      { title: 'Your own space', desc: 'Just 2 minutes a day: tell Zen-V how you feel, breathe with us for a moment, then go back to studying lighter.', icon: Wind, color: 'text-softblue-500', bg: 'bg-softblue-100' },
      { title: 'Listen & write it down', desc: 'Journal or chat with a non-judgmental AI friend. What you write stays yours.', icon: MessageCircleHeart, color: 'text-sage-600', bg: 'bg-sage-100' },
      { title: 'A garden that grows with you', desc: 'Every day you take care of yourself, your plant grows. Missing a day is fine: it never wilts.', icon: Sprout, color: 'text-amber-500', bg: 'bg-amber-100' },
    ],
    profileTitle: "Let's get to know you",
    nickname: 'What should Zen-V call you?',
    nicknamePlaceholder: 'Nickname',
    birthYear: 'What year were you born?',
    birthYearNote: 'Your birth year helps Zen-V keep you safe and cannot be changed later.',
    choose: 'Choose a year',
    parentTitle: "Ask your parent's permission",
    parentDesc: 'To use AI chat and the community, a parent needs to agree. Check-in, breathing, sounds, games and journal work right away.',
    parentSees: 'Your parent only sees how many days you checked in and your mood trend, never what you write.',
  },
};

type Stage = 'slides' | 'profile' | 'parent';

/**
 * First-run flow, stored per account (users/{uid}.onboardingDone), not per device.
 * Asks for a nickname and birth year; children under CONSENT_AGE are offered the parent request.
 */
export default function Onboarding({
  initialName = '', hasBirthYear, onSaveProfile, onDone,
}: {
  initialName?: string;
  hasBirthYear: boolean;
  /** Saves nickname / birth year to the profile. Runs before the parent request, which uses the name. */
  onSaveProfile: (profile: { name?: string; birthYear?: number }) => Promise<void>;
  onDone: () => void;
}) {
  const { lang } = useLanguage();
  const t = TRANSLATIONS[lang];
  const [stage, setStage] = useState<Stage>('slides');
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName);
  const [birthYear, setBirthYear] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 30 }, (_, i) => thisYear - 6 - i);

  const finishSlides = async () => {
    if (!hasBirthYear) { setStage('profile'); return; }
    await onSaveProfile({});
    onDone();
  };

  const finishProfile = async () => {
    if (birthYear === '') return;
    setSaving(true);
    try {
      await onSaveProfile({ name: name.trim() || undefined, birthYear });
    } finally {
      setSaving(false);
    }
    if (thisYear - birthYear < CONSENT_AGE) setStage('parent');
    else onDone();
  };

  const CurrentIcon = t.steps[step].icon;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-sage-50 font-sans w-full max-w-md mx-auto shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {stage === 'slides' && (
        <>
          <div className="flex justify-end p-6">
            <button onClick={finishSlides} className="text-sm font-medium text-slate-400 hover:text-slate-600">{t.skip}</button>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: -20 }}
                transition={{ duration: 0.3 }}
                className="flex flex-col items-center"
              >
                <div className={`w-32 h-32 rounded-full flex items-center justify-center mb-8 ${t.steps[step].bg}`}>
                  <CurrentIcon size={48} className={t.steps[step].color} />
                </div>
                <h2 className="text-2xl font-serif text-sage-800 mb-4">{t.steps[step].title}</h2>
                <p className="text-sage-600 leading-relaxed max-w-[280px]">{t.steps[step].desc}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="p-8 pb-12">
            <div className="flex justify-center gap-2 mb-8">
              {t.steps.map((_, idx) => (
                <div key={idx} className={`h-1.5 rounded-full transition-all duration-300 ${idx === step ? 'w-6 bg-sage-600' : 'w-1.5 bg-sage-200'}`} />
              ))}
            </div>
            <button
              onClick={() => (step < t.steps.length - 1 ? setStep(step + 1) : finishSlides())}
              className="w-full py-4 bg-sage-600 text-white rounded-2xl font-medium flex items-center justify-center gap-2"
            >
              {t.next} <ArrowRight size={18} />
            </button>
          </div>
        </>
      )}

      {stage === 'profile' && (
        <div className="flex-1 flex flex-col p-8 gap-6 justify-center">
          <h2 className="text-2xl font-serif text-sage-800">{t.profileTitle}</h2>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2" htmlFor="nick">{t.nickname}</label>
            <input
              id="nick"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.nicknamePlaceholder}
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-white"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2" htmlFor="year">{t.birthYear}</label>
            <select
              id="year"
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value ? Number(e.target.value) : '')}
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-white"
            >
              <option value="">{t.choose}</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <p className="text-xs text-slate-400 mt-2">{t.birthYearNote}</p>
          </div>
          <button
            onClick={finishProfile}
            disabled={birthYear === '' || saving}
            className="w-full py-4 bg-sage-600 text-white rounded-2xl font-medium flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {t.next} <ArrowRight size={18} />
          </button>
        </div>
      )}

      {stage === 'parent' && (
        <div className="flex-1 flex flex-col p-8 gap-5 justify-center">
          <div className="w-16 h-16 rounded-full bg-sage-100 text-sage-600 flex items-center justify-center"><ShieldCheck size={30} /></div>
          <h2 className="text-2xl font-serif text-sage-800">{t.parentTitle}</h2>
          <p className="text-sm text-slate-600">{t.parentDesc}</p>
          <ParentConsentForm />
          <p className="text-xs text-slate-400">{t.parentSees}</p>
          <button onClick={onDone} className="w-full py-4 bg-sage-600 text-white rounded-2xl font-medium flex items-center justify-center gap-2">
            {t.start} <Check size={18} />
          </button>
        </div>
      )}
    </div>
  );
}

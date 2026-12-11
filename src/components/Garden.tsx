import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useLanguage } from '../lib/LanguageContext';
import { GARDEN_STAGES, countActiveDays, gardenStage } from '../lib/checkins';

const T = {
  vi: {
    title: 'Khu vườn của bạn',
    days: (n: number) => `${n} ngày chăm sóc bản thân`,
    next: (n: number, name: string) => `Còn ${n} ngày nữa để thành "${name}"`,
    max: 'Cây của bạn đã nở hoa. Cảm ơn bạn đã luôn chăm sóc mình! 🌸',
    rule: 'Mỗi ngày check-in, thư giãn hoặc viết nhật ký, cây lớn thêm. Lỡ ngày cũng không sao, cây không bao giờ héo.',
  },
  en: {
    title: 'Your garden',
    days: (n: number) => `${n} days of self-care`,
    next: (n: number, name: string) => `${n} more days to become a "${name}"`,
    max: 'Your tree is blooming. Thank you for taking care of yourself! 🌸',
    rule: 'Each day you check in, relax or journal, your plant grows. Missing a day is fine: it never wilts.',
  },
};

/** Habit garden (replaces the unfinished Ecosystem screen). Growth only goes up. */
export default function Garden({ compact = false, refreshKey = 0 }: { compact?: boolean; refreshKey?: number }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [days, setDays] = useState<number | null>(null);

  useEffect(() => {
    const load = () => {
      countActiveDays().then(setDays).catch(() => setDays(0));
    };
    load();
    window.addEventListener('zenv-checkins-updated', load);
    return () => window.removeEventListener('zenv-checkins-updated', load);
  }, [refreshKey]);

  const d = days ?? 0;
  const { index, stage, next, daysToNext } = gardenStage(d);

  if (compact) {
    return (
      <div className="flex items-center gap-4">
        <span className="text-5xl" aria-hidden>{stage.icon}</span>
        <div>
          <p className="font-semibold text-sage-800">{t.title}: {stage[lang]}</p>
          <p className="text-xs text-slate-500">{days == null ? '…' : next ? t.next(daysToNext, next[lang]) : t.max}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center text-center gap-4">
      <h2 className="text-2xl font-serif text-sage-800">{t.title}</h2>
      <motion.div
        key={index}
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', bounce: 0.5 }}
        className="w-44 h-44 rounded-full bg-white shadow-inner border-4 border-sage-100 flex items-center justify-center text-7xl"
        aria-label={stage[lang]}
      >
        {stage.icon}
      </motion.div>
      <p className="font-medium text-sage-700">{stage[lang]} · {days == null ? '…' : t.days(d)}</p>
      <div className="flex gap-2" aria-hidden>
        {GARDEN_STAGES.map((s, i) => (
          <span key={s.minDays} className={`text-xl ${i <= index ? '' : 'opacity-25 grayscale'}`}>{s.icon}</span>
        ))}
      </div>
      <p className="text-sm text-slate-500">{next ? t.next(daysToNext, next[lang]) : t.max}</p>
      <p className="text-xs text-slate-400 max-w-xs">{t.rule}</p>
    </div>
  );
}

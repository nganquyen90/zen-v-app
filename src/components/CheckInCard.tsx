import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Wind, Headphones, PenLine } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { CHECKIN_TAGS, MOODS, Mood, markActiveDay, saveAfterMood, saveCheckIn } from '../lib/checkins';
import { ambient } from '../lib/ambient';
import Breathing from './Breathing';
import type { Tab } from '../lib/CrisisContext';

const T = {
  vi: {
    question: 'Hôm nay bạn thấy thế nào?',
    why: 'Điều gì ảnh hưởng đến bạn? (tuỳ chọn, tối đa 3)',
    save: 'Lưu',
    low: 'Cảm ơn bạn đã chia sẻ. Thở cùng mình 30 giây nhé?',
    mid: 'Một chút thư giãn sẽ giúp bạn nạp lại năng lượng.',
    high: 'Tuyệt quá! Ghi lại một điều bạn thấy biết ơn hôm nay?',
    breathe: 'Thở 30 giây',
    listen: 'Nghe mưa 3 phút',
    write: 'Viết nhật ký',
    later: 'Để sau',
    after: 'Giờ bạn thấy thế nào?',
    thanks: 'Cảm ơn bạn! Khu vườn của bạn vừa lớn thêm một chút 🌱',
    again: 'Check-in lại',
  },
  en: {
    question: 'How are you feeling today?',
    why: "What's affecting you? (optional, up to 3)",
    save: 'Save',
    low: 'Thanks for sharing. Breathe with me for 30 seconds?',
    mid: 'A little relaxation will help you recharge.',
    high: 'Wonderful! Note one thing you are grateful for today?',
    breathe: 'Breathe 30s',
    listen: 'Rain for 3 min',
    write: 'Write in journal',
    later: 'Later',
    after: 'How do you feel now?',
    thanks: 'Thank you! Your garden just grew a little 🌱',
    again: 'Check in again',
  },
};

type Step = 'mood' | 'tags' | 'suggest' | 'breathing' | 'after' | 'done';

export default function CheckInCard({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [step, setStep] = useState<Step>('mood');
  const [mood, setMood] = useState<Mood | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [checkInId, setCheckInId] = useState<string | null>(null);

  const toggleTag = (tag: string) =>
    setTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : prev.length < 3 ? [...prev, tag] : prev));

  const save = () => {
    if (!mood) return;
    setCheckInId(saveCheckIn(mood, tags));
    setStep('suggest');
  };

  const finishRelax = () => {
    markActiveDay('relax');
    setStep('after');
  };

  const reset = () => {
    setStep('mood');
    setMood(null);
    setTags([]);
    setCheckInId(null);
  };

  const suggestion = mood == null ? '' : mood <= 2 ? t.low : mood === 3 ? t.mid : t.high;

  return (
    <section className="bg-white rounded-3xl p-6 shadow-sm border border-sage-100" aria-live="polite">
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
          {(step === 'mood' || step === 'tags') && (
            <>
              <h3 className="font-semibold text-sage-800 mb-4">{t.question}</h3>
              <div className="flex justify-between gap-1">
                {MOODS.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => { setMood(m.value); setStep('tags'); }}
                    aria-pressed={mood === m.value}
                    className={`flex flex-col items-center gap-1 p-2 rounded-2xl border min-w-[56px] min-h-[56px] transition-all ${mood === m.value ? `${m.color} scale-105` : 'border-transparent hover:bg-slate-50'}`}
                  >
                    <span className="text-3xl" aria-hidden>{m.icon}</span>
                    <span className="text-[10px] font-medium text-slate-600">{m[lang]}</span>
                  </button>
                ))}
              </div>
              {step === 'tags' && (
                <div className="mt-5">
                  <p className="text-xs text-slate-500 mb-2">{t.why}</p>
                  <div className="flex flex-wrap gap-2">
                    {CHECKIN_TAGS[lang].map((tag) => (
                      <button
                        key={tag}
                        onClick={() => toggleTag(tag)}
                        aria-pressed={tags.includes(tag)}
                        className={`px-3 py-2 rounded-full text-xs border transition-colors ${tags.includes(tag) ? 'bg-sage-600 text-white border-sage-600' : 'bg-sage-50 text-sage-700 border-sage-200'}`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <button onClick={save} className="mt-4 w-full py-3 bg-sage-600 text-white rounded-2xl font-medium flex items-center justify-center gap-2">
                    <Check size={18} /> {t.save}
                  </button>
                </div>
              )}
            </>
          )}

          {step === 'suggest' && mood != null && (
            <div>
              <p className="text-sage-800 font-medium mb-4">{suggestion}</p>
              <div className="flex flex-col gap-2">
                {mood <= 3 && (
                  <button onClick={() => setStep('breathing')} className="flex items-center gap-3 p-3 rounded-2xl bg-softblue-100 text-softblue-700 font-medium">
                    <Wind size={18} /> {t.breathe}
                  </button>
                )}
                {mood <= 3 && (
                  <button
                    onClick={() => { ambient.play('rain'); ambient.setSleepTimer(3); finishRelax(); }}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-slate-100 text-slate-700 font-medium"
                  >
                    <Headphones size={18} /> {t.listen}
                  </button>
                )}
                {mood >= 4 && (
                  <button onClick={() => { setStep('done'); onNavigate('journal'); }} className="flex items-center gap-3 p-3 rounded-2xl bg-sage-100 text-sage-700 font-medium">
                    <PenLine size={18} /> {t.write}
                  </button>
                )}
                <button onClick={() => setStep('done')} className="p-2 text-sm text-slate-500">{t.later}</button>
              </div>
            </div>
          )}

          {step === 'breathing' && (
            <Breathing pattern="box" rounds={2} onDone={finishRelax} onStop={() => setStep('suggest')} />
          )}

          {step === 'after' && (
            <div>
              <h3 className="font-semibold text-sage-800 mb-4">{t.after}</h3>
              <div className="flex justify-between gap-1">
                {MOODS.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => { if (checkInId) saveAfterMood(checkInId, m.value); setStep('done'); }}
                    className="flex flex-col items-center gap-1 p-2 rounded-2xl min-w-[56px] min-h-[56px] hover:bg-slate-50"
                  >
                    <span className="text-3xl" aria-hidden>{m.icon}</span>
                    <span className="text-[10px] font-medium text-slate-600">{m[lang]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="text-center">
              <p className="text-sage-700 font-medium">{t.thanks}</p>
              <button onClick={reset} className="mt-3 text-sm text-slate-500 underline">{t.again}</button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useLanguage } from '../lib/LanguageContext';

/**
 * Guided breathing with a circle that grows and shrinks, and a visible count.
 * Patterns: "box" 4-4-4-4 (2 rounds = 32 s) for a quick reset, "sleep" 4-7-8 for bedtime.
 * All timers are cleaned up when the component goes away.
 */
type Phase = 'inhale' | 'hold' | 'exhale' | 'rest';
const PATTERNS: Record<'box' | 'sleep', { phase: Phase; seconds: number }[]> = {
  box: [
    { phase: 'inhale', seconds: 4 },
    { phase: 'hold', seconds: 4 },
    { phase: 'exhale', seconds: 4 },
    { phase: 'rest', seconds: 4 },
  ],
  sleep: [
    { phase: 'inhale', seconds: 4 },
    { phase: 'hold', seconds: 7 },
    { phase: 'exhale', seconds: 8 },
  ],
};

const LABELS = {
  vi: { inhale: 'Hít vào', hold: 'Giữ hơi', exhale: 'Thở ra', rest: 'Nghỉ', round: 'Vòng', stop: 'Dừng' },
  en: { inhale: 'Breathe in', hold: 'Hold', exhale: 'Breathe out', rest: 'Rest', round: 'Round', stop: 'Stop' },
};

export default function Breathing({
  pattern = 'box',
  rounds = 2,
  dark = false,
  onDone,
  onStop,
}: {
  pattern?: 'box' | 'sleep';
  rounds?: number;
  dark?: boolean;
  onDone: () => void;
  onStop: () => void;
}) {
  const { lang } = useLanguage();
  const t = LABELS[lang];
  const steps = PATTERNS[pattern];
  const [state, setState] = useState({ stepIndex: 0, round: 1, count: steps[0].seconds, done: false });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const id = window.setInterval(() => {
      // One pure update per tick (safe under React StrictMode).
      setState((s) => {
        if (s.done) return s;
        if (s.count > 1) return { ...s, count: s.count - 1 };
        const next = (s.stepIndex + 1) % steps.length;
        if (next === 0 && s.round >= rounds) return { ...s, done: true };
        return { stepIndex: next, round: next === 0 ? s.round + 1 : s.round, count: steps[next].seconds, done: false };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [steps, rounds]);

  useEffect(() => {
    if (state.done) doneRef.current();
  }, [state.done]);

  const { stepIndex, round, count } = state;
  const step = steps[stepIndex];
  const scale = step.phase === 'inhale' ? 1 : step.phase === 'exhale' ? 0.55 : step.phase === 'hold' ? 1 : 0.55;

  return (
    <div className="flex flex-col items-center gap-6 py-4" role="timer" aria-live="polite">
      <div className="relative w-52 h-52 flex items-center justify-center">
        <motion.div
          className={`absolute inset-0 rounded-full ${dark ? 'bg-indigo-400/30' : 'bg-softblue-200'}`}
          animate={{ scale }}
          transition={{ duration: step.seconds, ease: 'easeInOut' }}
        />
        <div className="relative text-center">
          <p className={`text-xl font-medium ${dark ? 'text-indigo-100' : 'text-softblue-700'}`}>{t[step.phase]}</p>
          <p className={`text-4xl font-light mt-1 ${dark ? 'text-white' : 'text-slate-700'}`}>{count}</p>
        </div>
      </div>
      <p className={`text-sm ${dark ? 'text-indigo-200' : 'text-slate-500'}`}>{t.round} {round}/{rounds}</p>
      <button
        onClick={onStop}
        className={`px-6 py-2.5 rounded-full text-sm font-medium ${dark ? 'bg-white/10 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}
      >
        {t.stop}
      </button>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { BookOpen, Coffee, Square } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { markActiveDay } from '../lib/checkins';
import Breathing from './Breathing';

const T = {
  vi: {
    title: 'Học 25 phút, nghỉ 5 phút',
    desc: 'Chia nhỏ bài học để đầu óc không bị quá tải.',
    start: 'Bắt đầu học',
    studying: 'Đang tập trung học',
    breakTime: 'Giờ nghỉ! Đứng dậy, uống nước, hoặc thở cùng mình.',
    breathe: 'Thở 30 giây',
    stop: 'Dừng',
    again: 'Học tiếp 25 phút',
  },
  en: {
    title: 'Study 25 min, break 5 min',
    desc: 'Break your study into chunks so your mind does not get overloaded.',
    start: 'Start studying',
    studying: 'Focus time',
    breakTime: 'Break time! Stand up, drink water, or breathe with me.',
    breathe: 'Breathe 30s',
    stop: 'Stop',
    again: 'Study 25 more minutes',
  },
};

const STUDY = 25 * 60;
const BREAK = 5 * 60;
type Mode = 'idle' | 'study' | 'break' | 'breathing';

export default function StudyBreak() {
  const { lang } = useLanguage();
  const t = T[lang];
  const [mode, setMode] = useState<Mode>('idle');
  // Based on an end time, so the timer stays right if the app was in the background.
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (mode !== 'study' && mode !== 'break') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  const left = Math.max(0, Math.round((endsAt - now) / 1000));
  useEffect(() => {
    if (left > 0) return;
    if (mode === 'study') {
      setMode('break');
      setEndsAt(Date.now() + BREAK * 1000);
      setNow(Date.now());
      if ('vibrate' in navigator) navigator.vibrate?.(200);
    } else if (mode === 'break') {
      setMode('idle');
    }
  }, [left, mode]);

  const start = () => {
    setMode('study');
    setEndsAt(Date.now() + STUDY * 1000);
    setNow(Date.now());
  };
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <section className="bg-white rounded-3xl p-6 shadow-sm border border-sage-100">
      <h3 className="font-semibold text-sage-800 flex items-center gap-2"><BookOpen size={18} className="text-sage-500" />{t.title}</h3>
      {mode === 'idle' && (
        <>
          <p className="text-sm text-slate-500 mt-1 mb-4">{t.desc}</p>
          <button onClick={start} className="px-5 py-3 bg-sage-100 text-sage-800 rounded-full text-sm font-medium">{t.start}</button>
        </>
      )}
      {mode === 'study' && (
        <div className="flex items-center justify-between mt-4">
          <div>
            <p className="text-xs text-slate-500">{t.studying}</p>
            <p className="text-3xl font-light text-slate-700" role="timer">{mm}</p>
          </div>
          <button onClick={() => setMode('idle')} className="p-3 rounded-full bg-slate-100 text-slate-500" aria-label={t.stop}><Square size={18} /></button>
        </div>
      )}
      {mode === 'break' && (
        <div className="mt-4">
          <p className="text-sm text-sage-700 mb-1 flex items-center gap-2"><Coffee size={16} />{t.breakTime}</p>
          <p className="text-3xl font-light text-slate-700 mb-3" role="timer">{mm}</p>
          <div className="flex gap-2">
            <button onClick={() => setMode('breathing')} className="px-4 py-2.5 bg-softblue-100 text-softblue-700 rounded-full text-sm font-medium">{t.breathe}</button>
            <button onClick={start} className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-full text-sm font-medium">{t.again}</button>
          </div>
        </div>
      )}
      {mode === 'breathing' && (
        <Breathing
          pattern="box"
          rounds={2}
          onDone={() => { markActiveDay('relax'); setMode('break'); }}
          onStop={() => setMode('break')}
        />
      )}
    </section>
  );
}

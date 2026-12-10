import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Moon, X } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { ambient, SoundId } from '../lib/ambient';
import { markActiveDay } from '../lib/checkins';
import Breathing from './Breathing';

const T = {
  vi: {
    title: 'Góc trước giờ ngủ',
    desc: 'Đặt điện thoại xuống sau bài thở. Âm thanh sẽ tự tắt.',
    breathe: 'Thở 4-7-8 (thư giãn để dễ ngủ)',
    sound: 'Âm thanh',
    timer: 'Tự tắt sau',
    off: 'Không',
    min: 'phút',
    goodnight: 'Chúc bạn ngủ ngon 🌙',
    close: 'Đóng',
  },
  en: {
    title: 'Bedtime corner',
    desc: 'Put your phone down after breathing. The sound turns itself off.',
    breathe: '4-7-8 breathing (helps you fall asleep)',
    sound: 'Sound',
    timer: 'Turn off after',
    off: 'Off',
    min: 'min',
    goodnight: 'Good night 🌙',
    close: 'Close',
  },
};

const SOUNDS: { id: SoundId; icon: string; vi: string; en: string }[] = [
  { id: 'rain', icon: '🌧️', vi: 'Mưa', en: 'Rain' },
  { id: 'ocean', icon: '🌊', vi: 'Sóng biển', en: 'Ocean' },
  { id: 'stream', icon: '💧', vi: 'Suối', en: 'Stream' },
  { id: 'forest', icon: '🌲', vi: 'Rừng đêm', en: 'Forest' },
];

/** Dark, low-stimulation screen: slow breathing + a sound with a sleep timer. */
export default function SleepCorner({ onClose }: { onClose: () => void }) {
  const { lang } = useLanguage();
  const t = T[lang];
  const [playing, setPlaying] = useState<SoundId | null>(ambient.playing);
  const [endsAt, setEndsAt] = useState<number | null>(ambient.sleepEndsAt);
  const [breathing, setBreathing] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => ambient.subscribe((p, e) => { setPlaying(p); setEndsAt(e); }), []);

  const [timerChoice, setTimerChoice] = useState(0);
  const activeChoice = endsAt ? timerChoice : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-50 bg-gradient-to-b from-slate-900 via-indigo-950 to-black text-white overflow-y-auto"
      role="dialog"
      aria-label={t.title}
    >
      <div className="p-6 pt-[max(env(safe-area-inset-top),1.5rem)] flex flex-col gap-6 min-h-full">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-serif flex items-center gap-2"><Moon size={22} className="text-indigo-300" />{t.title}</h2>
          <button onClick={onClose} className="p-2 rounded-full bg-white/10" aria-label={t.close}><X size={20} /></button>
        </div>
        <p className="text-sm text-indigo-200">{t.desc}</p>

        {breathing ? (
          <Breathing
            pattern="sleep"
            rounds={4}
            dark
            onDone={() => { markActiveDay('relax'); setBreathing(false); setDone(true); }}
            onStop={() => setBreathing(false)}
          />
        ) : (
          <button onClick={() => { setDone(false); setBreathing(true); }} className="w-full p-4 rounded-2xl bg-indigo-500/30 border border-indigo-300/20 text-left font-medium">
            {t.breathe}
          </button>
        )}
        {done && <p className="text-center text-indigo-100">{t.goodnight}</p>}

        <div>
          <p className="text-xs uppercase tracking-wider text-indigo-300 mb-2">{t.sound}</p>
          <div className="grid grid-cols-4 gap-2">
            {SOUNDS.map((s) => (
              <button
                key={s.id}
                onClick={() => ambient.toggle(s.id)}
                aria-pressed={playing === s.id}
                className={`p-3 rounded-2xl flex flex-col items-center gap-1 text-xs ${playing === s.id ? 'bg-indigo-400/40 border border-indigo-200/40' : 'bg-white/5'}`}
              >
                <span className="text-2xl" aria-hidden>{s.icon}</span>{s[lang]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wider text-indigo-300 mb-2">{t.timer}</p>
          <div className="flex gap-2">
            {[0, 15, 30, 60].map((m) => (
              <button
                key={m}
                onClick={() => { setTimerChoice(m); ambient.setSleepTimer(m); }}
                disabled={!playing && m > 0}
                aria-pressed={activeChoice === m}
                className={`flex-1 py-2.5 rounded-full text-sm disabled:opacity-40 ${activeChoice === m ? 'bg-indigo-400/40' : 'bg-white/5'}`}
              >
                {m === 0 ? t.off : `${m} ${t.min}`}
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

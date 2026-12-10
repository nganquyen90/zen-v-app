import { useEffect, useMemo, useState } from 'react';
import { Sparkles, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../lib/LanguageContext';
import { auth } from '../firebase';
import { markActiveDay, todayVN } from '../lib/checkins';
import Garden from './Garden';

/**
 * "Góc nhỏ ngăn nắp": calm sorting game.
 * No countdown (a timer turning red works against relaxation). Items can be dragged,
 * or tapped then tapped onto a slot, which is easier for small hands and screen readers.
 */
const T = {
  vi: {
    tab: 'Thư giãn',
    title: 'Góc nhỏ ngăn nắp',
    description: 'Chậm rãi sắp xếp mọi thứ về đúng chỗ. Không tính giờ, không vội vàng.',
    hint: 'Kéo đồ vật vào đúng ô, hoặc chạm vào đồ vật rồi chạm vào ô.',
    limitReached: 'Hôm nay bạn đã thư giãn đủ rồi. Hãy dành năng lượng cho việc khác nhé! Hẹn gặp lại ngày mai.',
    choose: 'Chọn một góc để dọn',
    perfect: 'Gọn gàng rồi!',
    winDesc: 'Mọi thứ đã vào đúng vị trí. Hy vọng bạn thấy nhẹ nhõm hơn.',
    backBtn: 'Quay lại',
    session: 'Lượt hôm nay',
    levels: { pencils: 'Hộp bút màu', books: 'Kệ sách', stones: 'Đá cuội' },
  },
  en: {
    tab: 'Relax',
    title: 'Tidy Corner',
    description: 'Slowly put everything back in its place. No timer, no rush.',
    hint: 'Drag an item to its slot, or tap an item then tap a slot.',
    limitReached: "You've relaxed enough for today. Save your energy for other things! See you tomorrow.",
    choose: 'Pick a corner to tidy',
    perfect: 'All tidy!',
    winDesc: 'Everything is in its right place. Hope you feel lighter.',
    backBtn: 'Go back',
    session: 'Sessions today',
    levels: { pencils: 'Pencil box', books: 'Bookshelf', stones: 'Pebbles' },
  },
};

type Item = { id: string; color: string; w: number; h: number; radius: string };
type LevelId = 'pencils' | 'books' | 'stones';

const LEVELS: Record<LevelId, { icon: string; items: Item[] }> = {
  pencils: {
    icon: '🖍️',
    items: ['#fca5a5', '#fdba74', '#fde047', '#86efac', '#93c5fd', '#a5b4fc', '#d8b4fe'].map((c, i) => ({
      id: `p${i}`, color: c, w: 36, h: 120, radius: '9999px',
    })),
  },
  books: {
    icon: '📚',
    items: [
      ['#fecaca', 70], ['#fed7aa', 90], ['#bbf7d0', 110], ['#bfdbfe', 130], ['#ddd6fe', 150],
    ].map(([c, h], i) => ({ id: `b${i}`, color: c as string, w: 44, h: h as number, radius: '6px' })),
  },
  stones: {
    icon: '🪨',
    items: [28, 40, 52, 64, 76].map((s, i) => ({
      id: `s${i}`, color: ['#e7e5e4', '#d6d3d1', '#cbd5e1', '#d1d5db', '#e2e8f0'][i], w: s, h: s, radius: '9999px',
    })),
  },
};

const MAX_SESSIONS = 3;

function shuffle<T>(array: T[]) {
  const a = [...array];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function playClick() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain).connect(ctx.destination);
    osc.frequency.setValueAtTime(900, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
    osc.onended = () => ctx.close();
  } catch { /* sound is optional */ }
}

export default function Game() {
  const { lang } = useLanguage();
  const t = T[lang];
  const storageKey = `zenv_tidy_${auth.currentUser?.uid ?? 'anonymous'}`;
  const [sessionCount, setSessionCount] = useState(0);
  const [level, setLevel] = useState<LevelId | null>(null);
  const [order, setOrder] = useState<Item[]>([]);
  const [placed, setPlaced] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [hasWon, setHasWon] = useState(false);
  const [gardenKey, setGardenKey] = useState(0);

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    setSessionCount(saved.date === todayVN() ? saved.count || 0 : 0);
  }, [storageKey]);

  const items = useMemo(() => (level ? LEVELS[level].items : []), [level]);

  const start = (id: LevelId) => {
    if (sessionCount >= MAX_SESSIONS) return;
    const count = sessionCount + 1;
    setSessionCount(count);
    localStorage.setItem(storageKey, JSON.stringify({ date: todayVN(), count }));
    setLevel(id);
    setOrder(shuffle(LEVELS[id].items));
    setPlaced([]);
    setSelected(null);
    setHasWon(false);
  };

  const place = (itemId: string, slotId: string) => {
    if (itemId !== slotId || placed.includes(itemId)) return false;
    setPlaced((prev) => [...prev, itemId]);
    setSelected(null);
    playClick();
    return true;
  };

  useEffect(() => {
    if (level && placed.length === items.length && items.length > 0) {
      const id = window.setTimeout(() => {
        setHasWon(true);
        markActiveDay('relax');
        setGardenKey((k) => k + 1);
      }, 600);
      return () => window.clearTimeout(id);
    }
  }, [placed, items, level]);

  const handleDragEnd = (e: MouseEvent | TouchEvent | PointerEvent, point: { x: number; y: number }, item: Item) => {
    const target = e.target as HTMLElement;
    const prev = target.style.visibility;
    target.style.visibility = 'hidden';
    const below = document.elementFromPoint(point.x, point.y);
    target.style.visibility = prev;
    const slot = below?.closest('[data-slot]')?.getAttribute('data-slot');
    if (slot) place(item.id, slot);
  };

  return (
    <div className="flex flex-col h-full bg-[#faf9f7] font-sans overflow-y-auto">
      <div className="p-6 pb-2">
        <Garden refreshKey={gardenKey} />
      </div>

      <div className="p-6 pt-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-medium text-slate-800 flex items-center gap-2">
            <Sparkles size={18} className="text-amber-400" />
            {t.title}
          </h3>
          <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">{t.session} {sessionCount}/{MAX_SESSIONS}</span>
        </div>

        <AnimatePresence mode="wait">
          {!level && (
            <motion.div key="pick" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <p className="text-slate-500 text-sm mb-4">{t.description}</p>
              {sessionCount >= MAX_SESSIONS ? (
                <div className="bg-amber-50 text-amber-700 px-5 py-4 rounded-2xl text-sm border border-amber-100">{t.limitReached}</div>
              ) : (
                <>
                  <p className="text-xs text-slate-400 mb-2">{t.choose}</p>
                  <div className="grid grid-cols-3 gap-3">
                    {(Object.keys(LEVELS) as LevelId[]).map((id) => (
                      <button key={id} onClick={() => start(id)} className="p-4 bg-white rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center gap-2">
                        <span className="text-3xl" aria-hidden>{LEVELS[id].icon}</span>
                        <span className="text-xs font-medium text-slate-600">{t.levels[id]}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </motion.div>
          )}

          {level && hasWon && (
            <motion.div key="win" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center text-center py-8">
              <CheckCircle2 size={48} className="text-green-500 mb-4" />
              <h3 className="text-2xl font-medium text-slate-800 mb-2">{t.perfect}</h3>
              <p className="text-slate-500 mb-6 max-w-[260px] text-sm">{t.winDesc}</p>
              <button onClick={() => setLevel(null)} className="px-8 py-3 bg-white border border-slate-200 text-slate-700 rounded-full font-medium text-sm">
                {t.backBtn}
              </button>
            </motion.div>
          )}

          {level && !hasWon && (
            <motion.div key="play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
              <p className="text-xs text-slate-400 text-center">{t.hint}</p>
              <div className="bg-white p-5 rounded-[2rem] shadow-sm border border-slate-100">
                <h4 className="text-[10px] font-bold text-slate-300 uppercase tracking-widest mb-4 text-center">{t.levels[level]}</h4>
                <div className="flex justify-between items-end gap-2">
                  {items.map((item) => {
                    const isPlaced = placed.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        data-slot={item.id}
                        onClick={() => selected && place(selected, item.id)}
                        aria-label={`slot ${item.id}`}
                        className="border-2 border-dashed border-slate-200 bg-slate-50/50 relative flex items-center justify-center"
                        style={{ width: item.w + 6, height: item.h + 6, borderRadius: item.radius }}
                      >
                        {isPlaced && (
                          <motion.span
                            className="absolute inset-0"
                            style={{ backgroundColor: item.color, borderRadius: item.radius }}
                            initial={{ scale: 1.2 }}
                            animate={{ scale: 1 }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white/60 rounded-[2rem] border border-slate-100 p-5 min-h-[180px]">
                <div className="flex flex-wrap justify-center items-end gap-4">
                  {order.map((item) =>
                    placed.includes(item.id) ? (
                      <span key={item.id} style={{ width: item.w, height: item.h }} />
                    ) : (
                      <motion.button
                        key={item.id}
                        drag
                        dragSnapToOrigin
                        onDragEnd={(e, info) => handleDragEnd(e, info.point, item)}
                        onClick={() => setSelected((s) => (s === item.id ? null : item.id))}
                        aria-pressed={selected === item.id}
                        whileDrag={{ scale: 1.05, zIndex: 50 }}
                        className={`shadow-md border border-black/5 touch-none cursor-grab ${selected === item.id ? 'ring-4 ring-amber-300' : ''}`}
                        style={{ width: item.w, height: item.h, backgroundColor: item.color, borderRadius: item.radius }}
                      />
                    ),
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

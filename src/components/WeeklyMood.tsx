import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { CheckIn, MOODS, recentCheckIns, todayVN } from '../lib/checkins';

const T = {
  vi: {
    title: 'Cảm xúc 7 ngày qua',
    empty: 'Check-in ở Trang chủ mỗi ngày để thấy biểu đồ của bạn.',
    insight: (tag: string) => `Những ngày căng thẳng thường gắn với "${tag}". Mình thử chia nhỏ việc đó, hoặc nghỉ 5 phút trước khi bắt đầu nhé.`,
    good: 'Tuần này bạn khá ổn. Giữ nhịp nhẹ nhàng này nhé!',
  },
  en: {
    title: 'Your mood, last 7 days',
    empty: 'Check in on Home each day to see your chart.',
    insight: (tag: string) => `Hard days often come with "${tag}". Try splitting it into small steps, or take a 5-minute break first.`,
    good: 'You have been doing fairly well this week. Keep this gentle pace!',
  },
};

/** The child's own weekly view (parents see a similar, content-free summary). */
export default function WeeklyMood() {
  const { lang } = useLanguage();
  const t = T[lang];
  const [items, setItems] = useState<CheckIn[] | null>(null);

  useEffect(() => {
    const load = () => {
      recentCheckIns(7).then(setItems).catch(() => setItems([]));
    };
    load();
    window.addEventListener('zenv-checkins-updated', load);
    return () => window.removeEventListener('zenv-checkins-updated', load);
  }, []);

  if (!items) return null;

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = todayVN(new Date(Date.now() - (6 - i) * 86400000));
    const list = items.filter((c) => c.date === date);
    const avg = list.length ? list.reduce((s, c) => s + c.mood, 0) / list.length : null;
    return { date, avg };
  });

  const lowTags = items.filter((c) => c.mood <= 2).flatMap((c) => c.tags);
  const counts = lowTags.reduce<Record<string, number>>((acc, tag) => ({ ...acc, [tag]: (acc[tag] || 0) + 1 }), {});
  const topTag = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const lowDays = days.filter((d) => d.avg != null && d.avg <= 2).length;

  return (
    <section className="bg-white rounded-3xl p-5 border border-sage-100 shadow-sm">
      <h3 className="font-semibold text-sage-800 flex items-center gap-2 mb-4"><BarChart3 size={18} />{t.title}</h3>
      {items.length === 0 ? <p className="text-sm text-slate-500">{t.empty}</p> : (
        <>
          <div className="grid grid-cols-7 gap-2 items-end h-28" role="img" aria-label={t.title}>
            {days.map((d) => (
              <div key={d.date} className="flex flex-col items-center justify-end h-full gap-1">
                <div
                  className={`w-full rounded-t-lg ${d.avg == null ? 'bg-slate-100' : d.avg <= 2 ? 'bg-orange-200' : d.avg < 4 ? 'bg-yellow-200' : 'bg-sage-300'}`}
                  style={{ height: `${d.avg == null ? 8 : (d.avg / 5) * 100}%` }}
                />
                <span className="text-sm" aria-hidden>{d.avg == null ? '·' : MOODS[Math.round(d.avg) - 1].icon}</span>
                <span className="text-[10px] text-slate-400">
                  {new Date(`${d.date}T00:00:00`).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { weekday: 'narrow' })}
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-600 mt-4">{topTag && lowDays > 0 ? t.insight(topTag) : lowDays === 0 ? t.good : ''}</p>
        </>
      )}
    </section>
  );
}

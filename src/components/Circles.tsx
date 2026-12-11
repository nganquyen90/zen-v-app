import { useState, useEffect, useMemo, useRef } from 'react';
import { Send, Sparkles, X, Loader2, Info, Flag } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../lib/LanguageContext';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { api, errorCode, getUsage } from '../lib/api';
import { useCrisis } from '../lib/CrisisContext';

const TRANSLATIONS = {
  vi: {
    title: "Khu Vườn Đom Đóm",
    subtitle: "Nơi những tâm hồn đồng điệu tỏa sáng",
    placeholder: "Gửi một thông điệp ngắn (< 150 ký tự)...",
    send: "Gửi Đom Đóm",
    sending: "Đang gửi...",
    charLimit: "Tối đa 150 ký tự",
    empty: "Khu vườn đang tĩnh lặng. Hãy là người đầu tiên thắp sáng nhé!",
    aiName: "Đom đóm thông thái",
    moderationError: "Không thể kiểm duyệt tin nhắn lúc này. Vui lòng thử lại sau.",
    fetchError: "Không thể tải thông điệp. Vui lòng thử lại sau.",
    limitReached: "Bạn đã thả tối đa 3 đom đóm hôm nay. Hãy quay lại vào ngày mai nhé!",
    hint: "Chạm vào đom đóm để đọc · Chạm đúp để tiếp năng lượng",
    report: "Báo cáo",
    reportTitle: "Thông điệp này có vấn đề gì?",
    reasons: { hurtful: "Lời lẽ xúc phạm, bắt nạt", personal: "Lộ thông tin cá nhân", sad: "Người viết có vẻ đang gặp nguy hiểm", other: "Lý do khác" },
    reported: "Cảm ơn bạn! Đội Zen-V sẽ xem xét thông điệp này.",
    rules: "Hãy tử tế. Không ghi tên thật, số điện thoại, trường lớp hay mạng xã hội."
  },
  en: {
    title: "Firefly Garden",
    subtitle: "Where kindred spirits shine",
    placeholder: "Send a short message (< 150 chars)...",
    send: "Release Firefly",
    sending: "Releasing...",
    charLimit: "Max 150 characters",
    empty: "The garden is quiet. Be the first to light it up!",
    aiName: "Wise Firefly",
    moderationError: "Could not moderate message right now. Please try again later.",
    fetchError: "Could not load messages. Please try again later.",
    limitReached: "You've released the maximum of 3 fireflies today. Come back tomorrow!",
    hint: "Tap a firefly to read · Double-tap to send it energy",
    report: "Report",
    reportTitle: "What is wrong with this message?",
    reasons: { hurtful: "Hurtful or bullying", personal: "Shares personal information", sad: "The writer may be in danger", other: "Something else" },
    reported: "Thank you! The Zen-V team will review this message.",
    rules: "Be kind. No real names, phone numbers, schools or social media."
  }
};

const DAILY_LIMIT = 3;

interface FireflyData {
  id: string;
  text_vi: string;
  text_en: string;
  authorId: string;
  createdAt: string;
  isSad: boolean;
  aiReply_vi?: string;
  aiReply_en?: string;
  energy?: number;
  x: number;
  y: number;
  delay: number;
  duration: number;
}

export default function Circles() {
  const { lang } = useLanguage();
  const t = TRANSLATIONS[lang];

  const [fireflies, setFireflies] = useState<FireflyData[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFirefly, setSelectedFirefly] = useState<FireflyData | null>(null);
  const [isInputExpanded, setIsInputExpanded] = useState(false);
  const [pulsingFireflyId, setPulsingFireflyId] = useState<string | null>(null);
  const [usageCount, setUsageCount] = useState(0);
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const { openCrisis } = useCrisis();

  const hiddenIdsRef = useRef<Set<string>>(new Set());

  const report = async (reason: 'hurtful' | 'personal' | 'sad' | 'other') => {
    if (!selectedFirefly) return;
    const id = selectedFirefly.id;
    hiddenIdsRef.current.add(id);
    setReporting(false);
    setReportDone(true);
    // Hide it for this user right away; the server hides it for everyone after 3 reports.
    setFireflies((prev) => prev.filter((f) => f.id !== id));
    window.setTimeout(() => { setReportDone(false); setSelectedFirefly(null); }, 2000);
    try {
      await api.reportFirefly({ id, reason });
    } catch {
      // Locally hidden for this user even if report sync is unavailable
    }
  };

  const positionsRef = useRef<Record<string, {x: number, y: number, delay: number, duration: number}>>({});
  const lastTapRef = useRef<Record<string, number>>({});
  const energyOverridesRef = useRef<Record<string, number>>({});

  useEffect(() => {
    // The real limit is enforced by the server; this is only for display.
    getUsage('firefly').then(setUsageCount).catch((err) => console.error('Failed to load usage', err));
  }, []);

  const playDingSound = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note

      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);

      oscillator.start(audioCtx.currentTime);
      oscillator.stop(audioCtx.currentTime + 0.5);
    } catch (e) {
      console.error("Audio playback failed", e);
    }
  };

  const handleDoubleClick = async (e: React.MouseEvent, firefly: FireflyData) => {
    e.stopPropagation();

    // Trigger pulse effect and sound
    setPulsingFireflyId(firefly.id);
    playDingSound();
    setTimeout(() => {
      setPulsingFireflyId(null);
    }, 500);

    // Optimistic update; the server enforces the 5-taps-per-day limit.
    const previousEnergy = firefly.energy || 0;
    setFireflies(prev => prev.map(f => f.id === firefly.id ? { ...f, energy: previousEnergy + 1 } : f));

    try {
      const res = await api.energizeFirefly({ id: firefly.id, baseEnergy: previousEnergy });
      energyOverridesRef.current[firefly.id] = res.energy;
      setFireflies(prev => prev.map(f => f.id === firefly.id ? { ...f, energy: res.energy } : f));
    } catch {
      setFireflies(prev => prev.map(f => f.id === firefly.id ? { ...f, energy: previousEnergy } : f));
    }
  };

  const handleInteraction = (e: React.MouseEvent | React.TouchEvent, firefly: FireflyData) => {
    e.stopPropagation();
    const now = Date.now();
    const lastTap = lastTapRef.current[firefly.id] || 0;

    if (now - lastTap < 300) {
      // Double tap detected
      lastTapRef.current[firefly.id] = 0;
      handleDoubleClick(e as any, firefly);
    } else {
      // Single tap
      lastTapRef.current[firefly.id] = now;
      setSelectedFirefly(firefly);
    }
  };

  const syncPositionsAndMerge = (items: Omit<FireflyData, 'x' | 'y' | 'delay' | 'duration'>[]) => {
    if (Object.keys(positionsRef.current).length === 0 && items.length > 0) {
      const shuffled = [...items].sort(() => 0.5 - Math.random());
      const selectedCount = Math.floor(Math.random() * 3) + 5;
      const selected = shuffled.slice(0, selectedCount);

      selected.forEach(f => {
        positionsRef.current[f.id] = {
          x: Math.random() * 80 + 10,
          y: Math.random() * 60 + 10,
          delay: Math.random() * 5,
          duration: Math.random() * 10 + 15
        };
      });
    } else {
      items.forEach(f => {
        const isRecent = new Date().getTime() - new Date(f.createdAt).getTime() < 10000;
        if (!positionsRef.current[f.id] && isRecent) {
          positionsRef.current[f.id] = {
            x: Math.random() * 80 + 10,
            y: Math.random() * 60 + 10,
            delay: Math.random() * 5,
            duration: Math.random() * 10 + 15
          };
        }
      });
    }

    return items
      .filter(f => positionsRef.current[f.id])
      .map(f => ({
        ...f,
        ...positionsRef.current[f.id]
      })) as FireflyData[];
  };

  useEffect(() => {
    setIsLoading(true);
    let fsItems: Omit<FireflyData, 'x' | 'y' | 'delay' | 'duration'>[] = [];
    let srvItems: Omit<FireflyData, 'x' | 'y' | 'delay' | 'duration'>[] = [];

    const mergeAndRender = () => {
      const byId = new Map<string, Omit<FireflyData, 'x' | 'y' | 'delay' | 'duration'>>();
      for (const item of [...srvItems, ...fsItems]) {
        if (hiddenIdsRef.current.has(item.id)) continue;
        const overrideEnergy = energyOverridesRef.current[item.id];
        const energy = typeof overrideEnergy === 'number'
          ? Math.max(item.energy || 0, overrideEnergy)
          : item.energy;
        byId.set(item.id, { ...item, energy });
      }
      setFireflies(syncPositionsAndMerge(Array.from(byId.values())));
    };

    api.listServerFireflies()
      .then((res) => {
        srvItems = res.fireflies || [];
        if (res.energyOverrides) {
          energyOverridesRef.current = { ...res.energyOverrides, ...energyOverridesRef.current };
        }
        if (Array.isArray(res.hiddenIds)) {
          res.hiddenIds.forEach((id) => hiddenIdsRef.current.add(id));
        }
        mergeAndRender();
      })
      .catch(() => {});

    const q = query(collection(db, 'fireflies'), orderBy('createdAt', 'desc'), limit(20));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: any[] = [];
      snapshot.forEach(doc => {
        fetched.push({ id: doc.id, ...doc.data() });
      });
      fsItems = fetched;
      mergeAndRender();
      setIsLoading(false);
    }, (err) => {
      console.error("Error fetching fireflies:", err);
      if (srvItems.length === 0) setError(t.fetchError);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSend = async () => {
    if (!input.trim() || input.length > 150 || isSending) return;

    if (usageCount >= DAILY_LIMIT) {
      setError(t.limitReached);
      return;
    }

    setIsSending(true);
    setError('');

    try {
      // Moderation, translation and saving all happen on the server.
      const res = await api.releaseFirefly({ message: input, lang });
      if (res.crisis) openCrisis();
      if (!res.approved) {
        setError(res.reason || t.moderationError);
        return;
      }
      if (typeof res.used === 'number') setUsageCount(res.used);
      if (res.firefly) {
        const f = res.firefly;
        if (!positionsRef.current[f.id]) {
          positionsRef.current[f.id] = {
            x: Math.random() * 80 + 10,
            y: Math.random() * 60 + 10,
            delay: Math.random() * 5,
            duration: Math.random() * 10 + 15
          };
        }
        const withPos: FireflyData = { ...f, ...positionsRef.current[f.id] };
        setFireflies((prev) => [withPos, ...prev.filter((item) => item.id !== f.id)]);
      }

      setInput('');
      setIsInputExpanded(false);
      // Firestore fireflies also appear through onSnapshot.

    } catch (err) {
      console.error("Error sending firefly:", err);
      if (errorCode(err) === 'resource-exhausted') {
        setUsageCount(DAILY_LIMIT);
        setError(t.limitReached);
      } else {
        setError(t.moderationError);
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 relative overflow-hidden">
      {/* Night Sky Background */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900 via-slate-900 to-black z-0"></div>

      {/* Stars */}
      <div className="absolute inset-0 z-0 opacity-50" style={{ backgroundImage: 'radial-gradient(circle at center, white 1px, transparent 1px)', backgroundSize: '24px 24px' }}></div>

      {/* Header */}
      <div className="p-6 relative z-10 text-center bg-gradient-to-b from-slate-900/80 to-transparent">
        <h2 className="text-2xl font-serif text-amber-100 flex items-center justify-center gap-2">
          <Sparkles size={20} className="text-amber-300" />
          {t.title}
          <Sparkles size={20} className="text-amber-300" />
        </h2>
        <p className="text-xs text-indigo-200 mt-1 opacity-80">{t.subtitle}</p>
        <p className="text-[11px] text-amber-100/70 mt-2">{t.hint}</p>
      </div>

      {/* Garden Area */}
      <div className="flex-1 relative z-10 overflow-hidden" onClick={() => setSelectedFirefly(null)}>
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 size={32} className="text-amber-200/50 animate-spin" />
          </div>
        ) : fireflies.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center text-indigo-200/50 text-sm">
            {t.empty}
          </div>
        ) : (
          fireflies.map((firefly) => (
            <motion.div
              key={firefly.id}
              className="absolute cursor-pointer"
              style={{ left: `${firefly.x}%`, top: `${firefly.y}%` }}
              animate={{
                y: [0, -20, 0, 20, 0],
                x: [0, 15, 0, -15, 0],
              }}
              transition={{
                duration: firefly.duration,
                repeat: Infinity,
                ease: "easeInOut",
                delay: firefly.delay
              }}
              onClick={(e) => handleInteraction(e, firefly)}
            >
              <div className="relative group flex items-center justify-center">
                {pulsingFireflyId === firefly.id && (
                  <motion.div
                    className="absolute rounded-full border-2 border-amber-300 pointer-events-none"
                    initial={{ scale: 1, opacity: 1, width: '12px', height: '12px' }}
                    animate={{ scale: 4, opacity: 0 }}
                    transition={{ duration: 0.6, ease: "easeOut" }}
                  />
                )}
                <motion.div
                  className="bg-amber-200 rounded-full animate-pulse w-3 h-3"
                  animate={pulsingFireflyId === firefly.id ? {
                    scale: [
                      1 + Math.min(firefly.energy || 0, 50) * 0.125,
                      (1 + Math.min(firefly.energy || 0, 50) * 0.125) * 1.5,
                      1 + Math.min(firefly.energy || 0, 50) * 0.125
                    ],
                    boxShadow: [
                      "0 0 15px 5px rgba(251,191,36,0.6)",
                      "0 0 30px 15px rgba(251,191,36,0.9)",
                      "0 0 15px 5px rgba(251,191,36,0.6)"
                    ]
                  } : {
                    scale: 1 + Math.min(firefly.energy || 0, 50) * 0.125,
                    boxShadow: "0 0 15px 5px rgba(251,191,36,0.6)"
                  }}
                  transition={{ duration: 0.5 }}
                ></motion.div>

                {/* Preview bubble on hover */}
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-max max-w-[200px] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                  <div className="bg-white/10 backdrop-blur-md border border-white/20 text-white text-[10px] p-2 rounded-xl line-clamp-2 text-center shadow-xl">
                    {lang === 'vi' ? firefly.text_vi : firefly.text_en}
                  </div>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* Selected Firefly Modal */}
      <AnimatePresence>
        {selectedFirefly && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="absolute inset-x-4 bottom-32 z-50"
          >
            <div className="bg-white/10 backdrop-blur-xl border border-white/20 p-5 rounded-3xl shadow-2xl">
              <div className="flex justify-between items-start mb-3">
                <div className="flex items-center gap-2 text-amber-200">
                  <Sparkles size={16} />
                  <span className="text-xs font-medium uppercase tracking-wider opacity-80">
                    {new Date(selectedFirefly.createdAt).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US')}
                  </span>
                </div>
                <button
                  onClick={() => { setSelectedFirefly(null); setReporting(false); }}
                  className="text-white/50 hover:text-white bg-white/5 rounded-full p-2"
                  aria-label="close"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-white text-sm leading-relaxed mb-4">
                {lang === 'vi' ? selectedFirefly.text_vi : selectedFirefly.text_en}
              </p>

              {reportDone ? (
                <p className="text-xs text-amber-100 mb-2">{t.reported}</p>
              ) : reporting ? (
                <div className="space-y-2 mb-2">
                  <p className="text-xs text-white/80">{t.reportTitle}</p>
                  {(['hurtful', 'personal', 'sad', 'other'] as const).map((r) => (
                    <button key={r} onClick={() => report(r)} className="block w-full text-left text-xs text-white bg-white/10 hover:bg-white/20 rounded-xl px-3 py-2">
                      {t.reasons[r]}
                    </button>
                  ))}
                </div>
              ) : (
                <button onClick={() => setReporting(true)} className="flex items-center gap-1 text-[11px] text-white/60 hover:text-white mb-2">
                  <Flag size={12} /> {t.report}
                </button>
              )}

              {selectedFirefly.isSad && (selectedFirefly.aiReply_vi || selectedFirefly.aiReply_en) && (
                <div className="bg-indigo-900/40 border border-indigo-400/30 p-3 rounded-2xl mt-4">
                  <div className="flex items-center gap-2 mb-1 text-indigo-200">
                    <Info size={14} />
                    <span className="text-[10px] font-medium uppercase tracking-wider">{t.aiName}</span>
                  </div>
                  <p className="text-indigo-100 text-xs leading-relaxed italic">
                    {lang === 'vi' ? selectedFirefly.aiReply_vi : selectedFirefly.aiReply_en}
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input Area / FAB */}
      <div className="absolute bottom-[max(env(safe-area-inset-bottom),1.5rem)] left-6 right-6 z-50 flex flex-col items-end">
        <AnimatePresence>
          {isInputExpanded && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="mb-4 w-full bg-white/10 backdrop-blur-xl border border-white/20 p-4 rounded-3xl shadow-2xl"
            >
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-amber-200 text-sm font-medium">{t.send}</span>
                  <span className="text-amber-200/50 text-[10px] bg-amber-500/10 px-2 py-0.5 rounded-full">
                    {usageCount}/{DAILY_LIMIT}
                  </span>
                </div>
                <button
                  onClick={() => setIsInputExpanded(false)}
                  className="text-white/50 hover:text-white bg-white/5 rounded-full p-2"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-[10px] text-white/50 mb-2">{t.rules}</p>
              {error && (
                <div className="mb-2 bg-red-500/10 border border-red-500/20 text-red-200 text-xs p-2 rounded-xl text-center">
                  {error}
                </div>
              )}

              {usageCount >= DAILY_LIMIT ? (
                <div className="text-amber-200/80 text-sm text-center py-6 bg-black/20 rounded-2xl border border-white/10">
                  {t.limitReached}
                </div>
              ) : (
                <div className="flex items-end gap-2 bg-black/20 p-2 rounded-2xl border border-white/10">
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={t.placeholder}
                    maxLength={150}
                    rows={input.length > 50 ? 3 : 2}
                    className="flex-1 bg-transparent outline-none text-sm text-white placeholder:text-white/40 px-3 py-2 resize-none"
                    autoFocus
                  />
                  <div className="flex flex-col items-center justify-between py-1 gap-1 shrink-0">
                    <span className={`text-[10px] font-medium ${input.length >= 150 ? 'text-red-400' : 'text-white/40'}`}>
                      {input.length}/150
                    </span>
                    <button
                      onClick={handleSend}
                      disabled={!input.trim() || isSending || input.length > 150}
                      className="p-3 bg-amber-500 text-slate-900 rounded-full hover:bg-amber-400 disabled:opacity-50 transition-colors shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                    >
                      {isSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {!isInputExpanded && (
          <motion.button
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setIsInputExpanded(true)}
            className="w-14 h-14 bg-amber-500 text-slate-900 rounded-full flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)] hover:bg-amber-400 transition-all opacity-70 hover:opacity-100"
          >
            <Sparkles size={24} />
          </motion.button>
        )}
      </div>
    </div>
  );
}

import { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Info } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../lib/LanguageContext';
import { api, errorCode, getUsage } from '../lib/api';
import { useCrisis } from '../lib/CrisisContext';

const TRANSLATIONS = {
  vi: {
    greeting: "Chào bạn. Mình ở đây để lắng nghe. Hiện tại bạn cảm thấy thế nào?",
    error: "Mình đang gặp chút khó khăn khi kết nối, nhưng hãy nhớ mình vẫn ở đây. Hãy hít một hơi thật sâu nhé.",
    limitReached: "Bạn đã hết 20 lượt trò chuyện hôm nay. Hãy nghỉ ngơi và quay lại vào ngày mai nhé, mình luôn ở đây đợi bạn.",
    placeholder: "Chia sẻ suy nghĩ của bạn...",
    placeholderDisabled: "Đã hết lượt chat hôm nay...",
    disclaimer: "Mình là AI, không phải chuyên gia. Khi có chuyện lớn, hãy nói với bố mẹ hoặc thầy cô nhé.",
    breakTime: "Mình đã trò chuyện được 15 phút rồi. Bạn thử đứng dậy vươn vai, uống nước, hoặc kể chuyện này với một người bạn tin tưởng nhé?",
    quick: ["Mình sắp thi, lo quá", "Bài tập nhiều quá", "Mình cãi nhau với bạn", "Làm sao để tập trung?"],
  },
  en: {
    greeting: "Hi there. I'm here to listen. How are you feeling right now?",
    error: "I'm having a little trouble connecting right now, but please know I'm still here for you. Take a deep breath.",
    limitReached: "You've reached your 20 messages limit for today. Please rest and come back tomorrow, I'll be here waiting for you.",
    placeholder: "Share what's on your mind...",
    placeholderDisabled: "Daily limit reached...",
    disclaimer: "I'm an AI, not a professional. For big worries, please talk to a parent or teacher.",
    breakTime: "We've been chatting for 15 minutes. Maybe stand up, stretch, drink some water, or share this with someone you trust?",
    quick: ["I have exams soon", "Too much homework", "I argued with a friend", "How do I focus?"],
  }
};

type Message = {
  id: string;
  role: 'user' | 'model';
  text: string;
  /** Shown in the UI only, never sent to the AI as history (greeting, errors). */
  local?: boolean;
};

const DAILY_LIMIT = 20;
const BREAK_AFTER_MS = 15 * 60 * 1000;

export default function Companion() {
  const { lang } = useLanguage();
  const t = TRANSLATIONS[lang as 'vi' | 'en'];

  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'model',
      text: t.greeting,
      local: true,
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [usageCount, setUsageCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { openCrisis } = useCrisis();
  // Time of the first message in this sitting, for the 15-minute break nudge.
  const sessionStartRef = useRef<number | null>(null);
  const breakShownRef = useRef(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    // The real limit is enforced by the server; this is only for display.
    getUsage('chat').then(setUsageCount).catch((err) => console.error('Failed to load usage', err));
  }, []);

  const handleSend = async (textToSend?: string) => {
    const messageText = textToSend || input;
    if (!messageText.trim() || isLoading) return;

    sessionStartRef.current ??= Date.now();
    const userMessage: Message = { id: Date.now().toString(), role: 'user', text: messageText };
    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInput('');
    setIsLoading(true);

    try {
      const history = messages
        .filter((m) => !m.local)
        .map(({ role, text }) => ({ role, text }));
      const res = await api.companionChat({ message: messageText, history, lang: lang as 'vi' | 'en' });
      if (typeof res.used === 'number') setUsageCount(res.used);
      if (res.crisis) openCrisis();

      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: res.text || (lang === 'vi' ? 'Mình luôn ở đây với bạn.' : "I'm here for you."),
      };
      setMessages((prev) => [...prev, aiMessage]);

      if (!breakShownRef.current && Date.now() - (sessionStartRef.current ?? Date.now()) > BREAK_AFTER_MS) {
        breakShownRef.current = true;
        setMessages((prev) => [...prev, { id: `${Date.now()}-break`, role: 'model', text: t.breakTime, local: true }]);
      }
    } catch (error) {
      console.error("Failed to generate response:", error);
      const limited = errorCode(error) === 'resource-exhausted';
      if (limited) setUsageCount(DAILY_LIMIT);
      setMessages((prev) => [...prev, {
        id: Date.now().toString(),
        role: 'model',
        text: limited ? t.limitReached : t.error,
        local: true,
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const isLimitReached = usageCount >= DAILY_LIMIT;

  return (
    <div className="flex flex-col h-full bg-sage-50">
      <div className="px-4 pt-3">
        <p className="flex items-start gap-2 text-[11px] text-slate-500 bg-white/70 border border-sage-100 rounded-xl px-3 py-2">
          <Info size={14} className="shrink-0 mt-0.5" /> {t.disclaimer}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`flex max-w-[80%] gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                msg.role === 'user' ? 'bg-softblue-200 text-softblue-700' : 'bg-sage-200 text-sage-700'
              }`}>
                {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div className={`p-3 rounded-2xl text-sm ${
                msg.role === 'user'
                  ? 'bg-softblue-500 text-white rounded-tr-sm'
                  : 'bg-white text-slate-700 shadow-sm border border-sage-100 rounded-tl-sm'
              }`}>
                {msg.text}
              </div>
            </div>
          </motion.div>
        ))}
        {isLoading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
            <div className="flex gap-2">
              <div className="w-8 h-8 rounded-full bg-sage-200 text-sage-700 flex items-center justify-center shrink-0">
                <Bot size={16} />
              </div>
              <div className="p-4 rounded-2xl bg-white shadow-sm border border-sage-100 rounded-tl-sm flex items-center gap-1">
                <div className="w-1.5 h-1.5 bg-sage-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 bg-sage-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 bg-sage-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </motion.div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 bg-sage-50 shrink-0 border-t border-sage-100/50">
        {/* Quick Replies */}
        {messages.length < 3 && !isLoading && !isLimitReached && (
          <div className="flex gap-2 overflow-x-auto pb-3 scrollbar-hide snap-x">
            {t.quick.map((reply, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(reply)}
                className="whitespace-nowrap px-4 py-2 bg-white border border-sage-200 text-sage-600 rounded-full text-xs font-medium hover:bg-sage-50 hover:border-sage-300 transition-colors shadow-sm snap-start"
              >
                {reply}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 bg-white p-2 rounded-full shadow-sm border border-sage-200">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            // Never disabled by the daily limit: the server still answers messages that need support.
            placeholder={isLimitReached ? t.placeholderDisabled : t.placeholder}
            disabled={isLoading}
            aria-label={t.placeholder}
            className="flex-1 bg-transparent outline-none text-sm text-slate-700 placeholder:text-slate-400 px-4 disabled:opacity-50"
          />
          <button
            onClick={() => handleSend()}
            disabled={!input.trim() || isLoading}
            aria-label={lang === 'vi' ? 'Gửi' : 'Send'}
            className="p-3 bg-sage-500 text-white rounded-full hover:bg-sage-600 disabled:opacity-50 disabled:hover:bg-sage-500 transition-colors"
          >
            <Send size={18} />
          </button>
        </div>
        <div className="text-center mt-2 text-[10px] text-sage-400">
          {usageCount}/{DAILY_LIMIT} {lang === 'vi' ? 'tin nhắn hôm nay' : 'messages today'}
        </div>
      </div>
    </div>
  );
}

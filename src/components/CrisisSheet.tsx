import { motion } from 'motion/react';
import { PhoneCall, X } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';

const T = {
  vi: {
    title: 'Bạn không một mình',
    calm: 'Hít một hơi thật chậm. Mình ở đây với bạn. Hãy nói ngay với một người lớn bạn tin tưởng nhé.',
    notSet: 'Bạn chưa cài số người thân. Bạn vẫn có thể gọi ngay các số dưới đây.',
    callContact: 'Gọi người thân',
    call111: 'Gọi 111 – Tổng đài bảo vệ trẻ em',
    call115: 'Gọi 115 – Cấp cứu y tế',
    setContact: 'Cài số người thân',
    close: 'Đóng',
  },
  en: {
    title: "You're not alone",
    calm: "Take one slow breath. I'm here with you. Please tell an adult you trust right now.",
    notSet: "You haven't set a trusted contact yet. You can still call these numbers right now.",
    callContact: 'Call my trusted contact',
    call111: 'Call 111 – Child protection hotline (Vietnam)',
    call115: 'Call 115 – Medical emergency (Vietnam)',
    setContact: 'Set trusted contact',
    close: 'Close',
  },
};

/**
 * Support sheet: opened by the header button, or automatically when a crisis is detected.
 * Works offline: the numbers are plain tel: links.
 */
export default function CrisisSheet({
  emergencyNumber, onClose, onSetContact,
}: { emergencyNumber?: string; onClose: () => void; onSetContact: () => void }) {
  const { lang } = useLanguage();
  const t = T[lang];
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
    >
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-xl font-semibold text-red-600">{t.title}</h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 rounded-full" aria-label={t.close}>
            <X size={20} />
          </button>
        </div>
        <p className="text-sm text-slate-700 mb-4">{t.calm}</p>
        {!emergencyNumber && <p className="text-xs text-slate-500 mb-3">{t.notSet}</p>}
        <div className="space-y-3">
          {emergencyNumber && (
            <a href={`tel:${emergencyNumber}`} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-500 text-white font-medium">
              <PhoneCall size={20} /> {t.callContact}
            </a>
          )}
          <a href="tel:111" className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 text-red-700 font-medium">
            <PhoneCall size={20} /> {t.call111}
          </a>
          <a href="tel:115" className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 text-red-700 font-medium">
            <PhoneCall size={20} /> {t.call115}
          </a>
          {!emergencyNumber && (
            <button onClick={onSetContact} className="w-full p-4 rounded-2xl bg-slate-50 text-slate-700 font-medium">
              {t.setContact}
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { Home, MessageCircleHeart, BookHeart, Sprout, UsersRound, PhoneCall, LogOut, Globe, ShieldAlert, Settings, X, Trash2, ExternalLink } from 'lucide-react';
import { cn } from './lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import { auth, db } from './firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useLanguage } from './lib/LanguageContext';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors';
import { api, errorCode } from './lib/api';

// Placeholder components for tabs
import Dashboard from './components/Dashboard';
import Companion from './components/Companion';
import Journal from './components/Journal';
import Game from './components/Game';
import Circles from './components/Circles';
import Auth from './components/Auth';
import Onboarding from './components/Onboarding';
import AdminPanel from './components/AdminPanel';

type Tab = 'home' | 'companion' | 'journal' | 'game' | 'circles' | 'admin';

const TRANSLATIONS = {
  vi: {
    subtitle: "Làm chủ tâm trí. Khơi nhịp tự do",
    crisis: "Nút Khẩn Cấp",
    crisisAlert: "Nút Khẩn Cấp: Đang kết nối với bộ phận hỗ trợ...",
    emergencyNumber: "Số điện thoại khẩn cấp",
    emergencyNumberPlaceholder: "Nhập số điện thoại...",
    emergencyNotSet: "Bạn chưa cài số người thân. Bạn vẫn có thể gọi ngay các số hỗ trợ dưới đây.",
    emergencyTitle: "Bạn cần hỗ trợ ngay?",
    callContact: "Gọi người thân",
    call115: "Gọi 115 – Cấp cứu y tế",
    call111: "Gọi 111 – Tổng đài bảo vệ trẻ em",
    setContact: "Cài số người thân",
    invalidNumber: "Số điện thoại không hợp lệ.",
    save: "Lưu",
    signOut: "Đăng xuất",
    settings: "Cài đặt",
    deleteAccount: "Xóa tài khoản",
    deleteAccountConfirm: "Bạn có chắc chắn muốn xóa tài khoản? Hành động này không thể hoàn tác.",
    privacyPolicy: "Chính sách bảo mật",
    tabs: {
      home: "Trang chủ",
      companion: "Trợ lý",
      journal: "Nhật ký",
      game: "Trò chơi",
      circles: "Cộng đồng"
    }
  },
  en: {
    subtitle: "Your Mind, Your Rhythm.",
    crisis: "Crisis Button",
    crisisAlert: "Crisis Button: Connecting to emergency support...",
    emergencyNumber: "Emergency Contact Number",
    emergencyNumberPlaceholder: "Enter phone number...",
    emergencyNotSet: "You haven't set a trusted contact yet. You can still call these support lines right now.",
    emergencyTitle: "Need help right now?",
    callContact: "Call my trusted contact",
    call115: "Call 115 – Medical emergency (Vietnam)",
    call111: "Call 111 – Child protection hotline (Vietnam)",
    setContact: "Set trusted contact",
    invalidNumber: "Invalid phone number.",
    save: "Save",
    signOut: "Sign Out",
    settings: "Settings",
    deleteAccount: "Delete Account",
    deleteAccountConfirm: "Are you sure you want to delete your account? This action cannot be undone.",
    privacyPolicy: "Privacy Policy",
    tabs: {
      home: "Home",
      companion: "Companion",
      journal: "Journal",
      game: "Game",
      circles: "Circles"
    }
  }
};

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCrisis, setShowCrisis] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tempEmergencyNumber, setTempEmergencyNumber] = useState('');
  const [isSavingEmergency, setIsSavingEmergency] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const { lang, setLang } = useLanguage();
  const t = TRANSLATIONS[lang];

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    if (showSettings && userData) {
      setTempEmergencyNumber(userData.emergencyNumber || '');
    }
  }, [showSettings, userData]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          // Admin comes from a custom claim set by functions/scripts/set-admin.js.
          const token = await currentUser.getIdTokenResult();
          setIsAdmin(token.claims.admin === true);

          const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
          if (userDoc.exists()) {
            setUserData(userDoc.data());
          } else {
            // User document doesn't exist yet (might have failed during registration)
            const newUserData = {
              uid: currentUser.uid,
              email: currentUser.email,
              name: (currentUser.displayName || 'Zen-V').slice(0, 80),
              createdAt: new Date().toISOString(),
              waterLevel: 30,
              growthStage: 1,
              lastActive: Date.now()
            };
            await setDoc(doc(db, 'users', currentUser.uid), newUserData);
            setUserData(newUserData);
          }
        } catch (err) {
          console.error("Error fetching user data:", err);
          try {
            handleFirestoreError(err, OperationType.GET, `users/${currentUser.uid}`);
          } catch (formattedErr) {
            setAsyncError(formattedErr as Error);
          }
        }
        
        const hasSeenOnboarding = localStorage.getItem('zenv_onboarding_completed');
        if (!hasSeenOnboarding) {
          setShowOnboarding(true);
        }
      } else {
        setUserData(null);
        setIsAdmin(false);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    // "Online" heartbeat: every 5 minutes, and only while the app is visible,
    // to keep Firestore writes (and cost) low. Failures are not worth crashing the app.
    const updateActivity = () => {
      if (document.visibilityState !== 'visible') return;
      setDoc(doc(db, 'users', user.uid), { lastActive: Date.now() }, { merge: true })
        .catch((err) => console.error("Error updating activity:", err));
    };

    updateActivity();
    const interval = setInterval(updateActivity, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', updateActivity);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', updateActivity);
    };
  }, [user]);

  const handleSignOut = () => {
    signOut(auth);
    setShowSettings(false);
  };

  const handleSaveEmergencyNumber = async () => {
    if (!user) return;
    const number = tempEmergencyNumber.trim();
    if (!/^[0-9+ ()-]{0,20}$/.test(number)) {
      alert(t.invalidNumber);
      return;
    }
    setIsSavingEmergency(true);
    try {
      await setDoc(doc(db, 'users', user.uid), { emergencyNumber: number }, { merge: true });
      setUserData({ ...userData, emergencyNumber: number });
      // Optional: show a success toast or just close settings
      setShowSettings(false);
    } catch (err) {
      console.error("Error saving emergency number:", err);
      alert(lang === 'vi' ? 'Đã xảy ra lỗi khi lưu số khẩn cấp.' : 'An error occurred while saving the emergency number.');
    } finally {
      setIsSavingEmergency(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || !window.confirm(t.deleteAccountConfirm)) return;
    try {
      // The server deletes the profile, the user's fireflies, usage data and the Auth account together.
      await api.deleteAccount();
      setShowSettings(false);
      await signOut(auth);
    } catch (error) {
      if (errorCode(error) === 'failed-precondition') {
        alert(lang === 'vi' ? 'Vui lòng đăng nhập lại để thực hiện hành động này.' : 'Please sign in again to perform this action.');
        handleSignOut();
      } else {
        console.error("Error deleting account:", error);
        alert(lang === 'vi' ? 'Đã xảy ra lỗi khi xóa tài khoản.' : 'An error occurred while deleting the account.');
      }
    }
  };

  const tabs: { id: Tab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: t.tabs.home, icon: Home },
    { id: 'companion', label: t.tabs.companion, icon: MessageCircleHeart },
    { id: 'journal', label: t.tabs.journal, icon: BookHeart },
    { id: 'game', label: t.tabs.game, icon: Sprout },
    { id: 'circles', label: t.tabs.circles, icon: UsersRound },
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldAlert }] : []),
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-sage-50">
        <div className="w-8 h-8 border-4 border-sage-300 border-t-sage-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return <Auth />;
  }

  if (userData?.isDisabled) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-sage-50 p-6 text-center">
        <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mb-4">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-2xl font-semibold text-slate-800 mb-2">Account Disabled</h2>
        <p className="text-slate-600 mb-6">Your account has been disabled by an administrator. Please contact support for more information.</p>
        <button 
          onClick={handleSignOut}
          className="px-6 py-3 bg-slate-800 text-white rounded-xl font-medium hover:bg-slate-700 transition-colors"
        >
          {t.signOut}
        </button>
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <Onboarding 
        onComplete={() => {
          localStorage.setItem('zenv_onboarding_completed', 'true');
          setShowOnboarding(false);
        }} 
      />
    );
  }

  return (
    <div className="flex flex-col h-screen w-full max-w-md mx-auto bg-sage-50 shadow-2xl overflow-hidden relative font-sans select-none">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 pt-[max(env(safe-area-inset-top),1rem)] bg-white/50 backdrop-blur-md z-10 sticky top-0">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold text-sage-800 tracking-tight">Zen-V</h1>
        </div>
        <div className="flex-[2] text-center hidden sm:block">
          <p className="text-xs text-sage-600 font-medium italic">{t.subtitle}</p>
        </div>
        <div className="flex gap-2 items-center flex-1 justify-end">
          <button
            onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
            className="flex items-center gap-1 px-4 py-2.5 bg-white border border-slate-200 rounded-full text-[10px] font-bold text-slate-500 hover:bg-slate-50 transition-colors mr-1"
          >
            <Globe size={14} />
            {lang === 'vi' ? 'VN' : 'EN'}
          </button>
          <button 
            className="p-3 rounded-full bg-red-50 text-red-500 hover:bg-red-100 transition-colors"
            title={t.crisis}
            onClick={() => setShowCrisis(true)}
          >
            <PhoneCall size={20} />
          </button>
          <button 
            className="p-3 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
            title={t.settings}
            onClick={() => setShowSettings(true)}
          >
            <Settings size={20} />
          </button>
        </div>
      </header>
      
      {/* Mobile subtitle - visible only on small screens */}
      <div className="sm:hidden text-center py-2 bg-white/30 backdrop-blur-md border-b border-sage-100">
        <p className="text-xs text-sage-600 font-medium italic">{t.subtitle}</p>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto overflow-x-hidden relative no-scrollbar select-text">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="h-full"
          >
            {activeTab === 'home' && <Dashboard onNavigate={setActiveTab} />}
            {activeTab === 'companion' && <Companion />}
            {activeTab === 'journal' && <Journal />}
            {activeTab === 'game' && <Game />}
            {activeTab === 'circles' && <Circles />}
            {activeTab === 'admin' && isAdmin && <AdminPanel />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Navigation */}
      <nav className="bg-white border-t border-sage-100 px-6 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] z-10">
        <ul className="flex justify-between items-center">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <li key={tab.id}>
                <button
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex flex-col items-center justify-center w-14 h-14 rounded-2xl transition-all duration-300",
                    isActive 
                      ? "bg-sage-100 text-sage-800 shadow-sm" 
                      : "text-slate-400 hover:text-sage-600 hover:bg-sage-50/50"
                  )}
                >
                  <Icon size={22} strokeWidth={isActive ? 2.5 : 2} />
                  <span className={cn(
                    "text-[10px] mt-1 font-medium transition-all duration-300",
                    isActive ? "opacity-100" : "opacity-0 h-0 mt-0"
                  )}>
                    {tab.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Crisis Modal: always offers hotlines, even without a saved contact */}
      <AnimatePresence>
        {showCrisis && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowCrisis(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-semibold text-red-600">{t.emergencyTitle}</h2>
                <button
                  onClick={() => setShowCrisis(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              {!userData?.emergencyNumber && (
                <p className="text-sm text-slate-600 mb-4">{t.emergencyNotSet}</p>
              )}
              <div className="space-y-3">
                {userData?.emergencyNumber && (
                  <a href={`tel:${userData.emergencyNumber}`} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-500 text-white font-medium hover:bg-red-600 transition-colors">
                    <PhoneCall size={20} />
                    {t.callContact}
                  </a>
                )}
                <a href="tel:115" className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 text-red-700 font-medium hover:bg-red-100 transition-colors">
                  <PhoneCall size={20} />
                  {t.call115}
                </a>
                <a href="tel:111" className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 text-red-700 font-medium hover:bg-red-100 transition-colors">
                  <PhoneCall size={20} />
                  {t.call111}
                </a>
                {!userData?.emergencyNumber && (
                  <button
                    onClick={() => { setShowCrisis(false); setShowSettings(true); }}
                    className="w-full p-4 rounded-2xl bg-slate-50 text-slate-700 font-medium hover:bg-slate-100 transition-colors"
                  >
                    {t.setContact}
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {showSettings && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowSettings(false)}
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-semibold text-sage-800">{t.settings}</h2>
                <button 
                  onClick={() => setShowSettings(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 mb-4">
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    {t.emergencyNumber}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={tempEmergencyNumber}
                      onChange={(e) => setTempEmergencyNumber(e.target.value)}
                      placeholder={t.emergencyNumberPlaceholder}
                      className="flex-1 px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sage-400 focus:border-transparent transition-all"
                    />
                    <button
                      onClick={handleSaveEmergencyNumber}
                      disabled={isSavingEmergency}
                      className="px-4 py-2 bg-sage-600 text-white rounded-xl font-medium hover:bg-sage-700 transition-colors disabled:opacity-50"
                    >
                      {isSavingEmergency ? '...' : t.save}
                    </button>
                  </div>
                </div>

                <a 
                  href="https://sites.google.com/view/zen-vpolicy/home-page" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-between w-full p-4 rounded-2xl bg-slate-50 hover:bg-slate-100 transition-colors text-left"
                >
                  <div className="flex items-center gap-3 text-slate-700 font-medium">
                    <ShieldAlert size={20} className="text-softblue-500" />
                    {t.privacyPolicy}
                  </div>
                  <ExternalLink size={16} className="text-slate-400" />
                </a>

                <button 
                  onClick={handleSignOut}
                  className="flex items-center gap-3 w-full p-4 rounded-2xl bg-slate-50 hover:bg-slate-100 transition-colors text-left text-slate-700 font-medium"
                >
                  <LogOut size={20} className="text-slate-500" />
                  {t.signOut}
                </button>

                <div className="pt-4 mt-4 border-t border-slate-100">
                  <button 
                    onClick={handleDeleteAccount}
                    className="flex items-center gap-3 w-full p-4 rounded-2xl bg-red-50 hover:bg-red-100 transition-colors text-left text-red-600 font-medium"
                  >
                    <Trash2 size={20} />
                    {t.deleteAccount}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

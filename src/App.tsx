/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { Home, MessageCircleHeart, BookHeart, Sprout, UsersRound, PhoneCall, Globe, ShieldAlert, Settings, HeartHandshake } from 'lucide-react';
import { cn } from './lib/utils';
import { AnimatePresence } from 'motion/react';
import { auth, db } from './firebase';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useLanguage } from './lib/LanguageContext';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors';
import { api, ChildTrend, errorCode } from './lib/api';
import { CrisisContext, Tab } from './lib/CrisisContext';
import { featuresUnlocked, UserProfile } from './lib/profile';

import Dashboard from './components/Dashboard';
import Companion from './components/Companion';
import Journal from './components/Journal';
import Game from './components/Game';
import Circles from './components/Circles';
import Auth from './components/Auth';
import Onboarding from './components/Onboarding';
import AdminPanel from './components/AdminPanel';
import ParentPanel, { loadParentChildren } from './components/ParentPanel';
import ConsentGate from './components/ConsentGate';
import ConsentPage from './components/ConsentPage';
import CrisisSheet from './components/CrisisSheet';
import SettingsSheet from './components/SettingsSheet';

const TRANSLATIONS = {
  vi: {
    subtitle: "Làm chủ tâm trí. Khơi nhịp tự do",
    crisis: "Cần hỗ trợ ngay",
    settings: "Cài đặt",
    signOut: "Đăng xuất",
    deleteAccountConfirm: "Bạn có chắc chắn muốn xóa tài khoản? Toàn bộ dữ liệu sẽ bị xoá và không thể khôi phục.",
    reLogin: 'Vui lòng đăng nhập lại để thực hiện hành động này.',
    deleteError: 'Đã xảy ra lỗi khi xóa tài khoản.',
    disabledTitle: 'Tài khoản đã bị khoá',
    disabledDesc: 'Tài khoản của bạn đã bị quản trị viên khoá. Vui lòng liên hệ hỗ trợ để biết thêm.',
    tabs: { home: "Trang chủ", companion: "Trợ lý", journal: "Nhật ký", game: "Thư giãn", circles: "Cộng đồng", parent: "Phụ huynh", admin: "Admin" },
  },
  en: {
    subtitle: "Your Mind, Your Rhythm.",
    crisis: "Get help now",
    settings: "Settings",
    signOut: "Sign Out",
    deleteAccountConfirm: "Are you sure you want to delete your account? All your data will be erased and cannot be recovered.",
    reLogin: 'Please sign in again to perform this action.',
    deleteError: 'An error occurred while deleting the account.',
    disabledTitle: 'Account disabled',
    disabledDesc: 'Your account has been disabled by an administrator. Please contact support for more information.',
    tabs: { home: "Home", companion: "Companion", journal: "Journal", game: "Relax", circles: "Circles", parent: "Parent", admin: "Admin" },
  },
};

/** The parent consent page is reached from an email link: …/?consent=TOKEN */
const consentToken = new URLSearchParams(window.location.search).get('consent');

export default function App() {
  if (consentToken) return <ConsentPage token={consentToken} />;
  return <MainApp />;
}

function MainApp() {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  // Tabs stay mounted once opened, so a conversation or a half-written entry survives switching tabs.
  const [visited, setVisited] = useState<Set<Tab>>(new Set(['home']));
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCrisis, setShowCrisis] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [parentChildren, setParentChildren] = useState<ChildTrend[]>([]);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const { lang, setLang } = useLanguage();
  const t = TRANSLATIONS[lang];

  if (asyncError) {
    throw asyncError;
  }

  const navigate = useCallback((tab: Tab) => {
    setActiveTab(tab);
    setVisited((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          // Admin comes from a custom claim set by functions/scripts/set-admin.js.
          const token = await currentUser.getIdTokenResult();
          setIsAdmin(token.claims.admin === true);

          const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
          let data: UserProfile;
          if (userDoc.exists()) {
            data = userDoc.data() as UserProfile;
          } else {
            // First sign-in (e.g. Google) or the document failed during registration.
            data = {
              uid: currentUser.uid,
              email: currentUser.email,
              name: (currentUser.displayName || '').slice(0, 80),
              createdAt: new Date().toISOString(),
              lastActive: Date.now(),
            };
            await setDoc(doc(db, 'users', currentUser.uid), data);
          }
          setProfile(data);
          setShowOnboarding(!data.onboardingDone);
        } catch (err) {
          console.error("Error fetching user data:", err);
          try {
            handleFirestoreError(err, OperationType.GET, 'users');
          } catch (formattedErr) {
            setAsyncError(formattedErr as Error);
          }
        }
        // Parents (verified email with an accepted consent) get the Parent tab.
        if (currentUser.emailVerified) {
          loadParentChildren().then((r) => setParentChildren(r.children));
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setParentChildren([]);
        setActiveTab('home');
        setVisited(new Set(['home']));
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    // "Online" heartbeat: every 5 minutes, and only while the app is visible.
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

  // Re-read consent status when the app comes back to the foreground (a parent may have just agreed).
  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      getDoc(doc(db, 'users', user.uid)).then((d) => {
        if (d.exists()) setProfile((p) => (p ? { ...p, parentConsent: d.get('parentConsent'), parentEmail: d.get('parentEmail') } : p));
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [user]);

  const crisisValue = useMemo(() => ({ openCrisis: () => setShowCrisis(true) }), []);

  const handleSignOut = () => {
    signOut(auth);
    setShowSettings(false);
  };

  const saveProfile = async (patch: { name?: string; birthYear?: number }) => {
    if (!user) return;
    const update: Partial<UserProfile> = { onboardingDone: true };
    if (patch.name) update.name = patch.name.slice(0, 80);
    if (patch.birthYear && typeof profile?.birthYear !== 'number') update.birthYear = patch.birthYear;
    await setDoc(doc(db, 'users', user.uid), update, { merge: true });
    setProfile((p) => (p ? { ...p, ...update } : p));
  };

  const handleDeleteAccount = async () => {
    if (!user || !window.confirm(t.deleteAccountConfirm)) return;
    try {
      // The server deletes the profile, check-ins, fireflies, consents and the Auth account together.
      await api.deleteAccount();
      setShowSettings(false);
      await signOut(auth);
    } catch (error) {
      if (errorCode(error) === 'failed-precondition') {
        alert(t.reLogin);
        handleSignOut();
      } else {
        console.error("Error deleting account:", error);
        alert(t.deleteError);
      }
    }
  };

  const unlocked = featuresUnlocked(profile);
  const tabs: { id: Tab; icon: typeof Home }[] = [
    { id: 'home', icon: Home },
    { id: 'companion', icon: MessageCircleHeart },
    { id: 'journal', icon: BookHeart },
    { id: 'game', icon: Sprout },
    { id: 'circles', icon: UsersRound },
    ...(parentChildren.length ? [{ id: 'parent' as const, icon: HeartHandshake }] : []),
    ...(isAdmin ? [{ id: 'admin' as const, icon: ShieldAlert }] : []),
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

  if (profile?.isDisabled) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-sage-50 p-6 text-center">
        <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mb-4">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-2xl font-semibold text-slate-800 mb-2">{t.disabledTitle}</h2>
        <p className="text-slate-600 mb-6">{t.disabledDesc}</p>
        <button onClick={handleSignOut} className="px-6 py-3 bg-slate-800 text-white rounded-xl font-medium">{t.signOut}</button>
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <Onboarding
        initialName={profile?.name}
        hasBirthYear={typeof profile?.birthYear === 'number'}
        onSaveProfile={saveProfile}
        onDone={() => setShowOnboarding(false)}
      />
    );
  }

  const renderTab = (id: Tab) => {
    switch (id) {
      case 'home': return <Dashboard onNavigate={navigate} userName={profile?.name} />;
      case 'companion': return unlocked ? <Companion /> : <ConsentGate profile={profile} />;
      case 'journal': return <Journal aiEnabled={unlocked} />;
      case 'game': return <Game />;
      case 'circles': return unlocked ? <Circles /> : <ConsentGate profile={profile} dark />;
      case 'parent': return <ParentPanel initial={parentChildren} />;
      case 'admin': return isAdmin ? <AdminPanel /> : null;
    }
  };

  return (
    <CrisisContext.Provider value={crisisValue}>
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
              className="flex items-center gap-1 px-4 py-2.5 bg-white border border-slate-200 rounded-full text-[10px] font-bold text-slate-500 hover:bg-slate-50 mr-1"
              aria-label="Language"
            >
              <Globe size={14} />
              {lang === 'vi' ? 'VN' : 'EN'}
            </button>
            <button
              className="p-3 rounded-full bg-red-50 text-red-500 hover:bg-red-100"
              aria-label={t.crisis}
              title={t.crisis}
              onClick={() => setShowCrisis(true)}
            >
              <PhoneCall size={20} />
            </button>
            <button
              className="p-3 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
              aria-label={t.settings}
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

        {/* Main Content Area: every opened tab stays mounted and is only hidden. */}
        <main className="flex-1 relative overflow-hidden select-text">
          {tabs.filter((tab) => visited.has(tab.id)).map((tab) => (
            <div
              key={tab.id}
              className={cn('absolute inset-0 overflow-y-auto overflow-x-hidden no-scrollbar', activeTab === tab.id ? 'block animate-[fadeIn_0.2s_ease-out]' : 'hidden')}
              aria-hidden={activeTab !== tab.id}
            >
              {renderTab(tab.id)}
            </div>
          ))}
        </main>

        {/* Bottom Navigation */}
        <nav className="bg-white border-t border-sage-100 px-3 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] z-10">
          <ul className="flex justify-between items-center">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <li key={tab.id}>
                  <button
                    onClick={() => navigate(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={t.tabs[tab.id]}
                    className={cn(
                      "flex flex-col items-center justify-center w-14 h-14 rounded-2xl transition-all duration-300",
                      isActive ? "bg-sage-100 text-sage-800 shadow-sm" : "text-slate-400 hover:text-sage-600 hover:bg-sage-50/50"
                    )}
                  >
                    <Icon size={22} strokeWidth={isActive ? 2.5 : 2} />
                    <span className={cn("text-[10px] mt-1 font-medium transition-all duration-300", isActive ? "opacity-100" : "opacity-0 h-0 mt-0")}>
                      {t.tabs[tab.id]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <AnimatePresence>
          {showCrisis && (
            <CrisisSheet
              emergencyNumber={profile?.emergencyNumber}
              onClose={() => setShowCrisis(false)}
              onSetContact={() => { setShowCrisis(false); setShowSettings(true); }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showSettings && (
            <SettingsSheet
              uid={user.uid}
              profile={profile}
              onProfileChange={(patch) => setProfile((p) => (p ? { ...p, ...patch } : p))}
              onClose={() => setShowSettings(false)}
              onSignOut={handleSignOut}
              onDeleteAccount={handleDeleteAccount}
              onOpenParent={(children) => { setParentChildren(children); setShowSettings(false); navigate('parent'); }}
            />
          )}
        </AnimatePresence>
      </div>
    </CrisisContext.Provider>
  );
}

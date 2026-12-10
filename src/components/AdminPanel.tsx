import { useCallback, useEffect, useState } from 'react';
import {
  collection, getCountFromServer, getDocs, limit, orderBy, query, startAfter, where,
  QueryDocumentSnapshot, DocumentData,
} from 'firebase/firestore';
import { Activity, Ban, CheckCircle, EyeOff, Flag, History, RotateCcw, Sparkles, Trash2, Users } from 'lucide-react';
import { db } from '../firebase';
import { api } from '../lib/api';
import { useLanguage } from '../lib/LanguageContext';

/**
 * Admin dashboard. Reads in pages (not live listeners over whole collections), so it stays fast
 * and cheap with many users. Every change goes through a Cloud Function that writes to adminLogs.
 */
type Row = { id: string } & DocumentData;
type View = 'stats' | 'users' | 'fireflies' | 'reports' | 'logs';
const PAGE = 30;

const T = {
  vi: {
    title: 'Quản trị', stats: 'Thống kê', users: 'Người dùng', fireflies: 'Đom đóm', reports: 'Bị báo cáo', logs: 'Nhật ký',
    totalUsers: 'Tổng người dùng', online: 'Đang online (5 phút)', totalFireflies: 'Đom đóm đang hiện', waiting: 'Chờ xem xét',
    more: 'Tải thêm', disable: 'Khoá', enable: 'Mở khoá', hide: 'Ẩn', restore: 'Hiện lại', del: 'Xoá',
    confirmDelete: 'Xoá vĩnh viễn thông điệp này?', reportsCount: (n: number) => `${n} báo cáo`, empty: 'Không có gì ở đây.',
    error: 'Thao tác chưa thành công.', disabled: 'Đã khoá',
  },
  en: {
    title: 'Admin', stats: 'Stats', users: 'Users', fireflies: 'Fireflies', reports: 'Reported', logs: 'Log',
    totalUsers: 'Total users', online: 'Online (5 min)', totalFireflies: 'Visible fireflies', waiting: 'Awaiting review',
    more: 'Load more', disable: 'Disable', enable: 'Enable', hide: 'Hide', restore: 'Restore', del: 'Delete',
    confirmDelete: 'Delete this message permanently?', reportsCount: (n: number) => `${n} reports`, empty: 'Nothing here.',
    error: 'The action failed.', disabled: 'Disabled',
  },
};

export default function AdminPanel() {
  const { lang } = useLanguage();
  const t = T[lang];
  const [view, setView] = useState<View>('stats');
  const [stats, setStats] = useState({ users: 0, online: 0, fireflies: 0, hidden: 0 });
  const [rows, setRows] = useState<Row[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadStats = useCallback(async () => {
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    const [u, o, f, h] = await Promise.all([
      getCountFromServer(collection(db, 'users')),
      getCountFromServer(query(collection(db, 'users'), where('lastActive', '>', fiveMinAgo))),
      getCountFromServer(collection(db, 'fireflies')),
      getCountFromServer(collection(db, 'fireflies_hidden')),
    ]);
    setStats({ users: u.data().count, online: o.data().count, fireflies: f.data().count, hidden: h.data().count });
  }, []);

  const baseQuery = (v: View) => {
    switch (v) {
      case 'users': return query(collection(db, 'users'), orderBy('createdAt', 'desc'));
      case 'fireflies': return query(collection(db, 'fireflies'), orderBy('createdAt', 'desc'));
      case 'reports': return query(collection(db, 'fireflies_hidden'), orderBy('hiddenAt', 'desc'));
      default: return query(collection(db, 'adminLogs'), orderBy('at', 'desc'));
    }
  };

  const loadPage = useCallback(async (v: View, after: QueryDocumentSnapshot | null) => {
    setLoading(true);
    try {
      const q = after ? query(baseQuery(v), startAfter(after), limit(PAGE)) : query(baseQuery(v), limit(PAGE));
      const snap = await getDocs(q);
      const page = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setRows((prev) => (after ? [...prev, ...page] : page));
      setCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE);
    } catch (err) {
      console.error('Admin load failed', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setRows([]);
    if (view === 'stats') loadStats().catch((err) => console.error(err));
    else loadPage(view, null);
  }, [view, loadStats, loadPage]);

  const act = async (fn: () => Promise<unknown>, removeId?: string) => {
    try {
      await fn();
      if (removeId) setRows((prev) => prev.filter((r) => r.id !== removeId));
      else loadPage(view, null);
    } catch (err) {
      console.error(err);
      alert(t.error);
    }
  };

  const tabs: { id: View; label: string; icon: typeof Users }[] = [
    { id: 'stats', label: t.stats, icon: Activity },
    { id: 'users', label: t.users, icon: Users },
    { id: 'fireflies', label: t.fireflies, icon: Sparkles },
    { id: 'reports', label: t.reports, icon: Flag },
    { id: 'logs', label: t.logs, icon: History },
  ];

  const date = (v: unknown) => (v ? new Date(v as string | number).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US') : '');

  return (
    <div className="flex flex-col h-full bg-slate-50">
      <div className="p-5 bg-white border-b border-slate-200 shrink-0">
        <h2 className="text-2xl font-semibold text-slate-800">{t.title}</h2>
        <div className="flex gap-2 mt-4 overflow-x-auto no-scrollbar">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setView(id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${view === id ? 'bg-sage-100 text-sage-800' : 'bg-slate-100 text-slate-600'}`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {view === 'stats' && (
          <div className="grid grid-cols-2 gap-3">
            {[
              [t.totalUsers, stats.users], [t.online, stats.online], [t.totalFireflies, stats.fireflies], [t.waiting, stats.hidden],
            ].map(([label, value]) => (
              <div key={label as string} className="bg-white p-5 rounded-2xl border border-slate-100 text-center">
                <p className="text-3xl font-bold text-slate-800">{value as number}</p>
                <p className="text-xs text-slate-500 mt-1">{label as string}</p>
              </div>
            ))}
          </div>
        )}

        {view === 'users' && rows.map((u) => (
          <div key={u.id} className="bg-white p-4 rounded-xl border border-slate-100 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-slate-800 truncate">{u.name || 'Anonymous'}</p>
              <p className="text-xs text-slate-500 truncate">{u.email}</p>
              <div className="flex gap-2 mt-1">
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${u.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-600'}`}>{u.role || 'client'}</span>
                {u.isDisabled && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-700">{t.disabled}</span>}
              </div>
            </div>
            {u.role !== 'admin' && (
              <button
                onClick={() => act(() => api.setUserDisabled({ uid: u.id, disabled: !u.isDisabled }))}
                className={`p-2 rounded-lg ${u.isDisabled ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}
                aria-label={u.isDisabled ? t.enable : t.disable}
                title={u.isDisabled ? t.enable : t.disable}
              >
                {u.isDisabled ? <CheckCircle size={18} /> : <Ban size={18} />}
              </button>
            )}
          </div>
        ))}

        {(view === 'fireflies' || view === 'reports') && rows.map((f) => (
          <div key={f.id} className="bg-white p-4 rounded-xl border border-slate-100 flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-slate-800">{f.text_vi || f.text_en}</p>
              <p className="text-[10px] text-slate-400 mt-1">
                {date(f.createdAt)}{f.reports ? ` · ${t.reportsCount(f.reports)}` : ''}
              </p>
            </div>
            <div className="flex gap-1 shrink-0">
              {view === 'fireflies' ? (
                <button onClick={() => act(() => api.adminHideFirefly({ id: f.id }), f.id)} className="p-2 bg-amber-50 text-amber-600 rounded-lg" aria-label={t.hide} title={t.hide}><EyeOff size={16} /></button>
              ) : (
                <button onClick={() => act(() => api.adminRestoreFirefly({ id: f.id }), f.id)} className="p-2 bg-emerald-50 text-emerald-600 rounded-lg" aria-label={t.restore} title={t.restore}><RotateCcw size={16} /></button>
              )}
              <button
                onClick={() => window.confirm(t.confirmDelete) && act(() => api.adminDeleteFirefly({ id: f.id }), f.id)}
                className="p-2 bg-red-50 text-red-600 rounded-lg"
                aria-label={t.del}
                title={t.del}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}

        {view === 'logs' && rows.map((l) => (
          <div key={l.id} className="bg-white p-3 rounded-xl border border-slate-100 text-xs text-slate-600">
            <span className="font-medium text-slate-800">{l.action}</span> · {l.target} · {l.adminEmail} · {date(l.at)}
          </div>
        ))}

        {view !== 'stats' && !loading && rows.length === 0 && <p className="text-sm text-slate-500 text-center py-8">{t.empty}</p>}
        {view !== 'stats' && hasMore && (
          <button onClick={() => loadPage(view, cursor)} disabled={loading} className="w-full py-3 bg-white border border-slate-200 rounded-xl text-sm">
            {loading ? '...' : t.more}
          </button>
        )}
      </div>
    </div>
  );
}

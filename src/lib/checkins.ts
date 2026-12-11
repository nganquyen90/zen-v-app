import {
  collection, doc, getCountFromServer, getDocs, getDocsFromCache, orderBy, query, setDoc, updateDoc, where, increment,
} from 'firebase/firestore';
import { auth, db } from '../firebase';

export type Mood = 1 | 2 | 3 | 4 | 5;

export interface CheckIn {
  id: string;
  mood: Mood;
  tags: string[];
  date: string; // YYYY-MM-DD, Vietnam time
  createdAt: number;
  afterMood?: Mood;
}

export const MOODS: { value: Mood; icon: string; vi: string; en: string; color: string }[] = [
  { value: 1, icon: '😣', vi: 'Quá tải', en: 'Overwhelmed', color: 'bg-red-100 border-red-200 text-red-700' },
  { value: 2, icon: '😔', vi: 'Căng thẳng', en: 'Stressed', color: 'bg-orange-100 border-orange-200 text-orange-700' },
  { value: 3, icon: '😐', vi: 'Bình thường', en: 'Okay', color: 'bg-yellow-100 border-yellow-200 text-yellow-700' },
  { value: 4, icon: '🙂', vi: 'Ổn', en: 'Good', color: 'bg-sage-100 border-sage-200 text-sage-700' },
  { value: 5, icon: '😄', vi: 'Tuyệt vời', en: 'Great', color: 'bg-softblue-100 border-softblue-200 text-softblue-700' },
];

export const CHECKIN_TAGS = {
  vi: ['Học bài', 'Thi cử', 'Học thêm', 'Bạn bè', 'Gia đình', 'Thiếu ngủ', 'Sức khoẻ', 'Vui chơi'],
  en: ['Homework', 'Exams', 'Extra classes', 'Friends', 'Family', 'Sleep', 'Health', 'Fun'],
};

export function todayVN(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

function currentUid(): string | null {
  return auth.currentUser?.uid || null;
}

function uid() {
  const id = currentUid();
  if (!id) throw new Error('Not signed in');
  return id;
}

function isExpectedFirestoreError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    code.includes('unavailable') ||
    code.includes('unauthenticated') ||
    code.includes('failed-precondition') ||
    msg.includes('insufficient permissions') ||
    msg.includes('offline')
  );
}

type DayRecord = { date: string; checkin?: number; relax?: number; journal?: number };

function readLocalCheckIns(userId: string): CheckIn[] {
  try {
    const raw = localStorage.getItem(`zenv_checkins_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CheckIn[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCheckIns(userId: string, items: CheckIn[]) {
  try {
    localStorage.setItem(`zenv_checkins_${userId}`, JSON.stringify(items.slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalDays(userId: string): Record<string, DayRecord> {
  try {
    const raw = localStorage.getItem(`zenv_days_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DayRecord>) : {};
  } catch {
    return {};
  }
}

function writeLocalDays(userId: string, days: Record<string, DayRecord>) {
  try {
    localStorage.setItem(`zenv_days_${userId}`, JSON.stringify(days));
  } catch {
    // Ignore storage quota errors
  }
}

function notifyCheckinsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('zenv-checkins-updated'));
  }
}

/**
 * Writes are saved immediately to per-user local storage and synced best-effort
 * to Firestore so check-ins and the habit garden never fail on offline or
 * restricted rulesets.
 */
export function saveCheckIn(mood: Mood, tags: string[]): string {
  const userId = uid();
  const ref = doc(collection(db, 'users', userId, 'checkins'));
  const date = todayVN();
  const cleanTags = tags.slice(0, 3);
  const createdAt = Date.now();

  const existing = readLocalCheckIns(userId);
  existing.push({ id: ref.id, mood, tags: cleanTags, date, createdAt });
  writeLocalCheckIns(userId, existing);

  setDoc(ref, { mood, tags: cleanTags, date, createdAt })
    .catch((err) => {
      if (!isExpectedFirestoreError(err)) console.warn('saveCheckIn sync skipped', err);
    });
  markActiveDay('checkin');
  return ref.id;
}

export function saveAfterMood(checkInId: string, afterMood: Mood) {
  const userId = uid();
  const existing = readLocalCheckIns(userId);
  const updated = existing.map((item) => (item.id === checkInId ? { ...item, afterMood } : item));
  writeLocalCheckIns(userId, updated);
  notifyCheckinsUpdated();

  updateDoc(doc(db, 'users', userId, 'checkins', checkInId), { afterMood })
    .catch((err) => {
      if (!isExpectedFirestoreError(err)) console.warn('saveAfterMood sync skipped', err);
    });
}

/** One document per day with any self-care activity; the garden grows with the number of days. */
export function markActiveDay(kind: 'checkin' | 'relax' | 'journal') {
  const userId = uid();
  const date = todayVN();
  const days = readLocalDays(userId);
  const current = days[date] || { date };
  days[date] = { ...current, date, [kind]: (current[kind] || 0) + 1 };
  writeLocalDays(userId, days);
  notifyCheckinsUpdated();

  setDoc(doc(db, 'users', userId, 'days', date), { date, [kind]: increment(1) }, { merge: true })
    .catch((err) => {
      if (!isExpectedFirestoreError(err)) console.warn('markActiveDay sync skipped', err);
    });
}

export async function countActiveDays(): Promise<number> {
  const userId = currentUid();
  if (!userId) return 0;

  const localDates = new Set(Object.keys(readLocalDays(userId)));
  const daysCol = collection(db, 'users', userId, 'days');

  try {
    const snap = await getDocs(daysCol);
    snap.forEach((d) => localDates.add(d.id));
    return localDates.size;
  } catch {
    try {
      const cached = await getDocsFromCache(daysCol);
      cached.forEach((d) => localDates.add(d.id));
    } catch {
      // Ignore cache miss
    }
    try {
      if (localDates.size === 0) {
        const serverCount = (await getCountFromServer(daysCol)).data().count;
        return serverCount;
      }
    } catch {
      // Ignore permission/offline error
    }
    return localDates.size;
  }
}

export async function recentCheckIns(days = 7): Promise<CheckIn[]> {
  const userId = currentUid();
  if (!userId) return [];

  const since = Date.now() - days * 24 * 3600 * 1000;
  const byId = new Map<string, CheckIn>();
  for (const item of readLocalCheckIns(userId)) {
    if (item.createdAt >= since) byId.set(item.id, item);
  }

  const q = query(
    collection(db, 'users', userId, 'checkins'),
    where('createdAt', '>=', since),
    orderBy('createdAt', 'asc'),
  );

  try {
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const remote = { id: d.id, ...(d.data() as Omit<CheckIn, 'id'>) };
      const local = byId.get(d.id);
      byId.set(d.id, local?.afterMood && !remote.afterMood ? { ...remote, afterMood: local.afterMood } : remote);
    });
  } catch {
    try {
      const cached = await getDocsFromCache(q);
      cached.forEach((d) => {
        if (!byId.has(d.id)) {
          byId.set(d.id, { id: d.id, ...(d.data() as Omit<CheckIn, 'id'>) });
        }
      });
    } catch {
      // Ignore permission/cache miss and return local entries
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
}

/** Garden stages by number of active days. Never goes down: missing a day costs nothing. */
export const GARDEN_STAGES = [
  { minDays: 0, icon: '🌰', vi: 'Hạt giống', en: 'Seed' },
  { minDays: 1, icon: '🌱', vi: 'Mầm non', en: 'Sprout' },
  { minDays: 3, icon: '🌿', vi: 'Cây con', en: 'Seedling' },
  { minDays: 7, icon: '🪴', vi: 'Cây nhỏ', en: 'Young plant' },
  { minDays: 14, icon: '🌳', vi: 'Cây lớn', en: 'Tree' },
  { minDays: 30, icon: '🌸', vi: 'Cây nở hoa', en: 'Blooming tree' },
];

export function gardenStage(days: number) {
  let index = 0;
  GARDEN_STAGES.forEach((s, i) => { if (days >= s.minDays) index = i; });
  const next = GARDEN_STAGES[index + 1];
  return { index, stage: GARDEN_STAGES[index], next, daysToNext: next ? next.minDays - days : 0 };
}

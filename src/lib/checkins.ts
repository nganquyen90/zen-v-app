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

function uid() {
  const id = auth.currentUser?.uid;
  if (!id) throw new Error('Not signed in');
  return id;
}

/**
 * Writes are not awaited by the UI: Firestore keeps them in its offline cache
 * and sends them when the device is back online.
 */
export function saveCheckIn(mood: Mood, tags: string[]): string {
  const ref = doc(collection(db, 'users', uid(), 'checkins'));
  const date = todayVN();
  setDoc(ref, { mood, tags: tags.slice(0, 3), date, createdAt: Date.now() })
    .catch((err) => console.error('saveCheckIn failed', err));
  markActiveDay('checkin');
  return ref.id;
}

export function saveAfterMood(checkInId: string, afterMood: Mood) {
  updateDoc(doc(db, 'users', uid(), 'checkins', checkInId), { afterMood })
    .catch((err) => console.error('saveAfterMood failed', err));
}

/** One document per day with any self-care activity; the garden grows with the number of days. */
export function markActiveDay(kind: 'checkin' | 'relax' | 'journal') {
  const date = todayVN();
  setDoc(doc(db, 'users', uid(), 'days', date), { date, [kind]: increment(1) }, { merge: true })
    .catch((err) => console.error('markActiveDay failed', err));
}

export async function countActiveDays(): Promise<number> {
  const days = collection(db, 'users', uid(), 'days');
  try {
    return (await getCountFromServer(days)).data().count;
  } catch {
    // Offline: count what the local cache has, so the garden does not look reset.
    return (await getDocsFromCache(days)).size;
  }
}

export async function recentCheckIns(days = 7): Promise<CheckIn[]> {
  const since = Date.now() - days * 24 * 3600 * 1000;
  const snap = await getDocs(query(
    collection(db, 'users', uid(), 'checkins'),
    where('createdAt', '>=', since),
    orderBy('createdAt', 'asc'),
  ));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckIn, 'id'>) }));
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

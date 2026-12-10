import { httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, functions } from '../firebase';

export type Lang = 'vi' | 'en';
export type ChatTurn = { role: 'user' | 'model'; text: string };
export type TrendDay = { date: string; checkins: number; avgMood: number | null };
export type ChildTrend = { childUid: string; childName: string; alertsEnabled: boolean; days: TrendDay[] };

function call<Req, Res>(name: string) {
  const fn = httpsCallable<Req, Res>(functions, name);
  return async (data: Req) => (await fn(data)).data;
}

export const api = {
  // AI (server-side Gemini). `crisis: true` means the app must show the support sheet.
  companionChat: call<{ message: string; history: ChatTurn[]; lang: Lang }, { text: string; crisis?: boolean; used?: number; limit?: number }>('companionChat'),
  journalReflect: call<{ mood: number; tags: string[]; note: string; lang: Lang }, { text: string; crisis?: boolean }>('journalReflect'),
  releaseFirefly: call<{ message: string; lang: Lang }, { approved: boolean; crisis?: boolean; reason?: string; used?: number; limit?: number }>('releaseFirefly'),
  // Community
  energizeFirefly: call<{ id: string }, { ok: boolean; energy: number }>('energizeFirefly'),
  reportFirefly: call<{ id: string; reason: 'hurtful' | 'personal' | 'sad' | 'other' }, { ok: boolean }>('reportFirefly'),
  // Family
  requestParentConsent: call<{ parentEmail: string; lang: Lang }, { ok: boolean }>('requestParentConsent'),
  getConsentRequest: call<{ token: string }, { childName: string; status: string }>('getConsentRequest'),
  decideParentConsent: call<{ token: string; accept: boolean; alerts: boolean }, { status: string }>('decideParentConsent'),
  getChildrenTrends: call<void, { children: ChildTrend[] }>('getChildrenTrends'),
  setParentAlerts: call<{ childUid: string; enabled: boolean }, { ok: boolean }>('setParentAlerts'),
  revokeConsent: call<{ childUid: string }, { ok: boolean }>('revokeConsent'),
  // Admin
  setUserDisabled: call<{ uid: string; disabled: boolean }, { ok: boolean }>('setUserDisabled'),
  adminHideFirefly: call<{ id: string }, { ok: boolean }>('adminHideFirefly'),
  adminRestoreFirefly: call<{ id: string }, { ok: boolean }>('adminRestoreFirefly'),
  adminDeleteFirefly: call<{ id: string }, { ok: boolean }>('adminDeleteFirefly'),
  // Account
  deleteAccount: call<void, { ok: boolean }>('deleteAccount'),
};

/** Error code from a callable, e.g. 'resource-exhausted'. */
export function errorCode(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  return code.replace(/^functions\//, '');
}

/** Error message from a callable, e.g. 'consent-required'. */
export function errorMessage(err: unknown): string {
  return (err as { message?: string })?.message || '';
}

export function isConsentRequired(err: unknown) {
  return errorCode(err) === 'failed-precondition' && errorMessage(err).includes('consent-required');
}

/** Today's usage of a quota, as counted by the server (Vietnam date). */
export async function getUsage(kind: 'chat' | 'firefly' | 'journal'): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) return 0;
  const snap = await getDoc(doc(db, 'usage', uid));
  if (!snap.exists()) return 0;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  return snap.get('date') === today ? snap.get(kind) || 0 : 0;
}

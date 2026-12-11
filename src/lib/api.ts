import { Capacitor } from '@capacitor/core';
import { httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, functions } from '../firebase';

export type Lang = 'vi' | 'en';
export type ChatTurn = { role: 'user' | 'model'; text: string };
export type TrendDay = { date: string; checkins: number; avgMood: number | null };
export type ChildTrend = { childUid: string; childName: string; alertsEnabled: boolean; days: TrendDay[] };

export interface ServerFireflyItem {
  id: string;
  text_vi: string;
  text_en: string;
  authorId: string;
  createdAt: string;
  isSad: boolean;
  aiReply_vi?: string;
  aiReply_en?: string;
  energy?: number;
}

function call<Req, Res>(name: string) {
  const fn = httpsCallable<Req, Res>(functions, name);
  return async (data: Req) => (await fn(data)).data;
}

class ClientApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL)?.replace(/\/+$/, '') || '';
const USE_EXPRESS_AI = !Capacitor.isNativePlatform() || Boolean(API_BASE);

async function postApi<Res>(path: string, body?: unknown): Promise<Res> {
  const token = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ClientApiError(payload?.code || 'unavailable', payload?.message || `Request failed (${resp.status})`);
  }
  return payload as Res;
}

async function getApi<Res>(path: string): Promise<Res> {
  const token = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const resp = await fetch(`${API_BASE}${path}`, { headers });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ClientApiError(payload?.code || 'unavailable', payload?.message || `Request failed (${resp.status})`);
  }
  return payload as Res;
}

const cloudCompanionChat = call<{ message: string; history: ChatTurn[]; lang: Lang }, { text: string; crisis?: boolean; used?: number; limit?: number }>('companionChat');
const cloudJournalReflect = call<{ mood: number; tags: string[]; note: string; lang: Lang }, { text: string; crisis?: boolean }>('journalReflect');
const cloudReleaseFirefly = call<{ message: string; lang: Lang }, { approved: boolean; crisis?: boolean; reason?: string; used?: number; limit?: number; firefly?: ServerFireflyItem }>('releaseFirefly');
const cloudEnergizeFirefly = call<{ id: string }, { ok: boolean; energy: number }>('energizeFirefly');
const cloudReportFirefly = call<{ id: string; reason: 'hurtful' | 'personal' | 'sad' | 'other' }, { ok: boolean }>('reportFirefly');

export const api = {
  // AI (server-side Gemini). `crisis: true` means the app must show the support sheet.
  companionChat: (data: { message: string; history: ChatTurn[]; lang: Lang }) =>
    USE_EXPRESS_AI
      ? postApi<{ text: string; crisis?: boolean; used?: number; limit?: number }>('/api/ai/companion', data)
      : cloudCompanionChat(data),

  journalReflect: (data: { mood: number; tags: string[]; note: string; lang: Lang }) =>
    USE_EXPRESS_AI
      ? postApi<{ text: string; crisis?: boolean }>('/api/ai/journal', data)
      : cloudJournalReflect(data),

  releaseFirefly: (data: { message: string; lang: Lang }) =>
    USE_EXPRESS_AI
      ? postApi<{ approved: boolean; crisis?: boolean; reason?: string; used?: number; limit?: number; firefly?: ServerFireflyItem }>('/api/ai/firefly', data)
      : cloudReleaseFirefly(data),

  listServerFireflies: () =>
    USE_EXPRESS_AI
      ? getApi<{ fireflies: ServerFireflyItem[]; energyOverrides?: Record<string, number>; hiddenIds?: string[] }>('/api/fireflies')
      : Promise.resolve({ fireflies: [] as ServerFireflyItem[], energyOverrides: {} as Record<string, number>, hiddenIds: [] as string[] }),

  // Community
  energizeFirefly: (data: { id: string; baseEnergy?: number }) =>
    USE_EXPRESS_AI || data.id.startsWith('srv_')
      ? postApi<{ ok: boolean; energy: number; limitReached?: boolean }>(
          `/api/fireflies/${encodeURIComponent(data.id)}/energize`,
          { baseEnergy: data.baseEnergy ?? 0 },
        )
      : cloudEnergizeFirefly({ id: data.id }),

  reportFirefly: (data: { id: string; reason: 'hurtful' | 'personal' | 'sad' | 'other' }) =>
    USE_EXPRESS_AI || data.id.startsWith('srv_')
      ? postApi<{ ok: boolean }>(`/api/fireflies/${encodeURIComponent(data.id)}/report`, { reason: data.reason })
      : cloudReportFirefly(data),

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

/** Error code from a callable or API response, e.g. 'resource-exhausted'. */
export function errorCode(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  return code.replace(/^functions\//, '');
}

/** Error message from a callable or API response, e.g. 'consent-required'. */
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

  let serverCount = 0;
  if (USE_EXPRESS_AI) {
    try {
      const usage = await getApi<Record<string, number | string>>('/api/ai/usage');
      serverCount = Number(usage?.[kind]) || 0;
    } catch {
      // Fall back to Firestore check below
    }
  }

  let fsCount = 0;
  try {
    const snap = await getDoc(doc(db, 'usage', uid));
    if (snap.exists()) {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      fsCount = snap.get('date') === today ? snap.get(kind) || 0 : 0;
    }
  } catch {
    // Ignore offline/cache miss
  }

  return Math.max(serverCount, fsCount);
}

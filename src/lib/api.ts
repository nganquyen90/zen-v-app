import { httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, functions } from '../firebase';

export type Lang = 'vi' | 'en';
export type ChatTurn = { role: 'user' | 'model'; text: string };

function call<Req, Res>(name: string) {
  const fn = httpsCallable<Req, Res>(functions, name);
  return async (data: Req) => (await fn(data)).data;
}

export const api = {
  companionChat: call<{ message: string; history: ChatTurn[]; lang: Lang }, { text: string; used: number; limit: number }>('companionChat'),
  journalReflect: call<{ mood: number; tags: string[]; note: string; lang: Lang }, { text: string }>('journalReflect'),
  releaseFirefly: call<{ message: string; lang: Lang }, { approved: boolean; reason?: string; used?: number; limit?: number }>('releaseFirefly'),
  energizeFirefly: call<{ id: string }, { ok: boolean; energy: number }>('energizeFirefly'),
  deleteAccount: call<void, { ok: boolean }>('deleteAccount'),
  setUserDisabled: call<{ uid: string; disabled: boolean }, { ok: boolean }>('setUserDisabled'),
};

/** Error code from a callable, e.g. 'resource-exhausted'. */
export function errorCode(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  return code.replace(/^functions\//, '');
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

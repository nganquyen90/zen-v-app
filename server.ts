import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  cleanText,
  detectCrisis,
  generateCompanionReply,
  generateJournalReflection,
  LIMITS,
  MAX_CHAT_MESSAGE,
  MAX_FIREFLY,
  MAX_JOURNAL_NOTE,
  moderateAndTranslateFirefly,
  normalizeLang,
  SAFE_REPLY,
  type ChatTurnInput,
} from './server/gemini.ts';

const FIREBASE_PROJECT_ID = 'zen-v-project';
const CONSENT_AGE = 16;
const PORT = Number(process.env.PORT) || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Helpers: Vietnam date, Firebase ID token verification, Firestore REST read
// ---------------------------------------------------------------------------

function todayVN(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certs: ${resp.status}`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + maxAgeMs };
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

interface VerifiedUser {
  uid: string;
  email: string | null;
  idToken: string;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');

  const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as { alg?: string; kid?: string };
  const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    email?: string;
    exp?: number;
    iat?: number;
  };

  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid token header');

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error('Unknown token key id');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const signature = base64UrlDecode(parts[2]);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('Invalid token audience');
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) throw new Error('Invalid token issuer');
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) throw new Error('Token expired');
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) throw new Error('Invalid token iat');
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('Missing subject');

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    idToken,
  };
}

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
};

function readFsField(fields: Record<string, FirestoreValue> | undefined, key: string): unknown {
  const v = fields?.[key];
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  return undefined;
}

interface UserProfileSummary {
  isDisabled: boolean;
  birthYear?: number;
  parentConsent?: string;
}

async function fetchOwnFirestoreDoc(
  collectionPath: string,
  docId: string,
  idToken: string,
): Promise<Record<string, FirestoreValue> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${collectionPath}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw new Error(`Firestore read failed (${resp.status})`);
  }
  const data = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
  return data.fields ?? {};
}

function needsConsent(profile: UserProfileSummary): boolean {
  if (typeof profile.birthYear !== 'number') return true;
  return new Date().getFullYear() - profile.birthYear < CONSENT_AGE;
}

class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requireActiveUser(req: Request): Promise<VerifiedUser & { profile: UserProfileSummary }> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new ApiError(401, 'unauthenticated', 'Sign in required.');
  }

  let verified: VerifiedUser;
  try {
    verified = await verifyFirebaseIdToken(match[1]);
  } catch {
    throw new ApiError(401, 'unauthenticated', 'Invalid or expired sign-in token.');
  }

  let profileFields: Record<string, FirestoreValue> | null = null;
  try {
    profileFields = await fetchOwnFirestoreDoc('users', verified.uid, verified.idToken);
  } catch {
    throw new ApiError(503, 'unavailable', 'Could not verify account status.');
  }

  const profile: UserProfileSummary = {
    isDisabled: readFsField(profileFields ?? undefined, 'isDisabled') === true,
    birthYear: typeof readFsField(profileFields ?? undefined, 'birthYear') === 'number'
      ? (readFsField(profileFields ?? undefined, 'birthYear') as number)
      : undefined,
    parentConsent: typeof readFsField(profileFields ?? undefined, 'parentConsent') === 'string'
      ? (readFsField(profileFields ?? undefined, 'parentConsent') as string)
      : undefined,
  };

  if (profile.isDisabled) {
    throw new ApiError(403, 'permission-denied', 'Account disabled.');
  }

  return { ...verified, profile };
}

async function requireConsentedUser(req: Request) {
  const user = await requireActiveUser(req);
  if (needsConsent(user.profile) && user.profile.parentConsent !== 'accepted') {
    throw new ApiError(412, 'failed-precondition', 'consent-required');
  }
  return user;
}

// ---------------------------------------------------------------------------
// Server-side daily quota tracking (synced with Firestore usage if present)
// ---------------------------------------------------------------------------

type QuotaKind = keyof typeof LIMITS;

interface DailyUsage {
  date: string;
  chat: number;
  firefly: number;
  journal: number;
}

const usageMap = new Map<string, DailyUsage>();

async function getCurrentUsage(uid: string, idToken: string): Promise<DailyUsage> {
  const date = todayVN();
  let entry = usageMap.get(uid);
  if (!entry || entry.date !== date) {
    entry = { date, chat: 0, firefly: 0, journal: 0 };
    try {
      const fsUsage = await fetchOwnFirestoreDoc('usage', uid, idToken);
      if (fsUsage && readFsField(fsUsage, 'date') === date) {
        entry.chat = Number(readFsField(fsUsage, 'chat')) || 0;
        entry.firefly = Number(readFsField(fsUsage, 'firefly')) || 0;
        entry.journal = Number(readFsField(fsUsage, 'journal')) || 0;
      }
    } catch {
      // Non-fatal: continue with server memory counter
    }
    usageMap.set(uid, entry);
  }
  return entry;
}

async function reserveQuota(uid: string, idToken: string, kind: QuotaKind): Promise<number> {
  const entry = await getCurrentUsage(uid, idToken);
  if (entry[kind] >= LIMITS[kind]) {
    throw new ApiError(429, 'resource-exhausted', 'Daily limit reached.', {
      used: entry[kind],
      limit: LIMITS[kind],
    });
  }
  entry[kind] += 1;
  return entry[kind];
}

function refundQuota(uid: string, kind: QuotaKind): void {
  const entry = usageMap.get(uid);
  if (!entry || entry.date !== todayVN()) return;
  if (entry[kind] > 0) entry[kind] -= 1;
}

// ---------------------------------------------------------------------------
// Server-side Firefly store (mirrors Circles so fireflies work without Functions)
// ---------------------------------------------------------------------------

interface ServerFirefly {
  id: string;
  text_vi: string;
  text_en: string;
  authorId: string;
  createdAt: string;
  isSad: boolean;
  aiReply_vi: string;
  aiReply_en: string;
  energy: number;
  reports: number;
  reporters: Set<string>;
  taps: Map<string, { date: string; count: number }>;
}

const serverFireflies = new Map<string, ServerFirefly>();
interface ExternalFireflyState {
  energy: number;
  reports: number;
  reporters: Set<string>;
  taps: Map<string, { date: string; count: number }>;
}
const externalFireflyState = new Map<string, ExternalFireflyState>();

const MAX_SERVER_FIREFLIES = 100;
const MAX_EXTERNAL_FIREFLIES = 500;
const MAX_ENERGY_PER_DAY = 5;
const HIDE_AFTER_REPORTS = 3;

function validateFireflyId(rawId: unknown): string {
  const id = String(rawId || '').trim();
  if (!id || id.length > 128 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new ApiError(400, 'invalid-argument', 'Invalid firefly id.');
  }
  return id;
}

function getOrCreateExternalFireflyState(id: string, baseEnergy: number): ExternalFireflyState {
  const existing = externalFireflyState.get(id);
  if (existing) {
    if (baseEnergy > existing.energy && existing.taps.size === 0) {
      existing.energy = baseEnergy;
    }
    return existing;
  }
  const created: ExternalFireflyState = {
    energy: baseEnergy,
    reports: 0,
    reporters: new Set(),
    taps: new Map(),
  };
  externalFireflyState.set(id, created);
  if (externalFireflyState.size > MAX_EXTERNAL_FIREFLIES) {
    const oldestKey = externalFireflyState.keys().next().value;
    if (oldestKey) externalFireflyState.delete(oldestKey);
  }
  return created;
}

function serializeFirefly(f: ServerFirefly) {
  return {
    id: f.id,
    text_vi: f.text_vi,
    text_en: f.text_en,
    authorId: f.authorId,
    createdAt: f.createdAt,
    isSad: f.isSad,
    aiReply_vi: f.aiReply_vi,
    aiReply_en: f.aiReply_en,
    energy: f.energy,
  };
}

function mapGeminiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = err as { message?: string; status?: number };
  if (e?.message === 'GEMINI_API_KEY_MISSING') {
    return new ApiError(500, 'internal', 'Server Gemini API key is not configured.');
  }
  if (e?.status === 429) {
    return new ApiError(429, 'resource-exhausted', 'AI rate limit reached. Please try again later.');
  }
  if (e?.status === 400 || e?.status === 403) {
    return new ApiError(e.status, 'permission-denied', 'AI request failed. Please check the API key configuration.');
  }
  return new ApiError(503, 'unavailable', 'AI unavailable.');
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------

const app = express();
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/ai/usage', async (req, res, next) => {
  try {
    const user = await requireActiveUser(req);
    const usage = await getCurrentUsage(user.uid, user.idToken);
    res.json(usage);
  } catch (err) {
    next(err);
  }
});

app.post('/api/ai/companion', async (req, res, next) => {
  try {
    const { uid, idToken } = await requireConsentedUser(req);
    const l = normalizeLang(req.body?.lang);
    const message = cleanText(req.body?.message, MAX_CHAT_MESSAGE);
    if (!message) {
      throw new ApiError(400, 'invalid-argument', 'Empty message.');
    }

    // Layer 1 runs before quota so a child in crisis is never blocked by daily limits.
    if (detectCrisis(message)) {
      res.json({ text: SAFE_REPLY[l], crisis: true });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? (req.body.history as ChatTurnInput[]) : [];
    const used = await reserveQuota(uid, idToken, 'chat');

    try {
      const reply = await generateCompanionReply(message, rawHistory, l);
      res.json({ text: reply.text, crisis: reply.crisis, used, limit: LIMITS.chat });
    } catch (err) {
      console.error('companionChat failed:', err);
      refundQuota(uid, 'chat');
      throw mapGeminiError(err);
    }
  } catch (err) {
    next(err);
  }
});

app.post('/api/ai/journal', async (req, res, next) => {
  try {
    const { uid, idToken } = await requireConsentedUser(req);
    const l = normalizeLang(req.body?.lang);
    const note = cleanText(req.body?.note, MAX_JOURNAL_NOTE);
    const mood = Number(req.body?.mood);
    if (!note || !Number.isFinite(mood) || mood < 1 || mood > 5) {
      throw new ApiError(400, 'invalid-argument', 'Invalid entry.');
    }

    const tags = (Array.isArray(req.body?.tags) ? req.body.tags : [])
      .slice(0, 10)
      .map((tag: unknown) => cleanText(tag, 40))
      .filter(Boolean);

    if (detectCrisis(note)) {
      res.json({ text: SAFE_REPLY[l], crisis: true });
      return;
    }

    await reserveQuota(uid, idToken, 'journal');
    try {
      const reply = await generateJournalReflection(mood, tags, note, l);
      res.json({ text: reply.text, crisis: reply.crisis });
    } catch (err) {
      console.error('journalReflect failed:', err);
      refundQuota(uid, 'journal');
      throw mapGeminiError(err);
    }
  } catch (err) {
    next(err);
  }
});

app.post('/api/ai/firefly', async (req, res, next) => {
  try {
    const { uid, idToken } = await requireConsentedUser(req);
    const l = normalizeLang(req.body?.lang);
    const message = cleanText(req.body?.message, MAX_FIREFLY + 1);
    if (!message || message.length > MAX_FIREFLY) {
      throw new ApiError(400, 'invalid-argument', 'Message must be 1-150 characters.');
    }

    if (detectCrisis(message)) {
      res.json({ approved: false, crisis: true, reason: SAFE_REPLY[l] });
      return;
    }

    const used = await reserveQuota(uid, idToken, 'firefly');
    let result;
    try {
      result = await moderateAndTranslateFirefly(message, l);
    } catch (err) {
      console.error('releaseFirefly moderation failed:', err);
      refundQuota(uid, 'firefly');
      throw mapGeminiError(err);
    }

    if (result.isCrisis) {
      refundQuota(uid, 'firefly');
      res.json({ approved: false, crisis: true, reason: SAFE_REPLY[l] });
      return;
    }

    if (!result.isApproved) {
      refundQuota(uid, 'firefly');
      res.json({ approved: false, reason: result.rejectionReason });
      return;
    }

    const firefly: ServerFirefly = {
      id: `srv_${crypto.randomUUID()}`,
      text_vi: result.text_vi,
      text_en: result.text_en,
      authorId: uid,
      createdAt: new Date().toISOString(),
      isSad: result.isSad,
      aiReply_vi: result.isSad ? result.aiReply_vi : '',
      aiReply_en: result.isSad ? result.aiReply_en : '',
      energy: 0,
      reports: 0,
      reporters: new Set(),
      taps: new Map(),
    };

    serverFireflies.set(firefly.id, firefly);
    if (serverFireflies.size > MAX_SERVER_FIREFLIES) {
      const oldestKey = serverFireflies.keys().next().value;
      if (oldestKey) serverFireflies.delete(oldestKey);
    }

    res.json({ approved: true, used, limit: LIMITS.firefly, firefly: serializeFirefly(firefly) });
  } catch (err) {
    next(err);
  }
});

app.get('/api/fireflies', async (req, res, next) => {
  try {
    const { uid } = await requireActiveUser(req);
    const list = Array.from(serverFireflies.values())
      .filter((f) => f.reports < HIDE_AFTER_REPORTS && !f.reporters.has(uid))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20)
      .map(serializeFirefly);

    const energyOverrides: Record<string, number> = {};
    const hiddenIds: string[] = [];
    for (const [id, state] of externalFireflyState.entries()) {
      energyOverrides[id] = state.energy;
      if (state.reports >= HIDE_AFTER_REPORTS || state.reporters.has(uid)) {
        hiddenIds.push(id);
      }
    }

    res.json({ fireflies: list, energyOverrides, hiddenIds });
  } catch (err) {
    next(err);
  }
});

app.post('/api/fireflies/:id/energize', async (req, res, next) => {
  try {
    const { uid } = await requireConsentedUser(req);
    const id = validateFireflyId(req.params.id);
    const rawBase = Number(req.body?.baseEnergy);
    const baseEnergy = Number.isFinite(rawBase) && rawBase >= 0 ? Math.min(1_000_000, Math.floor(rawBase)) : 0;

    const target: { energy: number; taps: Map<string, { date: string; count: number }> } =
      serverFireflies.get(id) ?? getOrCreateExternalFireflyState(id, baseEnergy);

    const date = todayVN();
    const prev = target.taps.get(uid);
    const count = prev && prev.date === date ? prev.count : 0;
    if (count >= MAX_ENERGY_PER_DAY) {
      res.json({ ok: false, energy: target.energy, limitReached: true });
      return;
    }
    target.taps.set(uid, { date, count: count + 1 });
    target.energy += 1;
    res.json({ ok: true, energy: target.energy });
  } catch (err) {
    next(err);
  }
});

app.post('/api/fireflies/:id/report', async (req, res, next) => {
  try {
    const { uid } = await requireActiveUser(req);
    const id = validateFireflyId(req.params.id);
    const target = serverFireflies.get(id) ?? getOrCreateExternalFireflyState(id, 0);
    if (!target.reporters.has(uid)) {
      target.reporters.add(uid);
      target.reports += 1;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Error handler for API routes
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ code: err.code, message: err.message, details: err.details });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ code: 'internal', message: 'Internal server error.' });
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zen-V server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

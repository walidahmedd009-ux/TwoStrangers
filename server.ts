import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CONVERSATION_TOPICS,
  COUNTRIES,
  REPORT_REASONS,
  type AuthUser,
  type AvatarId,
  type ChatEndReason,
  type ClientEvent,
  type CommunityStats,
  type MatchMode,
  type OnlineDirectoryUser,
  type PublicProfile,
  type ReportReason,
  type ServerEvent,
} from './src/shared/protocol.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, '.data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');

const VALID_AVATARS = new Set<AvatarId>(['nebula', 'ocean', 'twilight', 'aurora', 'initials']);
const VALID_TOPICS = new Set<string>(CONVERSATION_TOPICS);
const VALID_COUNTRIES = new Set<string>(COUNTRIES.map((c) => c.code));
const VALID_REASONS = new Set<string>(REPORT_REASONS);
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

const MAX_MESSAGE_LEN = 800;
const MAX_NICKNAME_LEN = 24;
const MAX_BIO_LEN = 140;
const MAX_REPORT_DETAILS_LEN = 500;
const MAX_PASSWORD_LEN = 128;
const MIN_PASSWORD_LEN = 6;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;
const HEARTBEAT_INTERVAL_MS = 25_000;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface RateBucket {
  count: number;
  resetAt: number;
}

interface StoredAccount {
  id: string;
  username: string;
  lowerUsername: string;
  passwordHash: string; // scrypt "<saltHex>:<derivedHex>"
  profile: PublicProfile;
  blockedUserIds: string[];
  createdAt: string;
}

interface ActiveToken {
  userId: string;
  expiresAt: number;
}

interface ClientSession {
  id: string;
  socket: WebSocket;
  isAlive: boolean;
  userId: string | null;
  username: string | null;
  profile: PublicProfile;
  state: 'idle' | 'searching' | 'chatting';
  mode: MatchMode;
  topics: string[];
  queuedAt: number | null;
  roomId: string | null;
  lastPartnerId: string | null;
  lastPartnerUserId: string | null;
  lastPartnerRefHash: string | null;
  blockedIds: Set<string>; // stores user IDs when authenticated (or session IDs fallback)
  messageBucket: RateBucket;
  actionBucket: RateBucket;
  reportBucket: RateBucket;
}

interface ChatRoom {
  id: string;
  aId: string;
  bId: string;
  connectedAt: string;
  sharedTopics: string[];
}

interface ModerationReport {
  id: string;
  reporterRef: string;
  reportedRef: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
  source: 'ws' | 'http';
}

const accountsById = new Map<string, StoredAccount>();
const accountIdByLowerUsername = new Map<string, string>();
const activeTokens = new Map<string, ActiveToken>();
const authRateBuckets = new Map<string, RateBucket>();

const sessions = new Map<string, ClientSession>();
const queue: string[] = [];
const rooms = new Map<string, ChatRoom>();
const reports: ModerationReport[] = [];
let completedChatsCount = 0;

function loadAccounts(): void {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE)) return;
    const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<StoredAccount>;
      if (
        typeof rec.id === 'string' &&
        typeof rec.username === 'string' &&
        typeof rec.passwordHash === 'string' &&
        rec.passwordHash.includes(':')
      ) {
        const account: StoredAccount = {
          id: rec.id,
          username: rec.username,
          lowerUsername: rec.username.toLowerCase(),
          passwordHash: rec.passwordHash,
          profile: sanitizeProfile(rec.profile),
          blockedUserIds: Array.isArray(rec.blockedUserIds)
            ? rec.blockedUserIds.filter((x): x is string => typeof x === 'string')
            : [],
          createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        };
        accountsById.set(account.id, account);
        accountIdByLowerUsername.set(account.lowerUsername, account.id);
      }
    }
  } catch (err) {
    console.error('Could not load accounts store:', err);
  }
}

function saveAccounts(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(accountsById.values());
    const tmpFile = `${ACCOUNTS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmpFile, ACCOUNTS_FILE);
  } catch (err) {
    console.error('Could not persist accounts store:', err);
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function createAuthToken(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeTokens.set(token, { userId, expiresAt: Date.now() + TOKEN_TTL_MS });
  return token;
}

function resolveUserFromToken(token: string | undefined | null): StoredAccount | null {
  if (!token || typeof token !== 'string' || token.length < 16) return null;
  const entry = activeTokens.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    activeTokens.delete(token);
    return null;
  }
  return accountsById.get(entry.userId) ?? null;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
}

function toAuthUser(account: StoredAccount): AuthUser {
  return {
    id: account.id,
    username: account.username,
    profile: account.profile,
    blockedCount: account.blockedUserIds.length,
    createdAt: account.createdAt,
  };
}

function anonymizeRef(id: string): string {
  return crypto.createHash('sha256').update(`twostrangers:${id}`).digest('hex').slice(0, 12);
}

function stripControlChars(input: string, preserveNewlines = false): string {
  if (preserveNewlines) {
    return input.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '');
  }
  return input.replace(/[\u0000-\u001F\u007F]/g, ' ');
}

function sanitizeProfile(raw: unknown): PublicProfile {
  const input = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const nickname =
    typeof input.nickname === 'string'
      ? stripControlChars(input.nickname).trim().slice(0, MAX_NICKNAME_LEN)
      : '';
  const avatarId: AvatarId =
    typeof input.avatarId === 'string' && VALID_AVATARS.has(input.avatarId as AvatarId)
      ? (input.avatarId as AvatarId)
      : 'nebula';
  const countryCode =
    typeof input.countryCode === 'string' && VALID_COUNTRIES.has(input.countryCode)
      ? input.countryCode
      : '';
  const bio =
    typeof input.bio === 'string'
      ? stripControlChars(input.bio).trim().slice(0, MAX_BIO_LEN)
      : '';
  return { nickname, avatarId, countryCode, bio };
}

function sanitizeTopics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_TOPICS.has(item)) {
      unique.add(item);
      if (unique.size >= 6) break;
    }
  }
  return Array.from(unique);
}

function sanitizeMode(raw: unknown): MatchMode {
  return raw === 'interests' ? 'interests' : 'anyone';
}

function allowRate(bucket: RateBucket, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (now >= bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

function allowAuthIp(req: Request, limit = 20, windowMs = 60_000): boolean {
  const key = req.ip || 'unknown';
  let bucket = authRateBuckets.get(key);
  if (!bucket) {
    bucket = { count: 0, resetAt: Date.now() + windowMs };
    authRateBuckets.set(key, bucket);
  }
  if (authRateBuckets.size > 5000) {
    authRateBuckets.clear();
  }
  return allowRate(bucket, limit, windowMs);
}

function getStats(): CommunityStats {
  return {
    onlineCount: sessions.size,
    searchingCount: queue.length,
    activeChatsCount: rooms.size,
    completedChatsCount,
    updatedAt: new Date().toISOString(),
  };
}

function sendEvent(session: ClientSession, event: ServerEvent): void {
  if (session.socket.readyState === WebSocket.OPEN) {
    session.socket.send(JSON.stringify(event));
  }
}

function broadcastStats(): void {
  const payload = JSON.stringify({ type: 'stats:update', stats: getStats() } satisfies ServerEvent);
  for (const session of sessions.values()) {
    if (session.socket.readyState === WebSocket.OPEN) {
      session.socket.send(payload);
    }
  }
}

function isBlockedPair(a: ClientSession, b: ClientSession): boolean {
  const aKey = a.userId ?? a.id;
  const bKey = b.userId ?? b.id;
  return a.blockedIds.has(bKey) || a.blockedIds.has(b.id) || b.blockedIds.has(aKey) || b.blockedIds.has(a.id);
}

function broadcastDirectory(): void {
  for (const viewer of sessions.values()) {
    if (viewer.socket.readyState !== WebSocket.OPEN) continue;
    const byUser = new Map<string, OnlineDirectoryUser>();
    for (const candidate of sessions.values()) {
      if (!candidate.userId || !candidate.username) continue;
      if (viewer.userId && candidate.userId === viewer.userId) continue;
      if (candidate.id === viewer.id) continue;
      if (isBlockedPair(viewer, candidate)) continue;
      const existing = byUser.get(candidate.userId);
      const availability: 'available' | 'busy' = candidate.state === 'chatting' ? 'busy' : 'available';
      if (!existing || (existing.availability === 'busy' && availability === 'available')) {
        byUser.set(candidate.userId, {
          userId: candidate.userId,
          username: candidate.username,
          profile: candidate.profile,
          availability,
        });
      }
    }
    sendEvent(viewer, { type: 'directory:update', users: Array.from(byUser.values()) });
  }
}

function removeFromQueue(sessionId: string): void {
  const idx = queue.indexOf(sessionId);
  if (idx !== -1) {
    queue.splice(idx, 1);
  }
  const session = sessions.get(sessionId);
  if (session) {
    session.queuedAt = null;
    if (session.state === 'searching') {
      session.state = 'idle';
    }
  }
}

function computeSharedTopics(aTopics: string[], bTopics: string[]): string[] {
  const setB = new Set(bTopics);
  return aTopics.filter((topic) => setB.has(topic));
}

function areCompatible(a: ClientSession, b: ClientSession): { ok: boolean; shared: string[] } {
  if (a.id === b.id) return { ok: false, shared: [] };
  if (a.userId && b.userId && a.userId === b.userId) return { ok: false, shared: [] };
  if (isBlockedPair(a, b)) return { ok: false, shared: [] };
  if (a.socket.readyState !== WebSocket.OPEN || b.socket.readyState !== WebSocket.OPEN) {
    return { ok: false, shared: [] };
  }

  const shared = computeSharedTopics(a.topics, b.topics);
  const aRequiresInterest = a.mode === 'interests' && a.topics.length > 0;
  const bRequiresInterest = b.mode === 'interests' && b.topics.length > 0;

  if (aRequiresInterest || bRequiresInterest) {
    if (shared.length > 0) {
      return { ok: true, shared };
    }
    return { ok: false, shared: [] };
  }
  return { ok: true, shared };
}

function createRoom(session: ClientSession, partner: ClientSession, sharedTopics: string[]): void {
  removeFromQueue(session.id);
  removeFromQueue(partner.id);

  const roomId = crypto.randomUUID();
  const connectedAt = new Date().toISOString();
  rooms.set(roomId, {
    id: roomId,
    aId: session.id,
    bId: partner.id,
    connectedAt,
    sharedTopics,
  });

  session.state = 'chatting';
  session.roomId = roomId;
  session.lastPartnerId = partner.id;
  session.lastPartnerUserId = partner.userId;
  session.lastPartnerRefHash = anonymizeRef(partner.userId ?? partner.id);

  partner.state = 'chatting';
  partner.roomId = roomId;
  partner.lastPartnerId = session.id;
  partner.lastPartnerUserId = session.userId;
  partner.lastPartnerRefHash = anonymizeRef(session.userId ?? session.id);

  sendEvent(session, {
    type: 'match:found',
    roomId,
    partnerUserId: partner.userId ?? partner.id,
    partnerUsername: partner.username ?? 'stranger',
    partner: partner.profile,
    partnerTopics: partner.topics,
    sharedTopics,
    connectedAt,
  });

  sendEvent(partner, {
    type: 'match:found',
    roomId,
    partnerUserId: session.userId ?? session.id,
    partnerUsername: session.username ?? 'stranger',
    partner: session.profile,
    partnerTopics: session.topics,
    sharedTopics,
    connectedAt,
  });

  broadcastStats();
  broadcastDirectory();
}

function findAndPairMatch(session: ClientSession): boolean {
  if (session.state !== 'searching') return false;

  let bestIdx = -1;
  let bestScore = -1;
  let bestShared: string[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const candidateId = queue[i];
    if (candidateId === session.id) continue;
    const candidate = sessions.get(candidateId);
    if (!candidate || candidate.state !== 'searching') continue;

    const compat = areCompatible(session, candidate);
    if (!compat.ok) continue;

    const score = compat.shared.length * 100 - i * 0.01;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
      bestShared = compat.shared;
    }
  }

  if (bestIdx === -1) return false;
  const partner = sessions.get(queue[bestIdx]);
  if (!partner) return false;

  createRoom(session, partner, bestShared);
  return true;
}

function getPartnerInRoom(session: ClientSession, roomId: string): ClientSession | null {
  const room = rooms.get(roomId);
  if (!room) return null;
  if (room.aId === session.id) return sessions.get(room.bId) ?? null;
  if (room.bId === session.id) return sessions.get(room.aId) ?? null;
  return null;
}

function endRoom(
  roomId: string,
  initiatorId: string,
  initiatorReason: ChatEndReason,
  partnerReason: ChatEndReason,
): void {
  const room = rooms.get(roomId);
  if (!room) return;
  rooms.delete(roomId);
  completedChatsCount += 1;

  for (const pid of [room.aId, room.bId]) {
    const p = sessions.get(pid);
    if (!p) continue;
    p.roomId = null;
    if (p.state === 'chatting') {
      p.state = 'idle';
    }
    const isInitiator = pid === initiatorId;
    sendEvent(p, {
      type: 'chat:ended',
      roomId,
      reason: isInitiator ? initiatorReason : partnerReason,
      canReportLast: Boolean(p.lastPartnerId),
    });
  }

  broadcastStats();
  broadcastDirectory();
}

function enqueueForMatch(session: ClientSession): void {
  removeFromQueue(session.id);
  session.state = 'searching';
  session.queuedAt = Date.now();
  queue.push(session.id);

  sendEvent(session, {
    type: 'match:searching',
    startedAt: new Date(session.queuedAt).toISOString(),
    mode: session.mode,
    topics: session.topics,
  });

  if (!findAndPairMatch(session)) {
    broadcastStats();
    broadcastDirectory();
  }
}

function persistBlock(session: ClientSession, targetUserOrSessionId: string): void {
  session.blockedIds.add(targetUserOrSessionId);
  if (session.userId) {
    const account = accountsById.get(session.userId);
    if (account && !account.blockedUserIds.includes(targetUserOrSessionId)) {
      account.blockedUserIds.push(targetUserOrSessionId);
      saveAccounts();
    }
  }
}

function storeReport(
  reporterRef: string,
  reportedRef: string,
  reason: ReportReason,
  details: string,
  source: 'ws' | 'http',
): ModerationReport {
  const report: ModerationReport = {
    id: crypto.randomUUID().slice(0, 12),
    reporterRef,
    reportedRef,
    reason,
    details: stripControlChars(details, true).trim().slice(0, MAX_REPORT_DETAILS_LEN),
    createdAt: new Date().toISOString(),
    source,
  };
  reports.push(report);
  if (reports.length > 500) reports.shift();
  return report;
}

function attachAccountToSession(session: ClientSession, account: StoredAccount): void {
  session.userId = account.id;
  session.username = account.username;
  session.profile = { ...account.profile };
  session.blockedIds = new Set<string>(account.blockedUserIds);
  sendEvent(session, {
    type: 'auth:verified',
    user: toAuthUser(account),
    blockedCount: account.blockedUserIds.length,
  });
  broadcastDirectory();
}

function requireSignedIn(session: ClientSession): boolean {
  if (!session.userId) {
    sendEvent(session, {
      type: 'error',
      code: 'auth_required',
      message: 'Please sign in to connect and chat with other users.',
    });
    return false;
  }
  return true;
}

loadAccounts();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/stats', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getStats());
});

// Real authentication: Register
app.post('/api/auth/register', (req: Request, res: Response) => {
  if (!allowAuthIp(req, 12, 60_000)) {
    res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a minute.' });
    return;
  }

  const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!USERNAME_PATTERN.test(username)) {
    res.status(400).json({
      ok: false,
      error: 'Username must be 3–20 characters using letters, numbers, or underscores.',
    });
    return;
  }

  if (password.length < MIN_PASSWORD_LEN || password.length > MAX_PASSWORD_LEN) {
    res.status(400).json({
      ok: false,
      error: `Password must be between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters.`,
    });
    return;
  }

  const lower = username.toLowerCase();
  if (accountIdByLowerUsername.has(lower)) {
    res.status(409).json({ ok: false, error: 'That username is already taken.' });
    return;
  }

  const profileInput = sanitizeProfile(body.profile);
  const account: StoredAccount = {
    id: crypto.randomUUID(),
    username,
    lowerUsername: lower,
    passwordHash: hashPassword(password),
    profile: {
      ...profileInput,
      nickname: profileInput.nickname || username,
    },
    blockedUserIds: [],
    createdAt: new Date().toISOString(),
  };

  accountsById.set(account.id, account);
  accountIdByLowerUsername.set(account.lowerUsername, account.id);
  saveAccounts();

  const token = createAuthToken(account.id);
  res.status(201).json({ ok: true, token, user: toAuthUser(account) });
});

// Real authentication: Login
app.post('/api/auth/login', (req: Request, res: Response) => {
  if (!allowAuthIp(req, 20, 60_000)) {
    res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait a minute.' });
    return;
  }

  const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    res.status(400).json({ ok: false, error: 'Please enter both username and password.' });
    return;
  }

  const accountId = accountIdByLowerUsername.get(username);
  const account = accountId ? accountsById.get(accountId) : undefined;
  if (!account || !verifyPassword(password, account.passwordHash)) {
    res.status(401).json({ ok: false, error: 'Invalid username or password.' });
    return;
  }

  const token = createAuthToken(account.id);
  res.json({ ok: true, token, user: toAuthUser(account) });
});

// Real authentication: Current user profile
app.get('/api/auth/me', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  const account = resolveUserFromToken(token);
  if (!account) {
    res.status(401).json({ ok: false, error: 'Not signed in.' });
    return;
  }
  res.json({ ok: true, user: toAuthUser(account) });
});

// Real authentication: Update saved profile
app.put('/api/auth/profile', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  const account = resolveUserFromToken(token);
  if (!account) {
    res.status(401).json({ ok: false, error: 'Please sign in to save your profile.' });
    return;
  }

  const clean = sanitizeProfile(req.body);
  account.profile = {
    ...clean,
    nickname: clean.nickname || account.username,
  };
  saveAccounts();

  for (const session of sessions.values()) {
    if (session.userId === account.id) {
      session.profile = { ...account.profile };
    }
  }
  broadcastDirectory();

  res.json({ ok: true, user: toAuthUser(account) });
});

// Real authentication: Logout (revokes server token)
app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) activeTokens.delete(token);
  res.json({ ok: true });
});

app.post('/api/reports', (req: Request, res: Response) => {
  const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  const reason = typeof body.reason === 'string' && VALID_REASONS.has(body.reason) ? (body.reason as ReportReason) : null;
  const details = typeof body.details === 'string' ? body.details : '';
  const account = resolveUserFromToken(extractBearerToken(req));
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';

  if (!reason) {
    res.status(400).json({ ok: false, error: 'Please select a valid report reason.' });
    return;
  }

  const session = sessionId ? sessions.get(sessionId) : undefined;
  if (session && !allowRate(session.reportBucket, 5, 60_000)) {
    res.status(429).json({ ok: false, error: 'Too many reports submitted. Please wait a moment.' });
    return;
  }

  const reporterRef = account ? anonymizeRef(account.id) : session ? anonymizeRef(session.id) : 'anonymous-http';
  const reportedRef = session?.lastPartnerRefHash ?? 'unknown-peer';
  const report = storeReport(reporterRef, reportedRef, reason, details, 'http');
  res.status(201).json({ ok: true, reportId: report.id });
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: MAX_WS_PAYLOAD_BYTES,
});

wss.on('connection', (socket: WebSocket) => {
  const sessionId = crypto.randomUUID();
  const session: ClientSession = {
    id: sessionId,
    socket,
    isAlive: true,
    userId: null,
    username: null,
    profile: { nickname: '', avatarId: 'nebula', countryCode: '', bio: '' },
    state: 'idle',
    mode: 'anyone',
    topics: [],
    queuedAt: null,
    roomId: null,
    lastPartnerId: null,
    lastPartnerUserId: null,
    lastPartnerRefHash: null,
    blockedIds: new Set<string>(),
    messageBucket: { count: 0, resetAt: Date.now() + 5_000 },
    actionBucket: { count: 0, resetAt: Date.now() + 10_000 },
    reportBucket: { count: 0, resetAt: Date.now() + 60_000 },
  };

  sessions.set(sessionId, session);
  sendEvent(session, {
    type: 'session:ready',
    sessionId,
    stats: getStats(),
    blockedCount: 0,
  });
  broadcastStats();

  socket.on('pong', () => {
    session.isAlive = true;
  });

  socket.on('message', (rawData) => {
    let parsed: unknown;
    try {
      const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
      parsed = JSON.parse(text);
    } catch {
      sendEvent(session, { type: 'error', code: 'bad_json', message: 'Invalid message payload.' });
      return;
    }

    if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { type?: unknown }).type !== 'string') {
      sendEvent(session, { type: 'error', code: 'bad_event', message: 'Malformed event.' });
      return;
    }

    const event = parsed as ClientEvent;

    switch (event.type) {
      case 'stats:request': {
        sendEvent(session, { type: 'stats:update', stats: getStats() });
        break;
      }

      case 'auth:identify': {
        const account = resolveUserFromToken(event.token);
        if (!account) {
          sendEvent(session, { type: 'error', code: 'invalid_token', message: 'Session expired. Please sign in again.' });
          return;
        }
        attachAccountToSession(session, account);
        break;
      }

      case 'auth:signout': {
        removeFromQueue(session.id);
        if (session.roomId) {
          endRoom(session.roomId, session.id, 'you_ended', 'stranger_left');
        }
        session.userId = null;
        session.username = null;
        session.blockedIds.clear();
        sendEvent(session, { type: 'auth:cleared' });
        broadcastDirectory();
        break;
      }

      case 'profile:update': {
        if (!allowRate(session.actionBucket, 20, 10_000)) return;
        const clean = sanitizeProfile(event.profile);
        if (session.userId) {
          const account = accountsById.get(session.userId);
          if (account) {
            account.profile = { ...clean, nickname: clean.nickname || account.username };
            saveAccounts();
            session.profile = { ...account.profile };
            broadcastDirectory();
            return;
          }
        }
        session.profile = clean;
        break;
      }

      case 'match:start': {
        if (!requireSignedIn(session)) return;
        if (!allowRate(session.actionBucket, 15, 10_000)) {
          sendEvent(session, { type: 'error', code: 'rate_limited', message: 'Slow down a moment before retrying.' });
          return;
        }
        session.topics = sanitizeTopics(event.topics);
        session.mode = sanitizeMode(event.mode);
        if (session.roomId) {
          endRoom(session.roomId, session.id, 'you_next', 'stranger_next');
        }
        enqueueForMatch(session);
        break;
      }

      case 'match:update_mode': {
        if (!allowRate(session.actionBucket, 20, 10_000)) return;
        session.mode = sanitizeMode(event.mode);
        session.topics = sanitizeTopics(event.topics);
        if (session.state === 'searching') {
          if (!findAndPairMatch(session)) {
            sendEvent(session, {
              type: 'match:searching',
              startedAt: new Date(session.queuedAt ?? Date.now()).toISOString(),
              mode: session.mode,
              topics: session.topics,
            });
          }
        }
        break;
      }

      case 'match:cancel': {
        removeFromQueue(session.id);
        sendEvent(session, { type: 'match:cancelled' });
        broadcastStats();
        broadcastDirectory();
        break;
      }

      case 'match:next': {
        if (!requireSignedIn(session)) return;
        if (!allowRate(session.actionBucket, 15, 10_000)) {
          sendEvent(session, { type: 'error', code: 'rate_limited', message: 'Please wait a second before skipping.' });
          return;
        }
        session.topics = sanitizeTopics(event.topics);
        session.mode = sanitizeMode(event.mode);
        if (session.roomId) {
          endRoom(session.roomId, session.id, 'you_next', 'stranger_next');
        }
        enqueueForMatch(session);
        break;
      }

      case 'direct:connect': {
        if (!requireSignedIn(session)) return;
        if (!allowRate(session.actionBucket, 10, 10_000)) return;
        const targetUserId = typeof event.targetUserId === 'string' ? event.targetUserId : '';
        if (!targetUserId || targetUserId === session.userId) return;

        let targetSession: ClientSession | null = null;
        for (const candidate of sessions.values()) {
          if (candidate.userId === targetUserId && candidate.socket.readyState === WebSocket.OPEN) {
            if (candidate.state !== 'chatting') {
              targetSession = candidate;
              break;
            }
          }
        }

        if (!targetSession) {
          sendEvent(session, {
            type: 'error',
            code: 'user_unavailable',
            message: 'That user is currently busy or went offline.',
          });
          return;
        }
        if (isBlockedPair(session, targetSession)) {
          sendEvent(session, {
            type: 'error',
            code: 'blocked',
            message: 'You cannot start a chat with this user.',
          });
          return;
        }

        if (session.roomId) {
          endRoom(session.roomId, session.id, 'you_next', 'stranger_next');
        }
        const shared = computeSharedTopics(session.topics, targetSession.topics);
        createRoom(session, targetSession, shared);
        break;
      }

      case 'chat:message': {
        if (!requireSignedIn(session)) return;
        if (!allowRate(session.messageBucket, 10, 5_000)) {
          sendEvent(session, {
            type: 'error',
            code: 'rate_limited',
            message: 'You are sending messages too fast.',
          });
          return;
        }
        if (typeof event.roomId !== 'string' || session.roomId !== event.roomId) {
          sendEvent(session, { type: 'error', code: 'no_room', message: 'Conversation is no longer active.' });
          return;
        }
        const rawText = typeof event.text === 'string' ? stripControlChars(event.text, true).trim() : '';
        if (!rawText) return;
        const cleanText = rawText.slice(0, MAX_MESSAGE_LEN);
        const partner = getPartnerInRoom(session, event.roomId);
        if (!partner) {
          endRoom(event.roomId, session.id, 'stranger_disconnected', 'stranger_disconnected');
          return;
        }

        const msgId = crypto.randomUUID();
        const timestamp = new Date().toISOString();
        const clientMessageId = typeof event.clientMessageId === 'string' ? event.clientMessageId.slice(0, 64) : undefined;

        sendEvent(session, {
          type: 'chat:message',
          roomId: event.roomId,
          id: msgId,
          clientMessageId,
          sender: 'self',
          text: cleanText,
          timestamp,
        });
        sendEvent(partner, {
          type: 'chat:message',
          roomId: event.roomId,
          id: msgId,
          sender: 'stranger',
          text: cleanText,
          timestamp,
        });
        break;
      }

      case 'chat:typing': {
        if (typeof event.roomId !== 'string' || session.roomId !== event.roomId) return;
        const partner = getPartnerInRoom(session, event.roomId);
        if (!partner) return;
        sendEvent(partner, {
          type: 'chat:typing',
          roomId: event.roomId,
          isTyping: Boolean(event.isTyping),
        });
        break;
      }

      case 'chat:end': {
        if (typeof event.roomId !== 'string' || session.roomId !== event.roomId) return;
        endRoom(event.roomId, session.id, 'you_ended', 'stranger_left');
        break;
      }

      case 'safety:block': {
        const partner =
          typeof event.roomId === 'string' && session.roomId === event.roomId
            ? getPartnerInRoom(session, event.roomId)
            : null;
        const targetId = partner?.userId ?? partner?.id ?? session.lastPartnerUserId ?? session.lastPartnerId;
        if (targetId) {
          persistBlock(session, targetId);
        }
        if (session.roomId) {
          endRoom(session.roomId, session.id, 'blocked', 'stranger_left');
        }
        sendEvent(session, { type: 'safety:blocked', blockedCount: session.blockedIds.size });
        broadcastDirectory();
        break;
      }

      case 'safety:unblock_all': {
        session.blockedIds.clear();
        if (session.userId) {
          const account = accountsById.get(session.userId);
          if (account) {
            account.blockedUserIds = [];
            saveAccounts();
          }
        }
        sendEvent(session, { type: 'safety:blocks_cleared', blockedCount: 0 });
        broadcastDirectory();
        break;
      }

      case 'safety:report': {
        if (!allowRate(session.reportBucket, 5, 60_000)) {
          sendEvent(session, {
            type: 'safety:report_ack',
            ok: false,
            error: 'Please wait a moment before sending another report.',
            blockedCount: session.blockedIds.size,
          });
          return;
        }
        const reason = VALID_REASONS.has(event.reason) ? event.reason : null;
        if (!reason) {
          sendEvent(session, {
            type: 'safety:report_ack',
            ok: false,
            error: 'Please select a valid report reason.',
            blockedCount: session.blockedIds.size,
          });
          return;
        }
        const details = typeof event.details === 'string' ? event.details : '';
        const partner =
          event.roomId && session.roomId === event.roomId
            ? getPartnerInRoom(session, event.roomId)
            : null;
        const reportedKey = partner?.userId ?? partner?.id ?? session.lastPartnerUserId ?? session.lastPartnerId;
        const reportedRef = reportedKey ? anonymizeRef(reportedKey) : session.lastPartnerRefHash ?? 'unknown-peer';

        const report = storeReport(anonymizeRef(session.userId ?? session.id), reportedRef, reason, details, 'ws');

        if (event.alsoBlock && reportedKey) {
          persistBlock(session, reportedKey);
        }
        if (event.alsoBlock && session.roomId) {
          endRoom(session.roomId, session.id, 'reported_and_blocked', 'stranger_left');
        }

        sendEvent(session, {
          type: 'safety:report_ack',
          ok: true,
          reportId: report.id,
          blockedCount: session.blockedIds.size,
        });
        broadcastDirectory();
        break;
      }

      default:
        break;
    }
  });

  socket.on('close', () => {
    removeFromQueue(session.id);
    if (session.roomId) {
      endRoom(session.roomId, session.id, 'stranger_disconnected', 'stranger_disconnected');
    }
    sessions.delete(session.id);
    broadcastStats();
    broadcastDirectory();
  });

  socket.on('error', () => {
    socket.terminate();
  });
});

const heartbeat = setInterval(() => {
  for (const session of sessions.values()) {
    if (!session.isAlive) {
      session.socket.terminate();
      continue;
    }
    session.isAlive = false;
    session.socket.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

wss.on('close', () => {
  clearInterval(heartbeat);
});

async function start(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TwoStrangers server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start TwoStrangers server:', err);
  process.exit(1);
});

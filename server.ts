import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import type { Request, Response, NextFunction } from 'express';
import {
  DEFAULT_REDIRECT_URL,
  DEFAULT_RULES_CONFIG,
  type ClientProbeTelemetry,
  type Decision,
  type IpOverride,
  type RegistrationEvent,
  type ServerNetworkObservation,
  type ShieldRulesConfig,
  type ShieldSettings,
} from './src/types/shield.ts';
import {
  evaluateRegistrationDecision,
  validateRedirectUrl,
  validateWallLink,
} from './src/server/decisionEngine.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'shield-store.json');

// Confinement check for server-side persistence file
if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration');
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const ENV_REDIRECT_URL = (process.env.REDIRECT_URL || '').trim();
const ENV_WALL_LINK = (process.env.WALL_LINK || '').trim();
const TRUST_PROXY =
  process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1';
const USER_SESSION_COOKIE = 'shield_user_session';
const CHALLENGE_TTL_MS = 90 * 1000;
const WALL_BG_MAX_PER_5MIN = 30;
const DEFAULT_WALL_LINK =
  'https://offerwall.hangmyads.com/ow?pubid=72&subid=11010650&curr=Points&percent=1000';

interface AdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  eventId: string;
}

interface StoreShape {
  admin: AdminCredential | null;
  settings: ShieldSettings;
  rules: ShieldRulesConfig;
  overrides: IpOverride[];
  events: RegistrationEvent[];
  users: StoredUser[];
}

function defaultRedirectUrl(): string {
  return validateRedirectUrl(ENV_REDIRECT_URL || DEFAULT_REDIRECT_URL, DEFAULT_REDIRECT_URL);
}

function defaultWallLink(): string {
  return validateWallLink(ENV_WALL_LINK || DEFAULT_WALL_LINK, DEFAULT_WALL_LINK);
}

function defaultStore(): StoreShape {
  return {
    admin: null,
    settings: {
      redirectUrl: defaultRedirectUrl(),
      wallLink: defaultWallLink(),
    },
    rules: structuredClone(DEFAULT_RULES_CONFIG),
    overrides: [],
    events: [],
    users: [],
  };
}

function loadStore(): StoreShape {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return defaultStore();
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    const savedRedirect = parsed.settings?.redirectUrl || '';
    const resolvedRedirect = validateRedirectUrl(
      savedRedirect || ENV_REDIRECT_URL || DEFAULT_REDIRECT_URL,
      DEFAULT_REDIRECT_URL
    );
    const savedWallLink = parsed.settings?.wallLink || '';
    const resolvedWallLink = validateWallLink(
      savedWallLink || ENV_WALL_LINK || DEFAULT_WALL_LINK,
      DEFAULT_WALL_LINK
    );

    return {
      admin: parsed.admin ?? null,
      settings: {
        redirectUrl: resolvedRedirect,
        wallLink: resolvedWallLink,
      },
      rules:
        parsed.rules && Array.isArray(parsed.rules.signals)
          ? {
              blockThreshold: clampNumber(parsed.rules.blockThreshold, 10, 100, 60),
              reviewThreshold: clampNumber(parsed.rules.reviewThreshold, 5, 95, 35),
              autoBlockEnabled: Boolean(parsed.rules.autoBlockEnabled),
              signals: DEFAULT_RULES_CONFIG.signals.map((def) => {
                const found = parsed.rules!.signals.find((s) => s.id === def.id);
                if (!found) return { ...def };
                return {
                  ...def,
                  enabled: Boolean(found.enabled),
                  weight: clampNumber(found.weight, 0, 60, def.weight),
                };
              }),
            }
          : structuredClone(DEFAULT_RULES_CONFIG),
      overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      events: Array.isArray(parsed.events) ? parsed.events.slice(0, 500) : [],
      users: Array.isArray(parsed.users) ? parsed.users.slice(0, 500) : [],
    };
  } catch {
    return defaultStore();
  }
}

let store: StoreShape = loadStore();

function saveStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    if (!tmpPath.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist shield store:', err);
  }
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function optNumber(val: unknown, min = 0, max = 60000): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

function safeStr(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidIp(ip: string): boolean {
  if (!ip || ip.length > 64) return false;
  return /^[0-9a-fA-F.:]+$/.test(ip);
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeStringEqual(sigB64, expectedSig)) return false;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearer(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'يلزم تسجيل دخول المشرف للوصول إلى لوحة الإدارة.' });
    return;
  }
  next();
}

interface UserSessionPayload {
  role: 'user';
  userId: string;
  fullName: string;
  email: string;
  iat: number;
  exp: number;
}

function createUserSessionToken(user: { id: string; fullName: string; email: string }): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'user',
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      iat: Date.now(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    } satisfies UserSessionPayload),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserSessionToken(token: string): UserSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeStringEqual(sigB64, expectedSig)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<UserSessionPayload>;
    if (
      payload.role === 'user' &&
      typeof payload.userId === 'string' &&
      typeof payload.email === 'string' &&
      typeof payload.fullName === 'string' &&
      typeof payload.exp === 'number' &&
      payload.exp > Date.now()
    ) {
      return payload as UserSessionPayload;
    }
    return null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function getUserSession(req: Request): UserSessionPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[USER_SESSION_COOKIE];
  if (!token) return null;
  return verifyUserSessionToken(token);
}

function isSecureRequest(req: Request): boolean {
  const proto = headerStr(req, 'x-forwarded-proto').split(',')[0]?.trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setUserSessionCookie(req: Request, res: Response, token: string) {
  const parts = [
    `${USER_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${24 * 60 * 60}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isAdminConfigured(): boolean {
  return ENV_ADMIN_PASSCODE.length > 0 || store.admin !== null;
}

// Sliding window attempt tracker per IP (last 5 minutes)
const attemptLog = new Map<string, number[]>();
const wallBgAttemptLog = new Map<string, number[]>();
const FIVE_MIN_MS = 5 * 60 * 1000;

function recordAndCountAttempts(ip: string, log: Map<string, number[]> = attemptLog): number {
  const now = Date.now();
  const prev = log.get(ip) ?? [];
  const filtered = prev.filter((t) => now - t < FIVE_MIN_MS);
  filtered.push(now);
  log.set(ip, filtered);
  return filtered.length;
}

function headerStr(req: http.IncomingMessage, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(', ');
  return typeof val === 'string' ? val : '';
}

function extractClientIp(req: http.IncomingMessage): { ip: string; hops: number } {
  const socketIp = (req.socket.remoteAddress || '').replace(/^::ffff:/, '') || 'unknown';
  const shouldTrustProxyHeaders = TRUST_PROXY || isPrivateOrLocalIp(socketIp);

  if (!shouldTrustProxyHeaders) {
    return { ip: socketIp.slice(0, 64), hops: 0 };
  }

  const xff = headerStr(req, 'x-forwarded-for');
  const parts = xff
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cfIp = headerStr(req, 'cf-connecting-ip').trim();
  const realIp = headerStr(req, 'x-real-ip').trim();

  const ip = cfIp || parts[0] || realIp || socketIp || 'unknown';
  return {
    ip: ip.slice(0, 64),
    hops: parts.length,
  };
}

interface ProbeChallenge {
  token: string;
  ip: string;
  createdAt: number;
  expiresAt: number;
  wsOpened: boolean;
  serverWsSamples: number[];
  consumed: boolean;
}

const probeChallenges = new Map<string, ProbeChallenge>();

function cleanupProbeChallenges() {
  const now = Date.now();
  for (const [token, ch] of probeChallenges.entries()) {
    if (ch.expiresAt <= now || ch.consumed) {
      probeChallenges.delete(token);
    }
  }
  if (probeChallenges.size > 5000) {
    const firstKey = probeChallenges.keys().next().value;
    if (firstKey) probeChallenges.delete(firstKey);
  }
}

function createProbeChallenge(ip: string): ProbeChallenge {
  cleanupProbeChallenges();
  const now = Date.now();
  const token = crypto.randomBytes(24).toString('base64url');
  const challenge: ProbeChallenge = {
    token,
    ip,
    createdAt: now,
    expiresAt: now + CHALLENGE_TTL_MS,
    wsOpened: false,
    serverWsSamples: [],
    consumed: false,
  };
  probeChallenges.set(token, challenge);
  return challenge;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Math.round(raw * 10) / 10;
}

function computeJitter(values: number[]): number | null {
  if (values.length < 2) return null;
  let totalDiff = 0;
  for (let i = 1; i < values.length; i++) {
    totalDiff += Math.abs(values[i] - values[i - 1]);
  }
  return Math.round((totalDiff / (values.length - 1)) * 10) / 10;
}

function verifyAndConsumeChallenge(
  token: string,
  clientIp: string
): { ok: true; challenge: ProbeChallenge } | { ok: false; reason: string } {
  cleanupProbeChallenges();
  if (!token) {
    return { ok: false, reason: 'رمز التحقق الأمني للفحص مفقود.' };
  }
  const ch = probeChallenges.get(token);
  if (!ch) {
    return { ok: false, reason: 'رمز التحقق الأمني غير صالح أو منتهي الصلاحية.' };
  }
  if (ch.consumed) {
    return { ok: false, reason: 'تم استخدام رمز التحقق الأمني مسبقاً.' };
  }
  if (ch.expiresAt <= Date.now()) {
    probeChallenges.delete(token);
    return { ok: false, reason: 'انتهت صلاحية فحص الاتصال، يرجى إعادة المحاولة.' };
  }
  if (ch.ip !== clientIp) {
    probeChallenges.delete(token);
    return { ok: false, reason: 'تغيّر عنوان IP أثناء الفحص الأمني.' };
  }
  if (!ch.wsOpened || ch.serverWsSamples.length === 0) {
    probeChallenges.delete(token);
    return { ok: false, reason: 'لم يكتمل فحص WebSocket على الخادم.' };
  }
  ch.consumed = true;
  probeChallenges.delete(token);
  return { ok: true, challenge: ch };
}

function validateFailClosedTelemetry(
  rawTelemetry: unknown,
  challengeToken: string,
  clientIp: string
):
  | { ok: true; challenge: ProbeChallenge }
  | { ok: false; reason: string } {
  if (!rawTelemetry || typeof rawTelemetry !== 'object' || Array.isArray(rawTelemetry)) {
    return { ok: false, reason: 'بيانات الفحص الأمني مفقودة أو تم تعطيلها.' };
  }

  const obj = rawTelemetry as Record<string, unknown>;
  const httpSamples = Array.isArray(obj.httpSamples)
    ? obj.httpSamples.filter((v) => Number.isFinite(Number(v)))
    : [];
  if (httpSamples.length === 0) {
    return { ok: false, reason: 'تعذّر إتمام فحص HTTP الأمني.' };
  }

  const timezone = safeStr(obj.timezone, 80);
  if (!timezone || timezone === 'unknown') {
    return { ok: false, reason: 'تعذّر التحقق من المنطقة الزمنية للمتصفح.' };
  }

  return verifyAndConsumeChallenge(challengeToken, clientIp);
}

interface IpIntelResult {
  geoCountry: string | null;
  ipTimezone: string | null;
  asnOrg: string | null;
  ipReputation: string | null;
  ipNetworkType: string | null;
}

const ipIntelCache = new Map<string, { value: IpIntelResult; expiresAt: number }>();
const IP_INTEL_TTL_MS = 60 * 60 * 1000;

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip || ip === 'unknown' || ip === 'localhost' || ip === '::1') return true;
  if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

async function lookupIpIntel(ip: string): Promise<IpIntelResult | null> {
  if (!isValidIp(ip) || isPrivateOrLocalIp(ip)) return null;

  const cached = ipIntelCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode,timezone,isp,org,as,mobile,proxy,hosting`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      countryCode?: string;
      timezone?: string;
      isp?: string;
      org?: string;
      as?: string;
      mobile?: boolean;
      proxy?: boolean;
      hosting?: boolean;
    };
    if (data.status !== 'success') return null;

    let ipReputation = 'Clean';
    if (data.proxy && data.hosting) ipReputation = 'Proxy / Hosting';
    else if (data.proxy) ipReputation = 'Proxy / VPN';
    else if (data.hosting) ipReputation = 'Hosting';

    let ipNetworkType = 'Residential';
    if (data.hosting || data.proxy) ipNetworkType = 'Datacenter / Corporate';
    else if (data.mobile) ipNetworkType = 'Mobile';

    const asnLabel = [data.as, data.isp || data.org].filter(Boolean).join(' · ') || null;
    const value: IpIntelResult = {
      geoCountry: data.countryCode || null,
      ipTimezone: data.timezone || null,
      asnOrg: asnLabel ? asnLabel.slice(0, 140) : null,
      ipReputation,
      ipNetworkType,
    };

    ipIntelCache.set(ip, { value, expiresAt: Date.now() + IP_INTEL_TTL_MS });
    if (ipIntelCache.size > 1000) {
      const oldestKey = ipIntelCache.keys().next().value;
      if (oldestKey) ipIntelCache.delete(oldestKey);
    }
    return value;
  } catch {
    return null;
  }
}

function inspectServerRequest(req: Request, attemptsLast5Min: number): ServerNetworkObservation {
  const { ip, hops } = extractClientIp(req);
  const proxyHeaderNames = [
    'via',
    'proxy-connection',
    'x-proxy-id',
    'x-proxy-user-ip',
    'client-ip',
    'x-originating-ip',
  ];
  const foundHeaders = proxyHeaderNames.filter((h) => Boolean(headerStr(req, h)));

  return {
    clientIp: ip,
    ipVersion: ip.includes(':') ? 'IPv6' : 'IPv4',
    remotePort: req.socket.remotePort ?? null,
    httpVersion: req.httpVersion || '1.1',
    proxyHeadersFound: foundHeaders,
    forwardedForHops: hops,
    upstreamFingerprint: {
      p0fOs: headerStr(req, 'x-p0f-os') || null,
      tcpTtl: headerStr(req, 'x-tcp-ttl') || null,
      ja4: headerStr(req, 'x-ja4') || null,
      ja3: headerStr(req, 'x-ja3') || null,
      geoCountry: headerStr(req, 'cf-ipcountry') || headerStr(req, 'x-geo-country') || null,
      asnOrg: headerStr(req, 'x-asn-org') || null,
      dnsResolverType: headerStr(req, 'x-dns-resolver-type') || null,
      dnsResolverName: headerStr(req, 'x-dns-resolver') || headerStr(req, 'x-dns-asn') || null,
      ipReputation: headerStr(req, 'x-ip-reputation') || null,
      ipNetworkType: headerStr(req, 'x-ip-type') || headerStr(req, 'x-asn-type') || null,
      ipTimezone: headerStr(req, 'x-geo-timezone') || null,
    },
    acceptLanguage: headerStr(req, 'accept-language').slice(0, 120),
    userAgent: headerStr(req, 'user-agent').slice(0, 260),
    secChUa: headerStr(req, 'sec-ch-ua').slice(0, 200),
    secChUaMobile: headerStr(req, 'sec-ch-ua-mobile').slice(0, 20),
    attemptsLast5Min,
  };
}

function sanitizeTelemetry(raw: unknown): ClientProbeTelemetry {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const sanitizeArray = (arr: unknown): number[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .slice(0, 12)
      .map((v) => optNumber(v, 0, 15000))
      .filter((v): v is number => v !== null);
  };

  const handshakeSource =
    obj.handshakeSource === 'resource' || obj.handshakeSource === 'navigation'
      ? obj.handshakeSource
      : 'none';

  return {
    wssRttMedianMs: optNumber(obj.wssRttMedianMs, 0, 15000),
    wssRttJitterMs: optNumber(obj.wssRttJitterMs, 0, 15000),
    wssSamples: sanitizeArray(obj.wssSamples),
    wssConnected: Boolean(obj.wssConnected),
    httpRttMedianMs: optNumber(obj.httpRttMedianMs, 0, 15000),
    httpSamples: sanitizeArray(obj.httpSamples),
    tcpHandshakeMs: optNumber(obj.tcpHandshakeMs, 0, 15000),
    tlsHandshakeMs: optNumber(obj.tlsHandshakeMs, 0, 15000),
    handshakeSource,
    dnsLookupMs: optNumber(obj.dnsLookupMs, 0, 15000),
    ttfbMs: optNumber(obj.ttfbMs, 0, 15000),
    nextHopProtocol: safeStr(obj.nextHopProtocol, 32) || 'unknown',
    http3Supported: typeof obj.http3Supported === 'boolean' ? obj.http3Supported : null,
    resourceTimingAvailable: Boolean(obj.resourceTimingAvailable),
    webrtcAvailable: Boolean(obj.webrtcAvailable),
    webrtcHostCandidates: clampNumber(obj.webrtcHostCandidates, 0, 50, 0),
    webrtcSrflxCandidates: clampNumber(obj.webrtcSrflxCandidates, 0, 50, 0),
    webrtcRelayCandidates: clampNumber(obj.webrtcRelayCandidates, 0, 50, 0),
    webrtcPublicIps: Array.isArray(obj.webrtcPublicIps)
      ? obj.webrtcPublicIps
          .slice(0, 6)
          .map((ip) => safeStr(ip, 64))
          .filter(isValidIp)
      : [],
    webrtcError: obj.webrtcError ? safeStr(obj.webrtcError, 120) : null,
    timezone: safeStr(obj.timezone, 80) || 'unknown',
    timezoneOffsetMin: clampNumber(obj.timezoneOffsetMin, -840, 840, 0),
    languages: Array.isArray(obj.languages)
      ? obj.languages.slice(0, 8).map((l) => safeStr(l, 24)).filter(Boolean)
      : [],
    webdriver: Boolean(obj.webdriver),
    hardwareConcurrency: optNumber(obj.hardwareConcurrency, 1, 256),
    deviceMemory: optNumber(obj.deviceMemory, 0.25, 512),
    screenResolution: safeStr(obj.screenResolution, 32),
    colorDepth: optNumber(obj.colorDepth, 1, 64),
    devicePixelRatio: optNumber(obj.devicePixelRatio, 0.25, 8),
    webglVendor: safeStr(obj.webglVendor, 120),
    webglRenderer: safeStr(obj.webglRenderer, 180),
    isSoftwareRenderer: Boolean(obj.isSoftwareRenderer),
    probeDurationMs: clampNumber(obj.probeDurationMs, 0, 30000, 0),
    httpError: obj.httpError ? safeStr(obj.httpError, 160) : null,
    httpStatusLast: optNumber(obj.httpStatusLast, 100, 599),
    httpRetryUsed: Boolean(obj.httpRetryUsed),
    wssError: obj.wssError ? safeStr(obj.wssError, 160) : null,
    wssCloseCode: optNumber(obj.wssCloseCode, 1000, 4999),
    wssRetryUsed: Boolean(obj.wssRetryUsed),
    observedHttpIp:
      obj.observedHttpIp && isValidIp(safeStr(obj.observedHttpIp, 64))
        ? safeStr(obj.observedHttpIp, 64)
        : null,
    simulatedProfile: 'none',
  };
}

// Express App & HTTP Server
const app = express();
app.use(express.json({ limit: '128kb' }));

const server = http.createServer(app);

// WebSocket Servers (noServer mode for /ws/probe and /ws/dashboard)
const probeWss = new WebSocketServer({ noServer: true });
const dashboardWss = new WebSocketServer({ noServer: true });
const authedDashboardClients = new Set<WebSocket>();

function broadcastDashboard(event: string, payload: unknown) {
  const msg = JSON.stringify({ event, payload });
  for (const ws of authedDashboardClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

probeWss.on('connection', (ws, req) => {
  const { ip: wsIp } = extractClientIp(req);
  let activeChallenge: ProbeChallenge | null = null;
  const serverPingSentAt = new Map<number, number>();
  let serverPingSeq = 0;

  const sendNextServerPing = () => {
    if (!activeChallenge || ws.readyState !== WebSocket.OPEN) return;
    if (serverPingSeq >= 4) return;
    serverPingSeq += 1;
    const now = performance.now();
    serverPingSentAt.set(serverPingSeq, now);
    ws.send(
      JSON.stringify({
        type: 'server_ping',
        seq: serverPingSeq,
        serverTs: Date.now(),
      })
    );
  };

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        seq?: number;
        clientTs?: number;
        challengeToken?: string;
      };

      if (msg.type === 'init' && typeof msg.challengeToken === 'string') {
        cleanupProbeChallenges();
        const ch = probeChallenges.get(msg.challengeToken);
        if (ch && !ch.consumed && ch.expiresAt > Date.now() && ch.ip === wsIp) {
          activeChallenge = ch;
          ch.wsOpened = true;
          serverPingSeq = 0;
          serverPingSentAt.clear();
          ch.serverWsSamples = [];
          sendNextServerPing();
        } else {
          ws.send(JSON.stringify({ type: 'init:error' }));
        }
        return;
      }

      if (msg.type === 'server_pong' && typeof msg.seq === 'number' && activeChallenge) {
        const started = serverPingSentAt.get(msg.seq);
        if (started !== undefined) {
          const rtt = Math.round((performance.now() - started) * 10) / 10;
          if (activeChallenge.serverWsSamples.length < 12) {
            activeChallenge.serverWsSamples.push(rtt);
          }
        }
        if (serverPingSeq < 4) {
          sendNextServerPing();
        } else {
          ws.send(JSON.stringify({ type: 'server_probe_done' }));
        }
        return;
      }

      if (msg.type === 'ping') {
        ws.send(
          JSON.stringify({
            type: 'pong',
            seq: typeof msg.seq === 'number' ? msg.seq : 0,
            clientTs: typeof msg.clientTs === 'number' ? msg.clientTs : 0,
            serverTs: Date.now(),
          })
        );
      }
    } catch {
      // Ignore malformed probe packets
    }
  });
});

dashboardWss.on('connection', (ws) => {
  let authenticated = false;
  const authTimeout = setTimeout(() => {
    if (!authenticated) {
      ws.close(4401, 'Unauthorized');
    }
  }, 5000);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
      if (!authenticated && msg.type === 'auth') {
        if (verifySessionToken(msg.token || '')) {
          authenticated = true;
          clearTimeout(authTimeout);
          authedDashboardClients.add(ws);
          ws.send(JSON.stringify({ event: 'auth:ok', payload: { connected: true } }));
        } else {
          ws.close(4401, 'Unauthorized');
        }
      }
    } catch {
      ws.close(4400, 'Bad message');
    }
  });

  ws.on('close', () => {
    clearTimeout(authTimeout);
    authedDashboardClients.delete(ws);
  });
});

server.on('upgrade', (req, socket, head) => {
  let pathname = '';
  try {
    pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
  } catch {
    socket.destroy();
    return;
  }

  if (pathname === '/ws/probe') {
    probeWss.handleUpgrade(req, socket, head, (ws) => {
      probeWss.emit('connection', ws, req);
    });
  } else if (pathname === '/ws/dashboard') {
    dashboardWss.handleUpgrade(req, socket, head, (ws) => {
      dashboardWss.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

// ---- Public Silent Probe Routes ----
app.get('/api/probe/challenge', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const { ip } = extractClientIp(req);
  const challenge = createProbeChallenge(ip);
  res.json({
    challengeToken: challenge.token,
    expiresAt: challenge.expiresAt,
  });
});

app.get('/api/user/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = getUserSession(req);
  if (!session) {
    res.status(401).json({ authenticated: false });
    return;
  }
  res.json({
    authenticated: true,
    user: {
      id: session.userId,
      fullName: session.fullName,
      email: session.email,
    },
  });
});

app.get('/api/probe/ping', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Timing-Allow-Origin', req.headers.origin || '*');
  res.json({
    ok: true,
    serverTs: Date.now(),
    httpVersion: req.httpVersion || '1.1',
  });
});

app.get('/api/probe/headers', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const obs = inspectServerRequest(req, 0);
  res.json({
    clientIp: obs.clientIp,
    ipVersion: obs.ipVersion,
    httpVersion: obs.httpVersion,
  });
});

// ---- Public Registration Route (silent checks + authoritative block/redirect) ----
app.post('/api/register', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const fullName = safeStr(body.fullName, 100);
  const email = safeStr(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفان على الأقل).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صالح.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون بين 6 و128 حرفاً.' });
    return;
  }

  if (store.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'هذا البريد الإلكتروني مسجّل بالفعل.' });
    return;
  }

  const { ip } = extractClientIp(req);
  const attempts = recordAndCountAttempts(ip);
  const obs = inspectServerRequest(req, attempts);
  const challengeToken = safeStr(body.challengeToken, 128);
  const probeCheck = validateFailClosedTelemetry(body.telemetry, challengeToken, obs.clientIp);
  const telemetry = sanitizeTelemetry(body.telemetry);

  if (!probeCheck.ok) {
    const blockedEvent: RegistrationEvent = {
      id: `evt_${crypto.randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
      fullName,
      email,
      decision: 'block',
      source: 'register',
      overrideApplied: null,
      score: 100,
      blockThresholdUsed: store.rules.blockThreshold,
      reviewThresholdUsed: store.rules.reviewThreshold,
      testMode: false,
      testProfile: 'none',
      clientIp: obs.clientIp,
      userAgent: obs.userAgent,
      protocol: telemetry.nextHopProtocol || obs.httpVersion,
      wssMedianMs: telemetry.wssRttMedianMs,
      httpMedianMs: telemetry.httpRttMedianMs,
      tcpHandshakeMs: telemetry.tcpHandshakeMs,
      tlsHandshakeMs: telemetry.tlsHandshakeMs,
      signals: [
        {
          id: 'wss_tcp_delta',
          label: 'سلامة فحص الاتصال',
          englishName: 'Probe Integrity Check',
          verdict: 'Blocked',
          category: 'core',
          status: 'risk',
          scoreAdded: 100,
          maxWeight: 100,
          summary: probeCheck.reason,
          detail: 'تم رفض الطلب تلقائياً لعدم اكتمال التحقق الأمني على الخادم (Fail-Closed).',
        },
      ],
      serverObservation: obs,
      clientTelemetry: telemetry,
    };
    store.events.unshift(blockedEvent);
    if (store.events.length > 500) store.events = store.events.slice(0, 500);
    saveStore();
    broadcastDashboard('event:created', blockedEvent);

    res.status(403).json({
      decision: 'block',
      message: `${probeCheck.reason} يرجى تعطيل أدوات الحجب أو إضافات الخصوصية والمحاولة مرة أخرى.`,
    });
    return;
  }

  // Override client-supplied WebSocket metrics with authoritative server-measured RTT samples
  telemetry.wssConnected = true;
  telemetry.wssSamples = [...probeCheck.challenge.serverWsSamples];
  telemetry.wssRttMedianMs = computeMedian(probeCheck.challenge.serverWsSamples);
  telemetry.wssRttJitterMs = computeJitter(probeCheck.challenge.serverWsSamples);

  // Enrich missing upstream headers using cached server-side IP intelligence lookup
  const fp = obs.upstreamFingerprint;
  if (!fp.geoCountry || !fp.ipReputation || !fp.ipNetworkType || !fp.ipTimezone) {
    const intel = await lookupIpIntel(obs.clientIp);
    if (intel) {
      fp.geoCountry = fp.geoCountry || intel.geoCountry;
      fp.ipTimezone = fp.ipTimezone || intel.ipTimezone;
      fp.asnOrg = fp.asnOrg || intel.asnOrg;
      fp.ipReputation = fp.ipReputation || intel.ipReputation;
      fp.ipNetworkType = fp.ipNetworkType || intel.ipNetworkType;
    }
  }

  // Authoritative single-service decision engine
  const evaluation = evaluateRegistrationDecision(telemetry, obs, store.rules);
  let decision: Decision = evaluation.decision;
  let overrideApplied: 'allow' | 'block' | null = null;

  const override = store.overrides.find((o) => o.ip === obs.clientIp);
  if (override) {
    overrideApplied = override.action;
    decision = override.action;
  }

  const event: RegistrationEvent = {
    id: `evt_${crypto.randomUUID().slice(0, 12)}`,
    createdAt: new Date().toISOString(),
    fullName,
    email,
    decision,
    source: 'register',
    overrideApplied,
    score: evaluation.score,
    blockThresholdUsed: store.rules.blockThreshold,
    reviewThresholdUsed: store.rules.reviewThreshold,
    testMode: false,
    testProfile: 'none',
    clientIp: obs.clientIp,
    userAgent: obs.userAgent,
    protocol: telemetry.nextHopProtocol || obs.httpVersion,
    wssMedianMs: telemetry.wssRttMedianMs,
    httpMedianMs: telemetry.httpRttMedianMs,
    tcpHandshakeMs: telemetry.tcpHandshakeMs,
    tlsHandshakeMs: telemetry.tlsHandshakeMs,
    signals: evaluation.signals,
    serverObservation: obs,
    clientTelemetry: telemetry,
  };

  store.events.unshift(event);
  if (store.events.length > 500) {
    store.events = store.events.slice(0, 500);
  }

  let createdUser: StoredUser | null = null;
  if (decision === 'allow') {
    const pw = hashPassword(password);
    createdUser = {
      id: `usr_${crypto.randomUUID().slice(0, 10)}`,
      fullName,
      email,
      passwordSalt: pw.salt,
      passwordHash: pw.hash,
      createdAt: event.createdAt,
      eventId: event.id,
    };
    store.users.unshift(createdUser);
    if (store.users.length > 500) store.users = store.users.slice(0, 500);
  }

  saveStore();
  broadcastDashboard('event:created', event);

  // Clean public response — never exposes raw scores, rules, or internal telemetry
  if (decision === 'block') {
    res.status(403).json({
      decision: 'block',
      message:
        'تعذّر إتمام التسجيل بسبب فحص الأمان. يرجى إيقاف أي VPN أو Proxy والمحاولة من اتصال مباشر.',
    });
    return;
  }

  if (decision === 'review') {
    res.status(202).json({
      decision: 'review',
      message: 'تم استلام طلب التسجيل بنجاح وهو قيد المراجعة الأمنية حالياً.',
    });
    return;
  }

  if (createdUser) {
    setUserSessionCookie(req, res, createUserSessionToken(createdUser));
  }

  const safeRedirectUrl = validateRedirectUrl(store.settings.redirectUrl, DEFAULT_REDIRECT_URL);
  res.status(201).json({
    decision: 'allow',
    message: 'تم إنشاء حسابك بنجاح، جاري تحويلك الآن...',
    redirectUrl: safeRedirectUrl,
  });
});

// ---- Protected Offer Wall Access Route (requires authenticated session + verified probe) ----
app.post('/api/wall/access', async (req, res) => {
  const session = getUserSession(req);
  if (!session) {
    res.status(401).json({
      decision: 'block',
      message: 'يلزم إتمام التسجيل بنجاح أولاً للوصول إلى الحائط.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const wallId = safeStr(body.wallId, 40).toLowerCase() || 'partner_wall';
  const mode = body.mode === 'background' ? 'background' : 'click';

  const fullName = session.fullName;
  const email = session.email;
  const { ip } = extractClientIp(req);

  const bgAttempts =
    mode === 'background' ? recordAndCountAttempts(ip, wallBgAttemptLog) : 0;
  if (mode === 'background' && bgAttempts > WALL_BG_MAX_PER_5MIN) {
    res.status(429).json({
      decision: 'block',
      message: 'تم تجاوز الحد المسموح لفحوصات الأمان.',
    });
    return;
  }

  // Only count click checks toward velocity so normal background heartbeats never trigger false rate-blocks
  const attempts =
    mode === 'click'
      ? recordAndCountAttempts(ip)
      : (attemptLog.get(ip) ?? []).filter((t) => Date.now() - t < FIVE_MIN_MS).length;
  const obs = inspectServerRequest(req, attempts);
  const challengeToken = safeStr(body.challengeToken, 128);
  const probeCheck = validateFailClosedTelemetry(body.telemetry, challengeToken, obs.clientIp);
  const telemetry = sanitizeTelemetry(body.telemetry);

  if (!probeCheck.ok) {
    const blockedEvent: RegistrationEvent = {
      id: `wal_${crypto.randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
      fullName,
      email,
      decision: 'block',
      source: 'wall',
      wallId: wallId === 'partner_wall' ? 'Hang My Ads' : wallId,
      overrideApplied: null,
      score: 100,
      blockThresholdUsed: store.rules.blockThreshold,
      reviewThresholdUsed: store.rules.reviewThreshold,
      testMode: false,
      testProfile: 'none',
      clientIp: obs.clientIp,
      userAgent: obs.userAgent,
      protocol: telemetry.nextHopProtocol || obs.httpVersion,
      wssMedianMs: telemetry.wssRttMedianMs,
      httpMedianMs: telemetry.httpRttMedianMs,
      tcpHandshakeMs: telemetry.tcpHandshakeMs,
      tlsHandshakeMs: telemetry.tlsHandshakeMs,
      signals: [
        {
          id: 'wss_tcp_delta',
          label: 'سلامة فحص الاتصال',
          englishName: 'Probe Integrity Check',
          verdict: 'Blocked',
          category: 'core',
          status: 'risk',
          scoreAdded: 100,
          maxWeight: 100,
          summary: probeCheck.reason,
          detail: 'تم إيقاف فتح الحائط تلقائياً لعدم اكتمال التحقق الأمني على الخادم (Fail-Closed).',
        },
      ],
      serverObservation: obs,
      clientTelemetry: telemetry,
    };
    store.events.unshift(blockedEvent);
    if (store.events.length > 500) store.events = store.events.slice(0, 500);
    saveStore();
    broadcastDashboard('event:created', blockedEvent);

    res.status(403).json({
      decision: 'block',
      message: probeCheck.reason,
    });
    return;
  }

  // Override client-supplied WebSocket metrics with authoritative server-measured RTT samples
  telemetry.wssConnected = true;
  telemetry.wssSamples = [...probeCheck.challenge.serverWsSamples];
  telemetry.wssRttMedianMs = computeMedian(probeCheck.challenge.serverWsSamples);
  telemetry.wssRttJitterMs = computeJitter(probeCheck.challenge.serverWsSamples);

  const fp = obs.upstreamFingerprint;
  if (!fp.geoCountry || !fp.ipReputation || !fp.ipNetworkType || !fp.ipTimezone) {
    const intel = await lookupIpIntel(obs.clientIp);
    if (intel) {
      fp.geoCountry = fp.geoCountry || intel.geoCountry;
      fp.ipTimezone = fp.ipTimezone || intel.ipTimezone;
      fp.asnOrg = fp.asnOrg || intel.asnOrg;
      fp.ipReputation = fp.ipReputation || intel.ipReputation;
      fp.ipNetworkType = fp.ipNetworkType || intel.ipNetworkType;
    }
  }

  const evaluation = evaluateRegistrationDecision(telemetry, obs, store.rules);
  let decision: Decision = evaluation.decision;
  let overrideApplied: 'allow' | 'block' | null = null;

  const override = store.overrides.find((o) => o.ip === obs.clientIp);
  if (override) {
    overrideApplied = override.action;
    decision = override.action;
  }

  // Always log click checks, and log background checks whenever blocked/review is detected
  if (mode === 'click' || decision !== 'allow') {
    const event: RegistrationEvent = {
      id: `wal_${crypto.randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
      fullName,
      email,
      decision,
      source: 'wall',
      wallId: wallId === 'partner_wall' ? 'Hang My Ads' : wallId,
      overrideApplied,
      score: evaluation.score,
      blockThresholdUsed: store.rules.blockThreshold,
      reviewThresholdUsed: store.rules.reviewThreshold,
      testMode: false,
      testProfile: 'none',
      clientIp: obs.clientIp,
      userAgent: obs.userAgent,
      protocol: telemetry.nextHopProtocol || obs.httpVersion,
      wssMedianMs: telemetry.wssRttMedianMs,
      httpMedianMs: telemetry.httpRttMedianMs,
      tcpHandshakeMs: telemetry.tcpHandshakeMs,
      tlsHandshakeMs: telemetry.tlsHandshakeMs,
      signals: evaluation.signals,
      serverObservation: obs,
      clientTelemetry: telemetry,
    };

    store.events.unshift(event);
    if (store.events.length > 500) {
      store.events = store.events.slice(0, 500);
    }
    saveStore();
    broadcastDashboard('event:created', event);
  }

  if (decision === 'block') {
    res.status(403).json({
      decision: 'block',
      message: 'أنت في VPN',
    });
    return;
  }

  if (decision === 'review') {
    res.status(202).json({
      decision: 'review',
      message: 'تم رصد اشتباه في الاتصال — تم إيقاف فتح الحائط مؤقتاً للمراجعة الأمنية.',
    });
    return;
  }

  if (mode === 'background') {
    res.status(200).json({
      decision: 'allow',
      message: 'OK',
    });
    return;
  }

  const safeWallLink = validateWallLink(store.settings.wallLink, DEFAULT_WALL_LINK);
  res.status(200).json({
    decision: 'allow',
    message: 'OK',
    wallLink: safeWallLink,
  });
});

// ---- Admin Auth Routes ----
app.get('/api/admin/status', (req, res) => {
  const token = extractBearer(req);
  const authenticated = verifySessionToken(token);
  res.json({
    configured: isAdminConfigured(),
    needsSetup: !isAdminConfigured(),
    usesEnvPasscode: ENV_ADMIN_PASSCODE.length > 0,
    authenticated,
  });
});

app.post('/api/admin/setup', (req, res) => {
  if (isAdminConfigured()) {
    res.status(409).json({ error: 'تم إعداد كلمة مرور المشرف بالفعل.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'اختر كلمة مرور من 6 أحرف على الأقل.' });
    return;
  }
  const { salt, hash } = hashPassword(password);
  store.admin = { salt, hash, createdAt: new Date().toISOString() };
  saveStore();
  res.status(201).json({ token: createSessionToken() });
});

app.post('/api/admin/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!isAdminConfigured()) {
    res.status(400).json({ error: 'يرجى إعداد كلمة مرور المشرف أولاً.' });
    return;
  }
  let ok = false;
  if (ENV_ADMIN_PASSCODE.length > 0) {
    ok = timingSafeStringEqual(password, ENV_ADMIN_PASSCODE);
  } else if (store.admin) {
    ok = verifyPassword(password, store.admin.salt, store.admin.hash);
  }

  if (!ok) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
    return;
  }
  res.json({ token: createSessionToken() });
});

// ---- Protected Dashboard & Users Management Routes ----
app.get('/api/dashboard/state', requireAdmin, (_req, res) => {
  res.json({
    events: store.events,
    rules: store.rules,
    overrides: store.overrides,
    settings: store.settings,
    registeredUsersCount: store.users.length,
  });
});

app.patch('/api/settings', requireAdmin, (req, res) => {
  const nextSettings: ShieldSettings = {
    redirectUrl: store.settings.redirectUrl,
    wallLink: store.settings.wallLink,
  };

  if (req.body?.redirectUrl !== undefined) {
    const rawRedirect = safeStr(req.body.redirectUrl, 500);
    if (!rawRedirect) {
      res.status(400).json({ error: 'يرجى إدخال رابط تحويل صالح.' });
      return;
    }
    if (rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.includes('\\')) {
      nextSettings.redirectUrl = rawRedirect;
    } else {
      try {
        const parsed = new URL(rawRedirect);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          res.status(400).json({ error: 'يجب أن يبدأ رابط التحويل بـ / أو https:// أو http://' });
          return;
        }
        nextSettings.redirectUrl = parsed.toString();
      } catch {
        res.status(400).json({ error: 'صيغة رابط التحويل غير صالحة.' });
        return;
      }
    }
  }

  if (req.body?.wallLink !== undefined) {
    const rawWall = safeStr(req.body.wallLink, 1000);
    if (!rawWall) {
      res.status(400).json({ error: 'يرجى إدخال رابط الحائط (WALL_LINK).' });
      return;
    }
    try {
      const parsed = new URL(rawWall);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        res.status(400).json({ error: 'يجب أن يبدأ رابط الحائط بـ https:// أو http://' });
        return;
      }
      nextSettings.wallLink = parsed.toString();
    } catch {
      res.status(400).json({ error: 'صيغة رابط الحائط غير صالحة.' });
      return;
    }
  }

  store.settings = nextSettings;
  saveStore();
  broadcastDashboard('settings:updated', store.settings);
  res.json(store.settings);
});

app.patch('/api/rules', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Partial<ShieldRulesConfig>;
  const blockThreshold = clampNumber(body.blockThreshold, 10, 100, store.rules.blockThreshold);
  const reviewThreshold = clampNumber(
    body.reviewThreshold,
    5,
    Math.max(5, blockThreshold - 5),
    store.rules.reviewThreshold
  );
  const autoBlockEnabled =
    typeof body.autoBlockEnabled === 'boolean'
      ? body.autoBlockEnabled
      : store.rules.autoBlockEnabled;

  const incomingSignals = Array.isArray(body.signals) ? body.signals : store.rules.signals;
  const updatedSignals = DEFAULT_RULES_CONFIG.signals.map((def) => {
    const found = incomingSignals.find((s) => s.id === def.id);
    if (!found) {
      const existing = store.rules.signals.find((s) => s.id === def.id);
      return existing ? { ...existing } : { ...def };
    }
    return {
      ...def,
      enabled: Boolean(found.enabled),
      weight: clampNumber(found.weight, 0, 60, def.weight),
    };
  });

  store.rules = {
    blockThreshold,
    reviewThreshold,
    autoBlockEnabled,
    signals: updatedSignals,
  };
  saveStore();
  broadcastDashboard('rules:updated', store.rules);
  res.json(store.rules);
});

app.patch('/api/events/:id/decision', requireAdmin, (req, res) => {
  const id = safeStr(req.params.id, 64);
  const nextDecision = req.body?.decision;
  if (nextDecision !== 'allow' && nextDecision !== 'review' && nextDecision !== 'block') {
    res.status(400).json({ error: 'القرار غير صالح.' });
    return;
  }

  const target = store.events.find((e) => e.id === id);
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  target.decision = nextDecision;
  target.overrideApplied = nextDecision === 'review' ? null : nextDecision;
  saveStore();
  broadcastDashboard('event:updated', target);
  res.json(target);
});

app.delete('/api/events/:id', requireAdmin, (req, res) => {
  const id = safeStr(req.params.id, 64);
  const before = store.events.length;
  store.events = store.events.filter((e) => e.id !== id);
  store.users = store.users.filter((u) => u.eventId !== id);
  if (store.events.length === before) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  saveStore();
  broadcastDashboard('event:deleted', { id });
  res.json({ ok: true, id });
});

app.post('/api/overrides', requireAdmin, (req, res) => {
  const ip = safeStr(req.body?.ip, 64);
  const action = req.body?.action === 'allow' || req.body?.action === 'block' ? req.body.action : null;
  const note = safeStr(req.body?.note, 140);

  if (!isValidIp(ip)) {
    res.status(400).json({ error: 'عنوان IP غير صالح.' });
    return;
  }
  if (!action) {
    res.status(400).json({ error: 'اختر إجراء allow أو block.' });
    return;
  }

  const next: IpOverride = {
    ip,
    action,
    note,
    createdAt: new Date().toISOString(),
  };
  store.overrides = [next, ...store.overrides.filter((o) => o.ip !== ip)];
  saveStore();
  broadcastDashboard('overrides:updated', store.overrides);
  res.status(201).json(store.overrides);
});

app.delete('/api/overrides/:ip', requireAdmin, (req, res) => {
  const ip = safeStr(req.params.ip, 64);
  store.overrides = store.overrides.filter((o) => o.ip !== ip);
  saveStore();
  broadcastDashboard('overrides:updated', store.overrides);
  res.json(store.overrides);
});

app.delete('/api/events', requireAdmin, (_req, res) => {
  store.events = [];
  store.users = [];
  saveStore();
  broadcastDashboard('events:cleared', { clearedAt: new Date().toISOString() });
  res.json({ ok: true });
});

async function startServer() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

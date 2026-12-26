import crypto from 'node:crypto';
import { getConfig } from './config.mjs';
import { apiError, checkHttps } from './http.mjs';

const COOKIE_NAME = 'im_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const dk = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${dk}`;
}

export function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const expected = Buffer.from(hex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function sign(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken({ uid, role }) {
  const { authSecret, sessionTtlSeconds } = getConfig();
  const now = Math.floor(Date.now() / 1000);
  const safeRole = ['admin', 'branch', 'guest'].includes(role) ? role : 'branch';
  const payload = {
    uid: String(uid).toUpperCase(),
    role: safeRole,
    iat: now,
    exp: now + sessionTtlSeconds
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = sign(payloadB64, authSecret);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payloadB64 || !sig) return null;

  const { authSecret } = getConfig();
  const expectedSig = sign(payloadB64, authSecret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (!payload?.uid || !payload?.role || !payload?.exp || payload.exp < now) return null;
    if (!['admin', 'branch', 'guest'].includes(payload.role)) return null;
    return { uid: String(payload.uid), role: payload.role, exp: payload.exp };
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getSession(req) {
  const cookies = parseCookies(req.headers.get('cookie') || '');
  return verifySessionToken(cookies[COOKIE_NAME]);
}

export function makeSessionCookie(token, req) {
  const { sessionTtlSeconds } = getConfig();
  const secure = checkHttps(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionTtlSeconds}${secure}`;
}

export function makeClearSessionCookie(req) {
  const secure = checkHttps(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function maskAcNo(ac) {
  const s = String(ac ?? '').trim();
  if (!s || s === '-') return '-';
  if (s.length <= 4) return '••••';
  return '••••' + s.slice(-4);
}

export function requireAuth(req, { adminOnly = false, allowGuest = false } = {}) {
  const session = getSession(req);
  if (!session) {
    return { response: apiError('Please sign in to continue.', 401) };
  }
  if (adminOnly && session.role !== 'admin') {
    return { response: apiError('Administrator access required.', 403) };
  }
  if (!allowGuest && session.role === 'guest') {
    return { response: apiError('Sign in with an authorised account to perform this action.', 403) };
  }
  return { user: session };
}

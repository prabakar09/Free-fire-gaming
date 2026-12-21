import crypto from 'node:crypto';
import { ADMIN_COOKIE_NAME, RECEIPT_TTL_MS, SESSION_SECRET, SESSION_TTL_MS } from './config.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const candidateBuffer = crypto.scryptSync(password, salt, 64);
  const originalBuffer = Buffer.from(originalHex, 'hex');
  if (candidateBuffer.length !== originalBuffer.length) return false;
  return crypto.timingSafeEqual(candidateBuffer, originalBuffer);
}

function signPayload(payloadObj, ttlMs) {
  const fullPayload = {
    ...payloadObj,
    exp: Date.now() + ttlMs
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createAdminSessionToken(admin) {
  return signPayload(
    {
      typ: 'admin',
      sub: admin.id,
      username: admin.username
    },
    SESSION_TTL_MS
  );
}

export function verifyAdminSessionToken(token) {
  const payload = verifySignedToken(token);
  if (!payload || payload.typ !== 'admin' || !payload.sub) return null;
  return payload;
}

export function createReceiptToken(registrationCode) {
  return signPayload(
    {
      typ: 'receipt',
      code: registrationCode
    },
    RECEIPT_TTL_MS
  );
}

export function verifyReceiptToken(token, expectedCode) {
  const payload = verifySignedToken(token);
  if (!payload || payload.typ !== 'receipt' || !payload.code) return false;
  return payload.code === expectedCode;
}

export function parseCookies(req) {
  const header = req.headers?.cookie;
  const cookies = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function getAdminTokenFromRequest(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  if (cookies[ADMIN_COOKIE_NAME]) {
    return cookies[ADMIN_COOKIE_NAME];
  }
  return null;
}

function getCookieFlags() {
  const isProdHttps =
    process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIE !== 'true';
  return {
    httpOnly: true,
    sameSite: isProdHttps ? 'none' : 'lax',
    secure: isProdHttps,
    path: '/'
  };
}

export function setAdminCookie(res, token) {
  res.cookie(ADMIN_COOKIE_NAME, token, {
    ...getCookieFlags(),
    maxAge: SESSION_TTL_MS
  });
}

export function clearAdminCookie(res) {
  res.clearCookie(ADMIN_COOKIE_NAME, getCookieFlags());
}

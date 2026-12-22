import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DIST_DIR = path.join(ROOT_DIR, 'dist');
export const CLIENT_PUBLIC_DIR = path.join(ROOT_DIR, 'client', 'public');

export const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
export const IS_POSTGRES = Boolean(DATABASE_URL);
export const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT_DIR, 'data');
export const STORAGE_DIR = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.join(ROOT_DIR, 'storage');
export const SCREENSHOTS_DIR = path.join(STORAGE_DIR, 'screenshots');
export const QR_DIR = path.join(STORAGE_DIR, 'qr');
export const MEDIA_DIR = path.join(STORAGE_DIR, 'media');
export const DB_PATH = path.join(DATA_DIR, 'tournament.db');

if (!IS_POSTGRES && !IS_VERCEL) {
  for (const dir of [DATA_DIR, STORAGE_DIR, SCREENSHOTS_DIR, QR_DIR, MEDIA_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export const HAS_SESSION_SECRET_ENV = Boolean(
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
);

function loadOrCreateSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  if (!IS_POSTGRES && !IS_VERCEL) {
    const secretFile = path.join(DATA_DIR, '.session_secret');
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  }
  if (IS_VERCEL) {
    console.warn(
      'Warning: SESSION_SECRET environment variable is not set on Vercel. Admin login requires a persistent SESSION_SECRET (>= 32 chars).'
    );
  } else {
    // Ephemeral fallback only if SESSION_SECRET env var wasn't provided outside Vercel
    console.warn(
      'Warning: SESSION_SECRET environment variable is not set. Set SESSION_SECRET (>= 32 chars) in production.'
    );
  }
  return crypto.randomBytes(48).toString('hex');
}

export function getAllowedCorsOrigins() {
  const raw = process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '';
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export const PORT = Number(process.env.PORT || 3000);
export const SESSION_SECRET = loadOrCreateSessionSecret();
export const ADMIN_COOKIE_NAME = 'pkg_admin_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
export const RECEIPT_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export const DEFAULT_ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
export const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Petaikaran@2026';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import {
  CLIENT_PUBLIC_DIR,
  DATABASE_URL,
  DB_PATH,
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_USERNAME,
  DIST_DIR,
  IS_POSTGRES,
  IS_VERCEL,
  MEDIA_DIR,
  QR_DIR,
  SCREENSHOTS_DIR
} from './config.js';
import { hashPassword } from './auth.js';

const { Pool } = pg;

let pgPool = null;
let sqliteDb = null;
let dbInitPromise = null;
let dbInitialized = false;

const MEDIA_EXT_BY_MIME = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp']
]);

function mimeFromFilename(filename) {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function toIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function parseExtraHighlights(rawJson) {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.label && item.value);
  } catch {
    return [];
  }
}

function generateRegistrationCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PKG-${suffix}`;
}

function resolveDefaultAsset(filename) {
  const distFile = path.join(DIST_DIR, 'images', filename);
  if (fs.existsSync(distFile)) return distFile;
  return path.join(CLIENT_PUBLIC_DIR, 'images', filename);
}

function dirForKind(kind) {
  if (kind === 'qr') return QR_DIR;
  if (kind === 'screenshot') return SCREENSHOTS_DIR;
  return MEDIA_DIR;
}

function columnForKind(kind) {
  if (kind === 'qr') return 'qr_image_filename';
  if (kind === 'banner') return 'banner_image_filename';
  if (kind === 'hero') return 'hero_bg_filename';
  throw new Error(`Unsupported media kind: ${kind}`);
}

export function isPostgresMode() {
  return IS_POSTGRES;
}

export function getSqliteInstance() {
  return sqliteDb;
}

// -------------------- INITIALIZATION --------------------

async function initPostgres() {
  const useSsl = process.env.PGSSLMODE !== 'disable';
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: IS_VERCEL ? 3 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000
  });

  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tournament_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      featured_badge TEXT NOT NULL DEFAULT '',
      hero_pill TEXT NOT NULL DEFAULT 'Official Free Fire Esports Portal',
      hero_description TEXT NOT NULL DEFAULT '',
      match_format TEXT NOT NULL DEFAULT '4-Player Squad',
      verification_label TEXT NOT NULL DEFAULT 'Admin Approved Slots',
      privacy_label TEXT NOT NULL DEFAULT 'Encrypted Roster Shield',
      tournament_title TEXT NOT NULL DEFAULT '',
      tournament_subtitle TEXT NOT NULL DEFAULT '',
      entry_fee TEXT NOT NULL DEFAULT '',
      prize_pool TEXT NOT NULL DEFAULT '',
      first_prize TEXT NOT NULL DEFAULT '',
      second_prize TEXT NOT NULL DEFAULT '',
      third_prize TEXT NOT NULL DEFAULT '',
      tournament_date TEXT NOT NULL DEFAULT '',
      match_timing TEXT NOT NULL DEFAULT '',
      time_zone TEXT NOT NULL DEFAULT 'IST',
      max_slots INTEGER NOT NULL DEFAULT 0,
      registration_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (registration_status IN ('OPEN', 'CLOSED')),
      tournament_active INTEGER NOT NULL DEFAULT 1,
      rules TEXT NOT NULL DEFAULT '',
      upi_id TEXT NOT NULL DEFAULT '',
      extra_highlights_json TEXT NOT NULL DEFAULT '[]',
      qr_image_filename TEXT,
      banner_image_filename TEXT,
      hero_bg_filename TEXT,
      updated_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id SERIAL PRIMARY KEY,
      registration_code TEXT NOT NULL UNIQUE,
      team_name TEXT NOT NULL,
      team_name_normalized TEXT NOT NULL,
      captain_name TEXT NOT NULL,
      captain_phone TEXT NOT NULL,
      captain_phone_normalized TEXT NOT NULL,
      member2_name TEXT NOT NULL,
      member3_name TEXT NOT NULL,
      member4_name TEXT NOT NULL,
      payment_screenshot_filename TEXT,
      utr_number TEXT,
      payment_submitted_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      admin_note TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pg_registrations_status ON registrations(status);
    CREATE INDEX IF NOT EXISTS idx_pg_registrations_team_norm ON registrations(team_name_normalized);
    CREATE INDEX IF NOT EXISTS idx_pg_registrations_phone_norm ON registrations(captain_phone_normalized);

    CREATE TABLE IF NOT EXISTS media_assets (
      asset_key TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );
  `);

  const now = new Date().toISOString();
  const adminRes = await pgPool.query('SELECT COUNT(*)::int AS count FROM admins');
  if (adminRes.rows[0].count === 0) {
    await pgPool.query(
      'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES ($1, $2, $3, $4)',
      [DEFAULT_ADMIN_USERNAME, hashPassword(DEFAULT_ADMIN_PASSWORD), now, now]
    );
  }

  const settingsRes = await pgPool.query('SELECT id FROM tournament_settings WHERE id = 1');
  if (settingsRes.rows.length === 0) {
    await pgPool.query(
      `INSERT INTO tournament_settings (
        id, featured_badge, hero_pill, hero_description,
        match_format, verification_label, privacy_label,
        tournament_title, tournament_subtitle, entry_fee, prize_pool,
        first_prize, second_prize, third_prize,
        tournament_date, match_timing, time_zone,
        max_slots, registration_status, tournament_active,
        rules, upi_id, updated_at
      ) VALUES (1, '', $1, $2, $3, $4, $5, '', '', '', '', '', '', '', '', '', 'IST', 0, 'OPEN', 1, '', '', $6)`,
      [
        'Official Free Fire Esports Portal',
        'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.',
        '4-Player Squad',
        'Admin Approved Slots',
        'Encrypted Roster Shield',
        now
      ]
    );
  }
}

async function initSqlite() {
  const { DatabaseSync } = await import('node:sqlite');
  sqliteDb = new DatabaseSync(DB_PATH);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tournament_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      tournament_title TEXT NOT NULL,
      tournament_subtitle TEXT NOT NULL,
      entry_fee TEXT NOT NULL,
      prize_pool TEXT NOT NULL,
      first_prize TEXT NOT NULL,
      tournament_date TEXT NOT NULL,
      match_timing TEXT NOT NULL,
      rules TEXT NOT NULL,
      upi_id TEXT NOT NULL,
      qr_image_filename TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_code TEXT NOT NULL UNIQUE,
      team_name TEXT NOT NULL,
      team_name_normalized TEXT NOT NULL,
      captain_name TEXT NOT NULL,
      captain_phone TEXT NOT NULL,
      captain_phone_normalized TEXT NOT NULL,
      member2_name TEXT NOT NULL,
      member3_name TEXT NOT NULL,
      member4_name TEXT NOT NULL,
      payment_screenshot_filename TEXT,
      utr_number TEXT,
      payment_submitted_at TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      admin_note TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
    CREATE INDEX IF NOT EXISTS idx_registrations_team_norm ON registrations(team_name_normalized);
    CREATE INDEX IF NOT EXISTS idx_registrations_phone_norm ON registrations(captain_phone_normalized);
  `);

  const now = new Date().toISOString();
  const adminCountRow = sqliteDb.prepare('SELECT COUNT(*) AS count FROM admins').get();
  if (adminCountRow.count === 0) {
    sqliteDb
      .prepare(
        'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
      )
      .run(DEFAULT_ADMIN_USERNAME, hashPassword(DEFAULT_ADMIN_PASSWORD), now, now);
  }

  const settingsColumns = sqliteDb
    .prepare('PRAGMA table_info(tournament_settings)')
    .all()
    .map((c) => c.name);

  const migrations = [
    ['featured_badge', "TEXT NOT NULL DEFAULT ''"],
    ['hero_pill', "TEXT NOT NULL DEFAULT 'Official Free Fire Esports Portal'"],
    [
      'hero_description',
      "TEXT NOT NULL DEFAULT 'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.'"
    ],
    ['match_format', "TEXT NOT NULL DEFAULT '4-Player Squad'"],
    ['verification_label', "TEXT NOT NULL DEFAULT 'Admin Approved Slots'"],
    ['privacy_label', "TEXT NOT NULL DEFAULT 'Encrypted Roster Shield'"],
    ['banner_image_filename', 'TEXT'],
    ['hero_bg_filename', 'TEXT'],
    ['extra_highlights_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['max_slots', 'INTEGER NOT NULL DEFAULT 0'],
    ['registration_status', "TEXT NOT NULL DEFAULT 'OPEN'"],
    ['tournament_active', 'INTEGER NOT NULL DEFAULT 1'],
    ['second_prize', "TEXT NOT NULL DEFAULT ''"],
    ['third_prize', "TEXT NOT NULL DEFAULT ''"],
    ['time_zone', "TEXT NOT NULL DEFAULT 'IST'"]
  ];

  for (const [colName, colDef] of migrations) {
    if (!settingsColumns.includes(colName)) {
      sqliteDb.exec(`ALTER TABLE tournament_settings ADD COLUMN ${colName} ${colDef};`);
    }
  }

  const regColumns = sqliteDb
    .prepare('PRAGMA table_info(registrations)')
    .all()
    .map((c) => c.name);
  if (regColumns.some((col) => col.endsWith('_uid') || col.endsWith('_ign'))) {
    sqliteDb.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE registrations_clean (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        registration_code TEXT NOT NULL UNIQUE,
        team_name TEXT NOT NULL,
        team_name_normalized TEXT NOT NULL,
        captain_name TEXT NOT NULL,
        captain_phone TEXT NOT NULL,
        captain_phone_normalized TEXT NOT NULL,
        member2_name TEXT NOT NULL,
        member3_name TEXT NOT NULL,
        member4_name TEXT NOT NULL,
        payment_screenshot_filename TEXT,
        utr_number TEXT,
        payment_submitted_at TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        admin_note TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO registrations_clean (
        id, registration_code, team_name, team_name_normalized,
        captain_name, captain_phone, captain_phone_normalized,
        member2_name, member3_name, member4_name,
        payment_screenshot_filename, utr_number, payment_submitted_at,
        status, admin_note, reviewed_at, created_at
      )
      SELECT
        id, registration_code, team_name, team_name_normalized,
        captain_name, captain_phone, captain_phone_normalized,
        member2_name, member3_name, member4_name,
        payment_screenshot_filename, utr_number, payment_submitted_at,
        status, admin_note, reviewed_at, created_at
      FROM registrations;
      DROP TABLE registrations;
      ALTER TABLE registrations_clean RENAME TO registrations;
      CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
      CREATE INDEX IF NOT EXISTS idx_registrations_team_norm ON registrations(team_name_normalized);
      CREATE INDEX IF NOT EXISTS idx_registrations_phone_norm ON registrations(captain_phone_normalized);
      COMMIT;
    `);
  }

  const settingsRow = sqliteDb.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
  if (!settingsRow) {
    sqliteDb
      .prepare(
        `INSERT INTO tournament_settings (
          id, featured_badge, hero_pill, hero_description,
          match_format, verification_label, privacy_label,
          tournament_title, tournament_subtitle, entry_fee, prize_pool,
          first_prize, second_prize, third_prize,
          tournament_date, match_timing, time_zone,
          max_slots, registration_status, tournament_active,
          rules, upi_id, qr_image_filename, updated_at
        ) VALUES (1, '', ?, ?, ?, ?, ?, '', '', '', '', '', '', '', '', '', 'IST', 0, 'OPEN', 1, '', '', NULL, ?)`
      )
      .run(
        'Official Free Fire Esports Portal',
        'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.',
        '4-Player Squad',
        'Admin Approved Slots',
        'Encrypted Roster Shield',
        now
      );
  }
}

export async function initDatabase() {
  if (dbInitialized) return;
  if (IS_VERCEL && !IS_POSTGRES) {
    throw new Error(
      'PostgreSQL DATABASE_URL is required in serverless deployment (ephemeral SQLite is disabled on Vercel).'
    );
  }
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      if (IS_POSTGRES) {
        await initPostgres();
      } else {
        await initSqlite();
      }
      dbInitialized = true;
    })().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  await dbInitPromise;
}

export async function checkDatabaseHealth() {
  if (IS_POSTGRES) {
    await pgPool.query('SELECT 1');
    return 'postgresql';
  }
  sqliteDb.prepare('SELECT 1').get();
  return 'sqlite';
}

// -------------------- FORMATTERS --------------------

async function assetExists(kind, keyOrFilename) {
  if (!keyOrFilename) return false;
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT 1 FROM media_assets WHERE asset_key = $1 LIMIT 1', [
      keyOrFilename
    ]);
    return res.rows.length > 0;
  }
  return fs.existsSync(path.join(dirForKind(kind), path.basename(keyOrFilename)));
}

async function formatTournamentRow(row, counts) {
  const hasCustomQr = await assetExists('qr', row.qr_image_filename);
  const hasCustomBanner = await assetExists('banner', row.banner_image_filename);
  const hasCustomHeroBg = await assetExists('hero', row.hero_bg_filename);

  const maxSlots = Number(row.max_slots || 0);
  const { registeredTeams, approvedTeams } = counts;
  const availableSlots = maxSlots > 0 ? Math.max(0, maxSlots - approvedTeams) : 0;
  const tournamentActive = Number(row.tournament_active ?? 1) === 1;
  const manualStatus = row.registration_status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  const isRegistrationOpen =
    tournamentActive && manualStatus === 'OPEN' && maxSlots > 0 && availableSlots > 0;
  const closedReason = !tournamentActive
    ? 'INACTIVE'
    : manualStatus === 'CLOSED'
    ? 'MANUAL'
    : maxSlots <= 0
    ? 'UNCONFIGURED'
    : availableSlots <= 0
    ? 'FULL'
    : null;

  const updatedAt = toIso(row.updated_at);
  const versionStamp = encodeURIComponent(updatedAt || Date.now().toString());

  return {
    featuredBadge: row.featured_badge || '',
    heroPill: row.hero_pill || 'Official Free Fire Esports Portal',
    heroDescription:
      row.hero_description ||
      'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.',
    matchFormat: row.match_format || '4-Player Squad',
    verificationLabel: row.verification_label || 'Admin Approved Slots',
    privacyLabel: row.privacy_label || 'Encrypted Roster Shield',
    tournamentTitle: row.tournament_title || '',
    tournamentSubtitle: row.tournament_subtitle || '',
    entryFee: row.entry_fee || '',
    prizePool: row.prize_pool || '',
    firstPrize: row.first_prize || '',
    secondPrize: row.second_prize || '',
    thirdPrize: row.third_prize || '',
    tournamentDate: row.tournament_date || '',
    matchTiming: row.match_timing || '',
    timeZone: row.time_zone || 'IST',
    maxSlots,
    registeredTeams,
    approvedTeams,
    availableSlots,
    registrationStatus: manualStatus,
    tournamentActive,
    isRegistrationOpen,
    closedReason,
    rules: row.rules || '',
    upiId: row.upi_id || '',
    extraHighlights: parseExtraHighlights(row.extra_highlights_json),
    hasQr: hasCustomQr,
    isCustomQr: hasCustomQr,
    qrImageUrl: hasCustomQr ? `/api/public/qr?v=${versionStamp}` : null,
    isCustomBanner: hasCustomBanner,
    bannerImageUrl: `/api/public/banner?v=${versionStamp}`,
    isCustomHeroBg: hasCustomHeroBg,
    heroBgUrl: `/api/public/hero-bg?v=${versionStamp}`,
    updatedAt
  };
}

async function formatSelfRegistration(row) {
  const hasScreenshot = await assetExists('screenshot', row.payment_screenshot_filename);
  return {
    registrationCode: row.registration_code,
    teamName: row.team_name,
    captainName: row.captain_name,
    status: row.status,
    utrNumber: row.utr_number || '',
    hasScreenshot,
    paymentSubmittedAt: toIso(row.payment_submitted_at),
    createdAt: toIso(row.created_at)
  };
}

async function formatAdminApplication(row) {
  const hasScreenshot = await assetExists('screenshot', row.payment_screenshot_filename);
  return {
    id: row.id,
    registrationCode: row.registration_code,
    teamName: row.team_name,
    captainName: row.captain_name,
    captainPhone: row.captain_phone,
    member2Name: row.member2_name,
    member3Name: row.member3_name,
    member4Name: row.member4_name,
    hasScreenshot,
    screenshotUrl: hasScreenshot ? `/api/admin/applications/${row.id}/screenshot` : null,
    utrNumber: row.utr_number || '',
    paymentSubmittedAt: toIso(row.payment_submitted_at),
    status: row.status,
    adminNote: row.admin_note || '',
    reviewedAt: toIso(row.reviewed_at),
    createdAt: toIso(row.created_at)
  };
}

// -------------------- MEDIA HELPERS --------------------

async function persistMediaBuffer(kind, file) {
  const ext = MEDIA_EXT_BY_MIME.get(file.mimetype) || '.png';
  const filename = `${crypto.randomUUID()}${ext}`;

  if (IS_POSTGRES) {
    const assetKey = `${kind}/${filename}`;
    const now = new Date().toISOString();
    await pgPool.query(
      `INSERT INTO media_assets (asset_key, kind, mime_type, byte_size, data, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [assetKey, kind, file.mimetype, file.buffer.length, file.buffer, now]
    );
    return assetKey;
  }

  const targetDir = dirForKind(kind);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, filename), file.buffer);
  return filename;
}

async function deleteStoredMedia(kind, keyOrFilename) {
  if (!keyOrFilename) return;
  if (IS_POSTGRES) {
    await pgPool.query('DELETE FROM media_assets WHERE asset_key = $1', [keyOrFilename]);
    return;
  }
  const fullPath = path.join(dirForKind(kind), path.basename(keyOrFilename));
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // ignore cleanup failures
    }
  }
}

async function loadStoredMedia(kind, keyOrFilename) {
  if (!keyOrFilename) return null;
  if (IS_POSTGRES) {
    const res = await pgPool.query(
      'SELECT mime_type, data FROM media_assets WHERE asset_key = $1 LIMIT 1',
      [keyOrFilename]
    );
    if (res.rows.length === 0) return null;
    return {
      mimeType: res.rows[0].mime_type,
      buffer: Buffer.from(res.rows[0].data)
    };
  }
  const fullPath = path.join(dirForKind(kind), path.basename(keyOrFilename));
  if (!fs.existsSync(fullPath)) return null;
  return {
    mimeType: mimeFromFilename(fullPath),
    buffer: fs.readFileSync(fullPath)
  };
}

// -------------------- TOURNAMENT & PUBLIC MEDIA --------------------

async function getRawSettings() {
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT * FROM tournament_settings WHERE id = 1');
    return res.rows[0];
  }
  return sqliteDb.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
}

export async function getSlotCounts() {
  if (IS_POSTGRES) {
    const res = await pgPool.query(
      `SELECT
        COUNT(*)::int AS total_registered,
        COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END), 0)::int AS approved_count
      FROM registrations`
    );
    return {
      registeredTeams: Number(res.rows[0]?.total_registered || 0),
      approvedTeams: Number(res.rows[0]?.approved_count || 0)
    };
  }
  const row = sqliteDb
    .prepare(
      `SELECT
        COUNT(*) AS total_registered,
        COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved_count
      FROM registrations`
    )
    .get();
  return {
    registeredTeams: Number(row?.total_registered || 0),
    approvedTeams: Number(row?.approved_count || 0)
  };
}

export async function getPublicTournament() {
  const row = await getRawSettings();
  const counts = await getSlotCounts();
  return formatTournamentRow(row, counts);
}

export async function updateTournamentSettings(d) {
  const now = new Date().toISOString();
  const params = [
    d.featuredBadge,
    d.heroPill,
    d.heroDescription,
    d.matchFormat,
    d.verificationLabel,
    d.privacyLabel,
    d.tournamentTitle,
    d.tournamentSubtitle,
    d.entryFee,
    d.prizePool,
    d.firstPrize,
    d.secondPrize,
    d.thirdPrize,
    d.tournamentDate,
    d.matchTiming,
    d.timeZone,
    d.maxSlots,
    d.registrationStatus,
    d.tournamentActive ? 1 : 0,
    d.rules,
    d.upiId,
    JSON.stringify(d.extraHighlights),
    now
  ];

  if (IS_POSTGRES) {
    await pgPool.query(
      `UPDATE tournament_settings
       SET featured_badge = $1,
           hero_pill = $2,
           hero_description = $3,
           match_format = $4,
           verification_label = $5,
           privacy_label = $6,
           tournament_title = $7,
           tournament_subtitle = $8,
           entry_fee = $9,
           prize_pool = $10,
           first_prize = $11,
           second_prize = $12,
           third_prize = $13,
           tournament_date = $14,
           match_timing = $15,
           time_zone = $16,
           max_slots = $17,
           registration_status = $18,
           tournament_active = $19,
           rules = $20,
           upi_id = $21,
           extra_highlights_json = $22,
           updated_at = $23
       WHERE id = 1`,
      params
    );
  } else {
    sqliteDb
      .prepare(
        `UPDATE tournament_settings
         SET featured_badge = ?,
             hero_pill = ?,
             hero_description = ?,
             match_format = ?,
             verification_label = ?,
             privacy_label = ?,
             tournament_title = ?,
             tournament_subtitle = ?,
             entry_fee = ?,
             prize_pool = ?,
             first_prize = ?,
             second_prize = ?,
             third_prize = ?,
             tournament_date = ?,
             match_timing = ?,
             time_zone = ?,
             max_slots = ?,
             registration_status = ?,
             tournament_active = ?,
             rules = ?,
             upi_id = ?,
             extra_highlights_json = ?,
             updated_at = ?
         WHERE id = 1`
      )
      .run(...params);
  }

  return getPublicTournament();
}

export async function savePublicMedia(kind, file) {
  const col = columnForKind(kind);
  const current = await getRawSettings();
  const newKey = await persistMediaBuffer(kind, file);
  const now = new Date().toISOString();

  if (IS_POSTGRES) {
    await pgPool.query(
      `UPDATE tournament_settings SET ${col} = $1, updated_at = $2 WHERE id = 1`,
      [newKey, now]
    );
  } else {
    sqliteDb
      .prepare(`UPDATE tournament_settings SET ${col} = ?, updated_at = ? WHERE id = 1`)
      .run(newKey, now);
  }

  if (current?.[col] && current[col] !== newKey) {
    await deleteStoredMedia(kind, current[col]);
  }
  return getPublicTournament();
}

export async function removePublicMedia(kind) {
  const col = columnForKind(kind);
  const current = await getRawSettings();
  const now = new Date().toISOString();

  if (IS_POSTGRES) {
    await pgPool.query(
      `UPDATE tournament_settings SET ${col} = NULL, updated_at = $1 WHERE id = 1`,
      [now]
    );
  } else {
    sqliteDb
      .prepare(`UPDATE tournament_settings SET ${col} = NULL, updated_at = ? WHERE id = 1`)
      .run(now);
  }

  if (current?.[col]) {
    await deleteStoredMedia(kind, current[col]);
  }
  return getPublicTournament();
}

export async function getPublicMediaAsset(kind) {
  const col = columnForKind(kind);
  const row = await getRawSettings();
  if (row?.[col]) {
    const stored = await loadStoredMedia(kind, row[col]);
    if (stored) return stored;
  }

  if (kind === 'banner') {
    const fallback = resolveDefaultAsset('tournament-banner.jpg');
    if (fs.existsSync(fallback)) {
      return { mimeType: 'image/jpeg', buffer: fs.readFileSync(fallback) };
    }
  } else if (kind === 'hero') {
    const fallback = resolveDefaultAsset('hero-bg.jpg');
    if (fs.existsSync(fallback)) {
      return { mimeType: 'image/jpeg', buffer: fs.readFileSync(fallback) };
    }
  }

  return null;
}

// -------------------- REGISTRATIONS --------------------

export async function createRegistration(data) {
  const now = new Date().toISOString();

  if (IS_POSTGRES) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const settingsRes = await client.query(
        'SELECT * FROM tournament_settings WHERE id = 1 FOR UPDATE'
      );
      const settings = settingsRes.rows[0];
      const maxSlots = Number(settings?.max_slots || 0);
      const tournamentActive = Number(settings?.tournament_active ?? 1) === 1;
      const countRes = await client.query(
        `SELECT COUNT(*)::int AS approved_count FROM registrations WHERE status = 'APPROVED'`
      );
      const approvedTeams = Number(countRes.rows[0]?.approved_count || 0);

      if (!tournamentActive) {
        await client.query('ROLLBACK');
        return { closed: 'Tournament is currently inactive.' };
      }
      if (settings?.registration_status === 'CLOSED') {
        await client.query('ROLLBACK');
        return { closed: 'TOURNAMENT REGISTRATION CLOSED' };
      }
      if (maxSlots <= 0) {
        await client.query('ROLLBACK');
        return { closed: 'Tournament slots have not been configured by Admin yet.' };
      }
      if (approvedTeams >= maxSlots) {
        await client.query('ROLLBACK');
        return { closed: 'TOURNAMENT REGISTRATION CLOSED — All team slots are filled.' };
      }

      const teamClash = await client.query(
        `SELECT id FROM registrations
         WHERE status IN ('PENDING', 'APPROVED') AND team_name_normalized = $1 LIMIT 1`,
        [data.teamNameNormalized]
      );
      if (teamClash.rows.length > 0) {
        await client.query('ROLLBACK');
        return {
          duplicate: {
            field: 'teamName',
            message: `Team name "${data.teamName}" is already registered.`
          }
        };
      }

      const phoneClash = await client.query(
        `SELECT id FROM registrations
         WHERE status IN ('PENDING', 'APPROVED') AND captain_phone_normalized = $1 LIMIT 1`,
        [data.captainPhoneNormalized]
      );
      if (phoneClash.rows.length > 0) {
        await client.query('ROLLBACK');
        return {
          duplicate: {
            field: 'captainPhone',
            message: 'This captain contact number is already used in an active registration.'
          }
        };
      }

      let code = generateRegistrationCode();
      while (
        (
          await client.query('SELECT 1 FROM registrations WHERE registration_code = $1', [code])
        ).rows.length > 0
      ) {
        code = generateRegistrationCode();
      }

      const inserted = await client.query(
        `INSERT INTO registrations (
          registration_code,
          team_name, team_name_normalized,
          captain_name, captain_phone, captain_phone_normalized,
          member2_name, member3_name, member4_name,
          status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING', $10)
        RETURNING *`,
        [
          code,
          data.teamName,
          data.teamNameNormalized,
          data.captainName,
          data.captainPhone,
          data.captainPhoneNormalized,
          data.member2Name,
          data.member3Name,
          data.member4Name,
          now
        ]
      );

      await client.query('COMMIT');
      return { registration: await formatSelfRegistration(inserted.rows[0]) };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  // SQLite path
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const settings = sqliteDb.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
    const maxSlots = Number(settings?.max_slots || 0);
    const tournamentActive = Number(settings?.tournament_active ?? 1) === 1;
    const { approvedTeams } = await getSlotCounts();

    if (!tournamentActive) {
      sqliteDb.exec('ROLLBACK');
      return { closed: 'Tournament is currently inactive.' };
    }
    if (settings?.registration_status === 'CLOSED') {
      sqliteDb.exec('ROLLBACK');
      return { closed: 'TOURNAMENT REGISTRATION CLOSED' };
    }
    if (maxSlots <= 0) {
      sqliteDb.exec('ROLLBACK');
      return { closed: 'Tournament slots have not been configured by Admin yet.' };
    }
    if (approvedTeams >= maxSlots) {
      sqliteDb.exec('ROLLBACK');
      return { closed: 'TOURNAMENT REGISTRATION CLOSED — All team slots are filled.' };
    }

    const teamClash = sqliteDb
      .prepare(
        `SELECT id FROM registrations
         WHERE status IN ('PENDING', 'APPROVED') AND team_name_normalized = ? LIMIT 1`
      )
      .get(data.teamNameNormalized);
    if (teamClash) {
      sqliteDb.exec('ROLLBACK');
      return {
        duplicate: {
          field: 'teamName',
          message: `Team name "${data.teamName}" is already registered.`
        }
      };
    }

    const phoneClash = sqliteDb
      .prepare(
        `SELECT id FROM registrations
         WHERE status IN ('PENDING', 'APPROVED') AND captain_phone_normalized = ? LIMIT 1`
      )
      .get(data.captainPhoneNormalized);
    if (phoneClash) {
      sqliteDb.exec('ROLLBACK');
      return {
        duplicate: {
          field: 'captainPhone',
          message: 'This captain contact number is already used in an active registration.'
        }
      };
    }

    let code = generateRegistrationCode();
    while (sqliteDb.prepare('SELECT 1 FROM registrations WHERE registration_code = ?').get(code)) {
      code = generateRegistrationCode();
    }

    const result = sqliteDb
      .prepare(
        `INSERT INTO registrations (
          registration_code,
          team_name, team_name_normalized,
          captain_name, captain_phone, captain_phone_normalized,
          member2_name, member3_name, member4_name,
          status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
      )
      .run(
        code,
        data.teamName,
        data.teamNameNormalized,
        data.captainName,
        data.captainPhone,
        data.captainPhoneNormalized,
        data.member2Name,
        data.member3Name,
        data.member4Name,
        now
      );

    sqliteDb.exec('COMMIT');

    const created = sqliteDb
      .prepare('SELECT * FROM registrations WHERE id = ?')
      .get(result.lastInsertRowid);
    return { registration: await formatSelfRegistration(created) };
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

async function getRawRegistrationByCode(code) {
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT * FROM registrations WHERE registration_code = $1', [code]);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare('SELECT * FROM registrations WHERE registration_code = ?').get(code) || null;
}

export async function verifySelfRegistration(code, phoneNorm) {
  let row;
  if (IS_POSTGRES) {
    const res = await pgPool.query(
      `SELECT * FROM registrations
       WHERE registration_code = $1 AND captain_phone_normalized = $2 LIMIT 1`,
      [code, phoneNorm]
    );
    row = res.rows[0] || null;
  } else {
    row =
      sqliteDb
        .prepare(
          `SELECT * FROM registrations
           WHERE registration_code = ? AND captain_phone_normalized = ? LIMIT 1`
        )
        .get(code, phoneNorm) || null;
  }
  if (!row) return null;
  return formatSelfRegistration(row);
}

export async function getSelfRegistration(code) {
  const row = await getRawRegistrationByCode(code);
  if (!row) return null;
  return formatSelfRegistration(row);
}

export async function savePaymentProof(code, { utrNumber, file }) {
  const existing = await getRawRegistrationByCode(code);
  if (!existing) return null;

  let newAssetKey = existing.payment_screenshot_filename;
  if (file) {
    newAssetKey = await persistMediaBuffer('screenshot', file);
  }

  const now = new Date().toISOString();
  const nextUtr = utrNumber || existing.utr_number || null;

  if (IS_POSTGRES) {
    const res = await pgPool.query(
      `UPDATE registrations
       SET payment_screenshot_filename = $1,
           utr_number = $2,
           payment_submitted_at = $3
       WHERE id = $4
       RETURNING *`,
      [newAssetKey || null, nextUtr, now, existing.id]
    );
    if (file && existing.payment_screenshot_filename && existing.payment_screenshot_filename !== newAssetKey) {
      await deleteStoredMedia('screenshot', existing.payment_screenshot_filename);
    }
    return formatSelfRegistration(res.rows[0]);
  }

  sqliteDb
    .prepare(
      `UPDATE registrations
       SET payment_screenshot_filename = ?,
           utr_number = ?,
           payment_submitted_at = ?
       WHERE id = ?`
    )
    .run(newAssetKey || null, nextUtr, now, existing.id);

  if (file && existing.payment_screenshot_filename && existing.payment_screenshot_filename !== newAssetKey) {
    await deleteStoredMedia('screenshot', existing.payment_screenshot_filename);
  }

  const updated = sqliteDb.prepare('SELECT * FROM registrations WHERE id = ?').get(existing.id);
  return formatSelfRegistration(updated);
}

export async function getRegistrationScreenshot(code) {
  const row = await getRawRegistrationByCode(code);
  if (!row?.payment_screenshot_filename) return null;
  return loadStoredMedia('screenshot', row.payment_screenshot_filename);
}

// -------------------- ADMIN & APPLICATIONS --------------------

export async function getAdminByUsername(username) {
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT * FROM admins WHERE username = $1 LIMIT 1', [username]);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare('SELECT * FROM admins WHERE username = ?').get(username) || null;
}

export async function getAdminById(id) {
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT id, username FROM admins WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare('SELECT id, username FROM admins WHERE id = ?').get(id) || null;
}

export async function getAdminWithPasswordById(id) {
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT * FROM admins WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare('SELECT * FROM admins WHERE id = ?').get(id) || null;
}

export async function updateAdminPassword(id, passwordHash) {
  const now = new Date().toISOString();
  if (IS_POSTGRES) {
    await pgPool.query('UPDATE admins SET password_hash = $1, updated_at = $2 WHERE id = $3', [
      passwordHash,
      now,
      id
    ]);
    return;
  }
  sqliteDb
    .prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?')
    .run(passwordHash, now, id);
}

export async function getAdminStats() {
  if (IS_POSTGRES) {
    const res = await pgPool.query(
      `SELECT
        COUNT(*)::int AS total,
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0)::int AS pending,
        COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END), 0)::int AS approved,
        COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0)::int AS rejected
      FROM registrations`
    );
    const r = res.rows[0];
    return {
      total: Number(r.total || 0),
      pending: Number(r.pending || 0),
      approved: Number(r.approved || 0),
      rejected: Number(r.rejected || 0)
    };
  }
  const row = sqliteDb
    .prepare(
      `SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved,
        COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected
      FROM registrations`
    )
    .get();
  return {
    total: Number(row.total || 0),
    pending: Number(row.pending || 0),
    approved: Number(row.approved || 0),
    rejected: Number(row.rejected || 0)
  };
}

export async function listAdminApplications({ status, search }) {
  const statusFilter = (status || '').toUpperCase();
  const searchQuery = (search || '').toLowerCase();

  let rows;
  if (IS_POSTGRES) {
    const clauses = [];
    const params = [];
    if (['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
      params.push(statusFilter);
      clauses.push(`status = $${params.length}`);
    }
    if (searchQuery) {
      params.push(`%${searchQuery}%`);
      const p = `$${params.length}`;
      clauses.push(
        `(LOWER(team_name) LIKE ${p} OR LOWER(registration_code) LIKE ${p} OR LOWER(captain_name) LIKE ${p} OR captain_phone LIKE ${p} OR LOWER(member2_name) LIKE ${p} OR LOWER(member3_name) LIKE ${p} OR LOWER(member4_name) LIKE ${p})`
      );
    }
    const whereSql = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    const res = await pgPool.query(
      `SELECT * FROM registrations${whereSql} ORDER BY created_at DESC, id DESC`,
      params
    );
    rows = res.rows;
  } else {
    const clauses = [];
    const params = [];
    if (['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
      clauses.push('status = ?');
      params.push(statusFilter);
    }
    if (searchQuery) {
      const likeTerm = `%${searchQuery}%`;
      clauses.push(
        `(LOWER(team_name) LIKE ? OR LOWER(registration_code) LIKE ? OR LOWER(captain_name) LIKE ? OR captain_phone LIKE ? OR LOWER(member2_name) LIKE ? OR LOWER(member3_name) LIKE ? OR LOWER(member4_name) LIKE ?)`
      );
      params.push(likeTerm, likeTerm, likeTerm, likeTerm, likeTerm, likeTerm, likeTerm);
    }
    const whereSql = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    rows = sqliteDb
      .prepare(`SELECT * FROM registrations${whereSql} ORDER BY datetime(created_at) DESC, id DESC`)
      .all(...params);
  }

  return {
    stats: await getAdminStats(),
    applications: await Promise.all(rows.map(formatAdminApplication))
  };
}

export async function getAdminApplicationById(id) {
  let row;
  if (IS_POSTGRES) {
    const res = await pgPool.query('SELECT * FROM registrations WHERE id = $1 LIMIT 1', [id]);
    row = res.rows[0] || null;
  } else {
    row = sqliteDb.prepare('SELECT * FROM registrations WHERE id = ?').get(id) || null;
  }
  if (!row) return null;
  return formatAdminApplication(row);
}

export async function getAdminApplicationScreenshot(id) {
  let row;
  if (IS_POSTGRES) {
    const res = await pgPool.query(
      'SELECT payment_screenshot_filename FROM registrations WHERE id = $1 LIMIT 1',
      [id]
    );
    row = res.rows[0] || null;
  } else {
    row =
      sqliteDb
        .prepare('SELECT payment_screenshot_filename FROM registrations WHERE id = ?')
        .get(id) || null;
  }
  if (!row?.payment_screenshot_filename) return null;
  return loadStoredMedia('screenshot', row.payment_screenshot_filename);
}

export async function updateAdminApplicationStatus(id, { status, adminNote }) {
  const now = new Date().toISOString();
  const reviewedAt = status === 'PENDING' ? null : now;
  let updated;

  if (IS_POSTGRES) {
    const res = await pgPool.query(
      `UPDATE registrations
       SET status = $1, admin_note = $2, reviewed_at = $3
       WHERE id = $4
       RETURNING *`,
      [status, adminNote || null, reviewedAt, id]
    );
    updated = res.rows[0] || null;
  } else {
    const existing = sqliteDb.prepare('SELECT id FROM registrations WHERE id = ?').get(id);
    if (!existing) return null;
    sqliteDb
      .prepare(
        `UPDATE registrations SET status = ?, admin_note = ?, reviewed_at = ? WHERE id = ?`
      )
      .run(status, adminNote || null, reviewedAt, id);
    updated = sqliteDb.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
  }

  if (!updated) return null;
  return {
    application: await formatAdminApplication(updated),
    stats: await getAdminStats()
  };
}

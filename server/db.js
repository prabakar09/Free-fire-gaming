import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  CLIENT_PUBLIC_DIR,
  DB_PATH,
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_USERNAME,
  DIST_DIR,
  MEDIA_DIR,
  QR_DIR,
  SCREENSHOTS_DIR
} from './config.js';
import { hashPassword } from './auth.js';

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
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

export async function initDatabase() {
  const now = new Date().toISOString();

  const adminCountRow = db.prepare('SELECT COUNT(*) AS count FROM admins').get();
  if (adminCountRow.count === 0) {
    db.prepare(
      'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(DEFAULT_ADMIN_USERNAME, hashPassword(DEFAULT_ADMIN_PASSWORD), now, now);
  }

  const settingsColumns = db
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
      db.exec(`ALTER TABLE tournament_settings ADD COLUMN ${colName} ${colDef};`);
    }
  }

  const regColumns = db
    .prepare('PRAGMA table_info(registrations)')
    .all()
    .map((c) => c.name);
  if (regColumns.some((col) => col.endsWith('_uid') || col.endsWith('_ign'))) {
    db.exec(`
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

  const settingsRow = db.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
  if (!settingsRow) {
    db.prepare(
      `INSERT INTO tournament_settings (
        id, featured_badge, hero_pill, hero_description,
        match_format, verification_label, privacy_label,
        tournament_title, tournament_subtitle, entry_fee, prize_pool,
        first_prize, second_prize, third_prize,
        tournament_date, match_timing, time_zone,
        max_slots, registration_status, tournament_active,
        rules, upi_id, qr_image_filename, updated_at
      ) VALUES (1, '', ?, ?, ?, ?, ?, '', '', '', '', '', '', '', '', '', 'IST', 0, 'OPEN', 1, '', '', NULL, ?)`
    ).run(
      'Official Free Fire Esports Portal',
      'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.',
      '4-Player Squad',
      'Admin Approved Slots',
      'Encrypted Roster Shield',
      now
    );
  }
}

export function getTournamentSettingsRaw() {
  return db.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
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

export function getSlotCounts() {
  const row = db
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

export function formatPublicTournament(row) {
  const hasCustomQr =
    Boolean(row.qr_image_filename) &&
    fs.existsSync(path.join(QR_DIR, path.basename(row.qr_image_filename)));
  const hasCustomBanner =
    Boolean(row.banner_image_filename) &&
    fs.existsSync(path.join(MEDIA_DIR, path.basename(row.banner_image_filename)));
  const hasCustomHeroBg =
    Boolean(row.hero_bg_filename) &&
    fs.existsSync(path.join(MEDIA_DIR, path.basename(row.hero_bg_filename)));

  const maxSlots = Number(row.max_slots || 0);
  const { registeredTeams, approvedTeams } = getSlotCounts();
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

  const versionStamp = encodeURIComponent(row.updated_at || Date.now().toString());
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
    updatedAt: row.updated_at
  };
}

export function resolveQrFilePath() {
  const row = getTournamentSettingsRaw();
  if (row?.qr_image_filename) {
    const safeName = path.basename(row.qr_image_filename);
    const customPath = path.join(QR_DIR, safeName);
    if (fs.existsSync(customPath)) {
      return customPath;
    }
  }
  return null;
}

function resolveDefaultAsset(filename) {
  const distFile = path.join(DIST_DIR, 'images', filename);
  if (fs.existsSync(distFile)) return distFile;
  return path.join(CLIENT_PUBLIC_DIR, 'images', filename);
}

export function resolveBannerFilePath() {
  const row = getTournamentSettingsRaw();
  if (row?.banner_image_filename) {
    const customPath = path.join(MEDIA_DIR, path.basename(row.banner_image_filename));
    if (fs.existsSync(customPath)) return customPath;
  }
  return resolveDefaultAsset('tournament-banner.jpg');
}

export function resolveHeroBgFilePath() {
  const row = getTournamentSettingsRaw();
  if (row?.hero_bg_filename) {
    const customPath = path.join(MEDIA_DIR, path.basename(row.hero_bg_filename));
    if (fs.existsSync(customPath)) return customPath;
  }
  return resolveDefaultAsset('hero-bg.jpg');
}

export function findActiveDuplicate(data) {
  const teamClash = db
    .prepare(
      `SELECT id, team_name FROM registrations
       WHERE status IN ('PENDING', 'APPROVED')
         AND team_name_normalized = ?
       LIMIT 1`
    )
    .get(data.teamNameNormalized);
  if (teamClash) {
    return {
      field: 'teamName',
      message: `Team name "${data.teamName}" is already registered.`
    };
  }

  const phoneClash = db
    .prepare(
      `SELECT id, team_name FROM registrations
       WHERE status IN ('PENDING', 'APPROVED')
         AND captain_phone_normalized = ?
       LIMIT 1`
    )
    .get(data.captainPhoneNormalized);
  if (phoneClash) {
    return {
      field: 'captainPhone',
      message: 'This captain contact number is already used in an active registration.'
    };
  }

  return null;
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

export function createRegistration(data) {
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const settings = getTournamentSettingsRaw();
    const maxSlots = Number(settings?.max_slots || 0);
    const tournamentActive = Number(settings?.tournament_active ?? 1) === 1;
    const { approvedTeams } = getSlotCounts();
    if (!tournamentActive) {
      db.exec('ROLLBACK');
      return { closed: 'Tournament is currently inactive.' };
    }
    if (settings?.registration_status === 'CLOSED') {
      db.exec('ROLLBACK');
      return { closed: 'TOURNAMENT REGISTRATION CLOSED' };
    }
    if (maxSlots <= 0) {
      db.exec('ROLLBACK');
      return { closed: 'Tournament slots have not been configured by Admin yet.' };
    }
    if (approvedTeams >= maxSlots) {
      db.exec('ROLLBACK');
      return { closed: 'TOURNAMENT REGISTRATION CLOSED — All team slots are filled.' };
    }

    const duplicate = findActiveDuplicate(data);
    if (duplicate) {
      db.exec('ROLLBACK');
      return { duplicate };
    }

    let code = generateRegistrationCode();
    while (
      db.prepare('SELECT 1 FROM registrations WHERE registration_code = ?').get(code)
    ) {
      code = generateRegistrationCode();
    }

    const result = db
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

    db.exec('COMMIT');

    const created = db
      .prepare('SELECT * FROM registrations WHERE id = ?')
      .get(result.lastInsertRowid);
    return { registration: created };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function formatSelfRegistration(row) {
  return {
    registrationCode: row.registration_code,
    teamName: row.team_name,
    captainName: row.captain_name,
    status: row.status,
    utrNumber: row.utr_number || '',
    hasScreenshot: Boolean(
      row.payment_screenshot_filename &&
        fs.existsSync(path.join(SCREENSHOTS_DIR, path.basename(row.payment_screenshot_filename)))
    ),
    paymentSubmittedAt: row.payment_submitted_at || null,
    createdAt: row.created_at
  };
}

export function formatAdminApplication(row) {
  const hasScreenshot = Boolean(
    row.payment_screenshot_filename &&
      fs.existsSync(path.join(SCREENSHOTS_DIR, path.basename(row.payment_screenshot_filename)))
  );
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
    paymentSubmittedAt: row.payment_submitted_at || null,
    status: row.status,
    adminNote: row.admin_note || '',
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at
  };
}

export function getAdminStats() {
  const row = db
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

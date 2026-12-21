import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import {
  DB_PATH,
  MEDIA_DIR,
  QR_DIR,
  SCREENSHOTS_DIR
} from '../server/config.js';
import { initDatabase } from '../server/db.js';

const { Pool } = pg;

const databaseUrl = (process.env.DATABASE_URL || '').trim();
if (!databaseUrl) {
  console.error('Error: DATABASE_URL environment variable is required to migrate into PostgreSQL.');
  process.exit(1);
}

if (!fs.existsSync(DB_PATH)) {
  console.error(`Error: Local SQLite database not found at ${DB_PATH}`);
  process.exit(1);
}

function mimeFromFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

await initDatabase();

const sqlite = new DatabaseSync(DB_PATH, { readonly: true });
const useSsl = process.env.PGSSLMODE !== 'disable';
const pool = new Pool({
  connectionString: databaseUrl,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

async function upsertMediaFromDisk(kind, baseDir, filename) {
  if (!filename) return null;
  const safeName = path.basename(filename);
  const fullPath = path.join(baseDir, safeName);
  if (!fs.existsSync(fullPath)) return null;

  const buffer = fs.readFileSync(fullPath);
  const mimeType = mimeFromFile(fullPath);
  const assetKey = `${kind}/${safeName}`;
  const now = new Date().toISOString();

  await pool.query(
    `INSERT INTO media_assets (asset_key, kind, mime_type, byte_size, data, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (asset_key) DO UPDATE
       SET mime_type = EXCLUDED.mime_type,
           byte_size = EXCLUDED.byte_size,
           data = EXCLUDED.data`,
    [assetKey, kind, mimeType, buffer.length, buffer, now]
  );
  return assetKey;
}

try {
  // 1. Migrate admins
  const admins = sqlite.prepare('SELECT * FROM admins').all();
  for (const admin of admins) {
    await pool.query(
      `INSERT INTO admins (username, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             updated_at = EXCLUDED.updated_at`,
      [admin.username, admin.password_hash, admin.created_at, admin.updated_at]
    );
  }
  console.log(`Migrated ${admins.length} admin account(s).`);

  // 2. Migrate tournament_settings & public media
  const settings = sqlite.prepare('SELECT * FROM tournament_settings WHERE id = 1').get();
  if (settings) {
    const qrKey = await upsertMediaFromDisk('qr', QR_DIR, settings.qr_image_filename);
    const bannerKey = await upsertMediaFromDisk('banner', MEDIA_DIR, settings.banner_image_filename);
    const heroKey = await upsertMediaFromDisk('hero', MEDIA_DIR, settings.hero_bg_filename);

    await pool.query(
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
           qr_image_filename = $23,
           banner_image_filename = $24,
           hero_bg_filename = $25,
           updated_at = $26
       WHERE id = 1`,
      [
        settings.featured_badge || '',
        settings.hero_pill || 'Official Free Fire Esports Portal',
        settings.hero_description || '',
        settings.match_format || '4-Player Squad',
        settings.verification_label || 'Admin Approved Slots',
        settings.privacy_label || 'Encrypted Roster Shield',
        settings.tournament_title || '',
        settings.tournament_subtitle || '',
        settings.entry_fee || '',
        settings.prize_pool || '',
        settings.first_prize || '',
        settings.second_prize || '',
        settings.third_prize || '',
        settings.tournament_date || '',
        settings.match_timing || '',
        settings.time_zone || 'IST',
        Number(settings.max_slots || 0),
        settings.registration_status === 'CLOSED' ? 'CLOSED' : 'OPEN',
        Number(settings.tournament_active ?? 1),
        settings.rules || '',
        settings.upi_id || '',
        settings.extra_highlights_json || '[]',
        qrKey,
        bannerKey,
        heroKey,
        settings.updated_at || new Date().toISOString()
      ]
    );
    console.log('Migrated tournament_settings and media assets.');
  }

  // 3. Migrate registrations & screenshots
  const regs = sqlite.prepare('SELECT * FROM registrations').all();
  for (const reg of regs) {
    const shotKey = await upsertMediaFromDisk(
      'screenshot',
      SCREENSHOTS_DIR,
      reg.payment_screenshot_filename
    );

    await pool.query(
      `INSERT INTO registrations (
        registration_code,
        team_name, team_name_normalized,
        captain_name, captain_phone, captain_phone_normalized,
        member2_name, member3_name, member4_name,
        payment_screenshot_filename, utr_number, payment_submitted_at,
        status, admin_note, reviewed_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      ON CONFLICT (registration_code) DO NOTHING`,
      [
        reg.registration_code,
        reg.team_name,
        reg.team_name_normalized,
        reg.captain_name,
        reg.captain_phone,
        reg.captain_phone_normalized,
        reg.member2_name,
        reg.member3_name,
        reg.member4_name,
        shotKey,
        reg.utr_number || null,
        reg.payment_submitted_at || null,
        reg.status || 'PENDING',
        reg.admin_note || null,
        reg.reviewed_at || null,
        reg.created_at
      ]
    );
  }
  console.log(`Migrated ${regs.length} team registration(s).`);
  console.log('SQLite -> PostgreSQL migration completed successfully.');
} finally {
  sqlite.close();
  await pool.end();
}

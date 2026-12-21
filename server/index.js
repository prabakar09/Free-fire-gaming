import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import {
  DIST_DIR,
  MEDIA_DIR,
  PORT,
  QR_DIR,
  SCREENSHOTS_DIR
} from './config.js';
import {
  clearAdminCookie,
  createAdminSessionToken,
  createReceiptToken,
  getAdminTokenFromRequest,
  hashPassword,
  setAdminCookie,
  verifyAdminSessionToken,
  verifyPassword,
  verifyReceiptToken
} from './auth.js';
import {
  createRegistration,
  db,
  formatAdminApplication,
  formatPublicTournament,
  formatSelfRegistration,
  getAdminStats,
  getTournamentSettingsRaw,
  initDatabase,
  resolveBannerFilePath,
  resolveHeroBgFilePath,
  resolveQrFilePath
} from './db.js';
import {
  cleanText,
  normalizePhone,
  validateRegistrationPayload,
  validateTournamentSettingsPayload
} from './validation.js';

await initDatabase();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

const ALLOWED_IMAGE_MIME = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp']
]);

function makeUploader(targetDir) {
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, targetDir),
      filename: (_req, file, cb) => {
        const ext = ALLOWED_IMAGE_MIME.get(file.mimetype) || '.png';
        cb(null, `${crypto.randomUUID()}${ext}`);
      }
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
        cb(new Error('Only PNG, JPG, JPEG, or WEBP image files are allowed (max 5 MB).'));
        return;
      }
      cb(null, true);
    }
  });
}

const uploadScreenshot = makeUploader(SCREENSHOTS_DIR);
const uploadQr = makeUploader(QR_DIR);
const uploadMedia = makeUploader(MEDIA_DIR);

function safeRemoveFile(dir, filename) {
  if (!filename) return;
  const fullPath = path.join(dir, path.basename(filename));
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // ignore cleanup failures
    }
  }
}

// Simple in-memory rate limiter for admin login
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 15;

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

function resolveAdminFromRequest(req) {
  const token = getAdminTokenFromRequest(req);
  if (!token) return null;
  const payload = verifyAdminSessionToken(token);
  if (!payload) return null;
  const admin = db
    .prepare('SELECT id, username FROM admins WHERE id = ?')
    .get(payload.sub);
  return admin || null;
}

function requireAdmin(req, res, next) {
  const admin = resolveAdminFromRequest(req);
  if (!admin) {
    return res.status(401).json({ error: 'Unauthorized. Admin authentication required.' });
  }
  req.admin = admin;
  return next();
}

function getReceiptTokenFromRequest(req) {
  const headerToken = req.headers['x-receipt-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  if (req.body && typeof req.body.token === 'string' && req.body.token.trim()) {
    return req.body.token.trim();
  }
  return '';
}

// -------------------- PUBLIC ROUTES --------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'PETAiKARAN GAMING API' });
});

app.get('/api/tournament', (_req, res) => {
  const settings = getTournamentSettingsRaw();
  res.setHeader('Cache-Control', 'no-store');
  res.json(formatPublicTournament(settings));
});

app.get('/api/public/qr', (_req, res) => {
  const filePath = resolveQrFilePath();
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'No UPI QR image uploaded by Admin.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(filePath);
});

app.get('/api/public/banner', (_req, res) => {
  const filePath = resolveBannerFilePath();
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Banner image not found.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(filePath);
});

app.get('/api/public/hero-bg', (_req, res) => {
  const filePath = resolveHeroBgFilePath();
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Hero background image not found.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(filePath);
});

app.post('/api/registrations', (req, res) => {
  const validation = validateRegistrationPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({
      error: 'Please correct the highlighted registration fields.',
      errors: validation.errors
    });
  }

  const outcome = createRegistration(validation.data);
  if (outcome.closed) {
    return res.status(403).json({
      error: outcome.closed,
      closed: true
    });
  }
  if (outcome.duplicate) {
    return res.status(409).json({
      error: outcome.duplicate.message,
      errors: {
        [outcome.duplicate.field]: outcome.duplicate.message
      }
    });
  }

  const reg = outcome.registration;
  const receiptToken = createReceiptToken(reg.registration_code);

  return res.status(201).json({
    message: `Registration successful! Team "${reg.team_name}" is registered with status PENDING.`,
    registration: formatSelfRegistration(reg),
    receiptToken
  });
});

app.post('/api/registrations/verify-self', (req, res) => {
  const code = cleanText(req.body?.registrationCode).toUpperCase();
  const phoneNorm = normalizePhone(req.body?.captainPhone);

  if (!code || !phoneNorm) {
    return res.status(400).json({
      error: 'Both Registration ID and Captain Contact Number are required.'
    });
  }

  const row = db
    .prepare(
      `SELECT * FROM registrations
       WHERE registration_code = ? AND captain_phone_normalized = ?
       LIMIT 1`
    )
    .get(code, phoneNorm);

  if (!row) {
    return res.status(404).json({
      error: 'No matching team registration found for those credentials.'
    });
  }

  const receiptToken = createReceiptToken(row.registration_code);
  return res.json({
    registration: formatSelfRegistration(row),
    receiptToken
  });
});

app.get('/api/registrations/self', (req, res) => {
  const code = cleanText(req.query.code).toUpperCase();
  const token = getReceiptTokenFromRequest(req);
  if (!code || !token || !verifyReceiptToken(token, code)) {
    return res.status(403).json({ error: 'Access denied for this registration record.' });
  }

  const row = db
    .prepare('SELECT * FROM registrations WHERE registration_code = ?')
    .get(code);
  if (!row) {
    return res.status(404).json({ error: 'Registration not found.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.json({ registration: formatSelfRegistration(row) });
});

app.post(
  '/api/registrations/:code/payment',
  uploadScreenshot.single('screenshot'),
  (req, res) => {
    const code = cleanText(req.params.code).toUpperCase();
    const token = getReceiptTokenFromRequest(req);

    if (!code || !token || !verifyReceiptToken(token, code)) {
      if (req.file) safeRemoveFile(SCREENSHOTS_DIR, req.file.filename);
      return res.status(403).json({
        error: 'Unauthorized. Register or verify your Registration ID to submit payment proof.'
      });
    }

    const existing = db
      .prepare('SELECT * FROM registrations WHERE registration_code = ?')
      .get(code);

    if (!existing) {
      if (req.file) safeRemoveFile(SCREENSHOTS_DIR, req.file.filename);
      return res.status(404).json({ error: 'Registration not found.' });
    }

    const utrNumber = cleanText(req.body?.utrNumber).slice(0, 60);
    if (!req.file && !utrNumber) {
      return res.status(400).json({
        error: 'Please upload a payment screenshot or enter your UPI Transaction / UTR ID.'
      });
    }

    const now = new Date().toISOString();
    const newFilename = req.file ? req.file.filename : existing.payment_screenshot_filename;

    if (req.file && existing.payment_screenshot_filename) {
      safeRemoveFile(SCREENSHOTS_DIR, existing.payment_screenshot_filename);
    }

    db.prepare(
      `UPDATE registrations
       SET payment_screenshot_filename = ?,
           utr_number = ?,
           payment_submitted_at = ?
       WHERE id = ?`
    ).run(
      newFilename || null,
      utrNumber || existing.utr_number || null,
      now,
      existing.id
    );

    const updated = db.prepare('SELECT * FROM registrations WHERE id = ?').get(existing.id);
    return res.json({
      message: 'Payment confirmation submitted! Our admin team will verify it shortly.',
      registration: formatSelfRegistration(updated)
    });
  }
);

app.get('/api/registrations/:code/screenshot', (req, res) => {
  const code = cleanText(req.params.code).toUpperCase();
  const token = getReceiptTokenFromRequest(req);
  if (!code || !token || !verifyReceiptToken(token, code)) {
    return res.status(403).json({ error: 'Unauthorized.' });
  }

  const row = db
    .prepare('SELECT payment_screenshot_filename FROM registrations WHERE registration_code = ?')
    .get(code);
  if (!row || !row.payment_screenshot_filename) {
    return res.status(404).json({ error: 'Payment screenshot not found.' });
  }

  const filePath = path.join(SCREENSHOTS_DIR, path.basename(row.payment_screenshot_filename));
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Payment screenshot file is missing.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(filePath);
});

// -------------------- ADMIN AUTH ROUTES --------------------

app.post('/api/admin/login', (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!checkLoginRateLimit(clientIp)) {
    return res.status(429).json({
      error: 'Too many login attempts. Please try again in 15 minutes.'
    });
  }

  const username = cleanText(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid admin credentials.' });
  }

  loginAttempts.delete(clientIp);
  const token = createAdminSessionToken(admin);
  setAdminCookie(res, token);

  return res.json({
    authenticated: true,
    admin: {
      id: admin.id,
      username: admin.username
    }
  });
});

app.post('/api/admin/logout', (_req, res) => {
  clearAdminCookie(res);
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
  const admin = resolveAdminFromRequest(req);
  if (!admin) {
    return res.json({ authenticated: false, admin: null });
  }
  return res.json({
    authenticated: true,
    admin: {
      id: admin.id,
      username: admin.username
    }
  });
});

// -------------------- PROTECTED ADMIN ROUTES --------------------

app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getAdminStats());
});

app.get('/api/admin/applications', requireAdmin, (req, res) => {
  const statusFilter = cleanText(req.query.status).toUpperCase();
  const searchQuery = cleanText(req.query.q).toLowerCase();

  let sql = 'SELECT * FROM registrations';
  const params = [];
  const clauses = [];

  if (['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
    clauses.push('status = ?');
    params.push(statusFilter);
  }

  if (searchQuery) {
    const likeTerm = `%${searchQuery}%`;
    clauses.push(
      `(LOWER(team_name) LIKE ? OR LOWER(registration_code) LIKE ? OR LOWER(captain_name) LIKE ? OR captain_phone LIKE ? OR LOWER(member2_name) LIKE ? OR LOWER(member3_name) LIKE ? OR LOWER(member4_name) LIKE ?)`
    );
    params.push(
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm,
      likeTerm
    );
  }

  if (clauses.length > 0) {
    sql += ` WHERE ${clauses.join(' AND ')}`;
  }

  sql += ' ORDER BY datetime(created_at) DESC, id DESC';

  const rows = db.prepare(sql).all(...params);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    stats: getAdminStats(),
    applications: rows.map(formatAdminApplication)
  });
});

app.get('/api/admin/applications/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }
  const row = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: 'Application not found.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ application: formatAdminApplication(row) });
});

app.get('/api/admin/applications/:id/screenshot', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }
  const row = db
    .prepare('SELECT payment_screenshot_filename FROM registrations WHERE id = ?')
    .get(id);
  if (!row || !row.payment_screenshot_filename) {
    return res.status(404).json({ error: 'No payment screenshot uploaded for this team.' });
  }
  const filePath = path.join(SCREENSHOTS_DIR, path.basename(row.payment_screenshot_filename));
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Payment screenshot file not found on disk.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(filePath);
});

app.patch('/api/admin/applications/:id/status', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid application ID.' });
  }

  const nextStatus = cleanText(req.body?.status).toUpperCase();
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Status must be APPROVED, REJECTED, or PENDING.' });
  }

  const existing = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Application not found.' });
  }

  const adminNote = cleanText(req.body?.adminNote).slice(0, 300);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE registrations
     SET status = ?, admin_note = ?, reviewed_at = ?
     WHERE id = ?`
  ).run(nextStatus, adminNote || null, nextStatus === 'PENDING' ? null : now, id);

  const updated = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
  return res.json({
    message: `Team "${updated.team_name}" marked as ${nextStatus}.`,
    application: formatAdminApplication(updated),
    stats: getAdminStats()
  });
});

app.put('/api/admin/tournament', requireAdmin, async (req, res) => {
  const validation = validateTournamentSettingsPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({
      error: 'Please check the highlighted tournament fields.',
      errors: validation.errors
    });
  }

  const d = validation.data;
  const now = new Date().toISOString();

  db.prepare(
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
  ).run(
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
  );

  const updated = getTournamentSettingsRaw();

  return res.json({
    message: 'Tournament settings saved and published immediately.',
    tournament: formatPublicTournament(updated)
  });
});

app.post(
  '/api/admin/tournament/qr',
  requireAdmin,
  uploadQr.single('qrImage'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a QR scanner image file to upload.' });
    }

    const current = getTournamentSettingsRaw();
    if (current?.qr_image_filename) {
      safeRemoveFile(QR_DIR, current.qr_image_filename);
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE tournament_settings SET qr_image_filename = ?, updated_at = ? WHERE id = 1'
    ).run(req.file.filename, now);

    const updated = getTournamentSettingsRaw();
    return res.json({
      message: 'Payment QR scanner image updated successfully.',
      tournament: formatPublicTournament(updated)
    });
  }
);

app.delete('/api/admin/tournament/qr', requireAdmin, (_req, res) => {
  const current = getTournamentSettingsRaw();
  if (current?.qr_image_filename) {
    safeRemoveFile(QR_DIR, current.qr_image_filename);
  }
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE tournament_settings SET qr_image_filename = NULL, updated_at = ? WHERE id = 1'
  ).run(now);
  const updated = getTournamentSettingsRaw();
  return res.json({
    message: 'UPI QR scanner image removed.',
    tournament: formatPublicTournament(updated)
  });
});

app.post(
  '/api/admin/tournament/banner',
  requireAdmin,
  uploadMedia.single('bannerImage'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a banner image file to upload.' });
    }
    const current = getTournamentSettingsRaw();
    if (current?.banner_image_filename) {
      safeRemoveFile(MEDIA_DIR, current.banner_image_filename);
    }
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE tournament_settings SET banner_image_filename = ?, updated_at = ? WHERE id = 1'
    ).run(req.file.filename, now);
    const updated = getTournamentSettingsRaw();
    return res.json({
      message: 'Tournament banner image updated live.',
      tournament: formatPublicTournament(updated)
    });
  }
);

app.delete('/api/admin/tournament/banner', requireAdmin, (_req, res) => {
  const current = getTournamentSettingsRaw();
  if (current?.banner_image_filename) {
    safeRemoveFile(MEDIA_DIR, current.banner_image_filename);
  }
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE tournament_settings SET banner_image_filename = NULL, updated_at = ? WHERE id = 1'
  ).run(now);
  const updated = getTournamentSettingsRaw();
  return res.json({
    message: 'Tournament banner reset to default artwork.',
    tournament: formatPublicTournament(updated)
  });
});

app.post(
  '/api/admin/tournament/hero-bg',
  requireAdmin,
  uploadMedia.single('heroImage'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a hero background image to upload.' });
    }
    const current = getTournamentSettingsRaw();
    if (current?.hero_bg_filename) {
      safeRemoveFile(MEDIA_DIR, current.hero_bg_filename);
    }
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE tournament_settings SET hero_bg_filename = ?, updated_at = ? WHERE id = 1'
    ).run(req.file.filename, now);
    const updated = getTournamentSettingsRaw();
    return res.json({
      message: 'Hero background image updated live.',
      tournament: formatPublicTournament(updated)
    });
  }
);

app.delete('/api/admin/tournament/hero-bg', requireAdmin, (_req, res) => {
  const current = getTournamentSettingsRaw();
  if (current?.hero_bg_filename) {
    safeRemoveFile(MEDIA_DIR, current.hero_bg_filename);
  }
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE tournament_settings SET hero_bg_filename = NULL, updated_at = ? WHERE id = 1'
  ).run(now);
  const updated = getTournamentSettingsRaw();
  return res.json({
    message: 'Hero background reset to default artwork.',
    tournament: formatPublicTournament(updated)
  });
});

app.put('/api/admin/password', requireAdmin, (req, res) => {
  const currentPassword =
    typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword),
    now,
    admin.id
  );

  return res.json({ message: 'Admin password updated successfully.' });
});

// -------------------- STATIC FRONTEND & ERROR HANDLER --------------------

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File size exceeds 5 MB limit.' });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Request failed.' });
  }
  return res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, () => {
  console.log(`PETAiKARAN GAMING server running at http://localhost:${PORT}`);
});

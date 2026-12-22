import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  DIST_DIR,
  HAS_SESSION_SECRET_ENV,
  IS_POSTGRES,
  IS_VERCEL,
  getAllowedCorsOrigins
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
  checkDatabaseHealth,
  createRegistration,
  getAdminApplicationById,
  getAdminApplicationScreenshot,
  getAdminById,
  getAdminByUsername,
  getAdminStats,
  getAdminWithPasswordById,
  getPublicMediaAsset,
  getPublicTournament,
  getRegistrationScreenshot,
  getSelfRegistration,
  initDatabase,
  isPostgresMode,
  listAdminApplications,
  removePublicMedia,
  savePaymentProof,
  savePublicMedia,
  updateAdminApplicationStatus,
  updateAdminPassword,
  updateTournamentSettings,
  verifySelfRegistration
} from './db.js';
import {
  cleanText,
  normalizePhone,
  validateRegistrationPayload,
  validateTournamentSettingsPayload
} from './validation.js';

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp'
]);

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 15;

export async function ensureDatabaseReady() {
  await initDatabase();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = getAllowedCorsOrigins();
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin) {
        callback(null, { origin: true, credentials: true });
        return;
      }

      const normalized = origin.replace(/\/+$/, '');
      const requestHost = String(
        req.headers['x-forwarded-host'] || req.headers.host || ''
      )
        .split(',')[0]
        .trim()
        .toLowerCase();

      let isSameHost = false;
      try {
        isSameHost = Boolean(requestHost) && new URL(normalized).host.toLowerCase() === requestHost;
      } catch {
        isSameHost = false;
      }

      let isAllowed = false;
      if (isSameHost) {
        isAllowed = true;
      } else if (allowedOrigins.length > 0) {
        isAllowed = allowedOrigins.includes(normalized) || allowedOrigins.includes('*');
      } else if (process.env.NODE_ENV !== 'production') {
        isAllowed = true;
      }

      if (isAllowed) {
        callback(null, {
          origin: true,
          credentials: true,
          methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
          allowedHeaders: ['Content-Type', 'Authorization', 'x-receipt-token']
        });
        return;
      }

      callback(
        new Error(
          allowedOrigins.length > 0
            ? `Origin ${origin} is not permitted by CORS.`
            : 'CORS origin not allowed. Set CORS_ORIGIN environment variable.'
        )
      );
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // Fail cleanly in serverless environments when Postgres is not yet configured
  app.use('/api', async (_req, res, next) => {
    try {
      if (IS_VERCEL && !IS_POSTGRES) {
        return res.status(503).json({
          ok: false,
          error:
            'PostgreSQL database is not configured. Add DATABASE_URL in Vercel Environment Variables.'
        });
      }
      await ensureDatabaseReady();
      return next();
    } catch (err) {
      return next(err);
    }
  });

  const maxUploadMb = IS_VERCEL ? 4 : 5;
  const uploadMemory = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
        cb(
          new Error(
            `Only PNG, JPG, JPEG, or WEBP image files are allowed (max ${maxUploadMb} MB).`
          )
        );
        return;
      }
      cb(null, true);
    }
  });

  const loginAttempts = new Map();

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

  async function resolveAdminFromRequest(req) {
    const token = getAdminTokenFromRequest(req);
    if (!token) return null;
    const payload = verifyAdminSessionToken(token);
    if (!payload) return null;
    return getAdminById(payload.sub);
  }

  async function requireAdmin(req, res, next) {
    try {
      const admin = await resolveAdminFromRequest(req);
      if (!admin) {
        return res.status(401).json({ error: 'Unauthorized. Admin authentication required.' });
      }
      req.admin = admin;
      return next();
    } catch (err) {
      return next(err);
    }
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

  function sendMediaBuffer(res, asset) {
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.send(asset.buffer);
  }

  // -------------------- PUBLIC ROUTES --------------------

  app.get('/api/health', async (_req, res) => {
    try {
      const dbEngine = await checkDatabaseHealth();
      return res.json({
        ok: true,
        service: 'PETAiKARAN GAMING API',
        database: dbEngine
      });
    } catch {
      return res.status(503).json({
        ok: false,
        error: 'Database health check failed'
      });
    }
  });

  app.get('/api/tournament', async (_req, res, next) => {
    try {
      const tournament = await getPublicTournament();
      res.setHeader('Cache-Control', 'no-store');
      return res.json(tournament);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/public/qr', async (_req, res, next) => {
    try {
      const asset = await getPublicMediaAsset('qr');
      if (!asset) {
        return res.status(404).json({ error: 'No UPI QR image uploaded by Admin.' });
      }
      return sendMediaBuffer(res, asset);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/public/banner', async (_req, res, next) => {
    try {
      const asset = await getPublicMediaAsset('banner');
      if (!asset) {
        if (IS_VERCEL) {
          return res.redirect('/images/tournament-banner.jpg');
        }
        return res.status(404).json({ error: 'Banner image not found.' });
      }
      return sendMediaBuffer(res, asset);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/public/hero-bg', async (_req, res, next) => {
    try {
      const asset = await getPublicMediaAsset('hero');
      if (!asset) {
        if (IS_VERCEL) {
          return res.redirect('/images/hero-bg.jpg');
        }
        return res.status(404).json({ error: 'Hero background image not found.' });
      }
      return sendMediaBuffer(res, asset);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/registrations', async (req, res, next) => {
    try {
      const validation = validateRegistrationPayload(req.body);
      if (!validation.valid) {
        return res.status(400).json({
          error: 'Please correct the highlighted registration fields.',
          errors: validation.errors
        });
      }

      const outcome = await createRegistration(validation.data);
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
      const receiptToken = createReceiptToken(reg.registrationCode);

      return res.status(201).json({
        message: `Registration successful! Team "${reg.teamName}" is registered with status PENDING.`,
        registration: reg,
        receiptToken
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/registrations/verify-self', async (req, res, next) => {
    try {
      const code = cleanText(req.body?.registrationCode).toUpperCase();
      const phoneNorm = normalizePhone(req.body?.captainPhone);

      if (!code || !phoneNorm) {
        return res.status(400).json({
          error: 'Both Registration ID and Captain Contact Number are required.'
        });
      }

      const reg = await verifySelfRegistration(code, phoneNorm);
      if (!reg) {
        return res.status(404).json({
          error: 'No matching team registration found for those credentials.'
        });
      }

      const receiptToken = createReceiptToken(reg.registrationCode);
      return res.json({
        registration: reg,
        receiptToken
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/registrations/self', async (req, res, next) => {
    try {
      const code = cleanText(req.query.code).toUpperCase();
      const token = getReceiptTokenFromRequest(req);
      if (!code || !token || !verifyReceiptToken(token, code)) {
        return res.status(403).json({ error: 'Access denied for this registration record.' });
      }

      const reg = await getSelfRegistration(code);
      if (!reg) {
        return res.status(404).json({ error: 'Registration not found.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json({ registration: reg });
    } catch (err) {
      return next(err);
    }
  });

  app.post(
    '/api/registrations/:code/payment',
    uploadMemory.single('screenshot'),
    async (req, res, next) => {
      try {
        const code = cleanText(req.params.code).toUpperCase();
        const token = getReceiptTokenFromRequest(req);

        if (!code || !token || !verifyReceiptToken(token, code)) {
          return res.status(403).json({
            error: 'Unauthorized. Register or verify your Registration ID to submit payment proof.'
          });
        }

        const utrNumber = cleanText(req.body?.utrNumber).slice(0, 60);
        if (!req.file && !utrNumber) {
          return res.status(400).json({
            error: 'Please upload a payment screenshot or enter your UPI Transaction / UTR ID.'
          });
        }

        const updated = await savePaymentProof(code, { utrNumber, file: req.file || null });
        if (!updated) {
          return res.status(404).json({ error: 'Registration not found.' });
        }

        return res.json({
          message: 'Payment confirmation submitted! Our admin team will verify it shortly.',
          registration: updated
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.get('/api/registrations/:code/screenshot', async (req, res, next) => {
    try {
      const code = cleanText(req.params.code).toUpperCase();
      const token = getReceiptTokenFromRequest(req);
      if (!code || !token || !verifyReceiptToken(token, code)) {
        return res.status(403).json({ error: 'Unauthorized.' });
      }

      const asset = await getRegistrationScreenshot(code);
      if (!asset) {
        return res.status(404).json({ error: 'Payment screenshot not found.' });
      }
      return sendMediaBuffer(res, asset);
    } catch (err) {
      return next(err);
    }
  });

  // -------------------- ADMIN AUTH ROUTES --------------------

  app.post('/api/admin/login', async (req, res, next) => {
    try {
      if (IS_VERCEL && !HAS_SESSION_SECRET_ENV) {
        return res.status(503).json({
          error:
            'Server security configuration incomplete: set SESSION_SECRET (>= 32 chars) in Vercel Environment Variables.'
        });
      }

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

      const admin = await getAdminByUsername(username);
      if (!admin || !verifyPassword(password, admin.password_hash)) {
        return res.status(401).json({ error: 'Invalid admin credentials.' });
      }

      loginAttempts.delete(clientIp);
      const token = createAdminSessionToken(admin);
      setAdminCookie(res, token);

      return res.json({
        authenticated: true,
        sessionToken: token,
        admin: {
          id: admin.id,
          username: admin.username
        }
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/admin/logout', (_req, res) => {
    clearAdminCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/admin/me', async (req, res, next) => {
    try {
      const admin = await resolveAdminFromRequest(req);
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
    } catch (err) {
      return next(err);
    }
  });

  // -------------------- PROTECTED ADMIN ROUTES --------------------

  app.get('/api/admin/stats', requireAdmin, async (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json(await getAdminStats());
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/admin/applications', requireAdmin, async (req, res, next) => {
    try {
      const result = await listAdminApplications({
        status: cleanText(req.query.status),
        search: cleanText(req.query.q)
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/admin/applications/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid application ID.' });
      }
      const application = await getAdminApplicationById(id);
      if (!application) {
        return res.status(404).json({ error: 'Application not found.' });
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ application });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/admin/applications/:id/screenshot', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid application ID.' });
      }
      const asset = await getAdminApplicationScreenshot(id);
      if (!asset) {
        return res.status(404).json({ error: 'No payment screenshot uploaded for this team.' });
      }
      return sendMediaBuffer(res, asset);
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/admin/applications/:id/status', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid application ID.' });
      }

      const nextStatus = cleanText(req.body?.status).toUpperCase();
      if (!['APPROVED', 'REJECTED', 'PENDING'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Status must be APPROVED, REJECTED, or PENDING.' });
      }

      const adminNote = cleanText(req.body?.adminNote).slice(0, 300);
      const updated = await updateAdminApplicationStatus(id, { status: nextStatus, adminNote });
      if (!updated) {
        return res.status(404).json({ error: 'Application not found.' });
      }

      return res.json({
        message: `Team "${updated.application.teamName}" marked as ${nextStatus}.`,
        application: updated.application,
        stats: updated.stats
      });
    } catch (err) {
      return next(err);
    }
  });

  app.put('/api/admin/tournament', requireAdmin, async (req, res, next) => {
    try {
      const validation = validateTournamentSettingsPayload(req.body);
      if (!validation.valid) {
        return res.status(400).json({
          error: 'Please check the highlighted tournament fields.',
          errors: validation.errors
        });
      }

      const tournament = await updateTournamentSettings(validation.data);
      return res.json({
        message: 'Tournament settings saved and published immediately.',
        tournament
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post(
    '/api/admin/tournament/qr',
    requireAdmin,
    uploadMemory.single('qrImage'),
    async (req, res, next) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Please select a QR scanner image file to upload.' });
        }
        const tournament = await savePublicMedia('qr', req.file);
        return res.json({
          message: 'Payment QR scanner image updated successfully.',
          tournament
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.delete('/api/admin/tournament/qr', requireAdmin, async (_req, res, next) => {
    try {
      const tournament = await removePublicMedia('qr');
      return res.json({
        message: 'UPI QR scanner image removed.',
        tournament
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post(
    '/api/admin/tournament/banner',
    requireAdmin,
    uploadMemory.single('bannerImage'),
    async (req, res, next) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Please select a banner image file to upload.' });
        }
        const tournament = await savePublicMedia('banner', req.file);
        return res.json({
          message: 'Tournament banner image updated live.',
          tournament
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.delete('/api/admin/tournament/banner', requireAdmin, async (_req, res, next) => {
    try {
      const tournament = await removePublicMedia('banner');
      return res.json({
        message: 'Tournament banner reset to default artwork.',
        tournament
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post(
    '/api/admin/tournament/hero-bg',
    requireAdmin,
    uploadMemory.single('heroImage'),
    async (req, res, next) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Please select a hero background image to upload.' });
        }
        const tournament = await savePublicMedia('hero', req.file);
        return res.json({
          message: 'Hero background image updated live.',
          tournament
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  app.delete('/api/admin/tournament/hero-bg', requireAdmin, async (_req, res, next) => {
    try {
      const tournament = await removePublicMedia('hero');
      return res.json({
        message: 'Hero background reset to default artwork.',
        tournament
      });
    } catch (err) {
      return next(err);
    }
  });

  app.put('/api/admin/password', requireAdmin, async (req, res, next) => {
    try {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current and new passwords are required.' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }

      const admin = await getAdminWithPasswordById(req.admin.id);
      if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      await updateAdminPassword(admin.id, hashPassword(newPassword));
      return res.json({ message: 'Admin password updated successfully.' });
    } catch (err) {
      return next(err);
    }
  });

  // -------------------- STATIC FRONTEND & ERROR HANDLER --------------------

  if (!IS_VERCEL && fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      return res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else if (!IS_VERCEL) {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        service: 'PETAiKARAN GAMING API',
        mode: isPostgresMode() ? 'postgresql' : 'sqlite'
      });
    });
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: `File size exceeds ${maxUploadMb} MB limit.` });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      const status = err.message?.includes('CORS') ? 403 : 400;
      return res.status(status).json({ error: err.message || 'Request failed.' });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

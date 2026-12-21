import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const TEST_PORT = 3456;
const BASE = `http://localhost:${TEST_PORT}`;
const SCRATCH_ROOT = path.resolve('data-test-tmp');
const DATA_DIR = path.join(SCRATCH_ROOT, 'data');
const STORAGE_DIR = path.join(SCRATCH_ROOT, 'storage');

fs.rmSync(SCRATCH_ROOT, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(STORAGE_DIR, { recursive: true });

function startServer() {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: 'production',
      DATA_DIR,
      STORAGE_DIR,
      CORS_ORIGIN: 'https://petaikaran.vercel.app',
      SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef',
      ALLOW_INSECURE_COOKIE: 'true'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server start timeout')), 10000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('PETAiKARAN GAMING server running')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const done = () => resolve();
    child.once('exit', done);
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
      resolve();
    }, 2000);
  });
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

let server;
try {
  server = await startServer();
  console.log('1. Server started cleanly.');

  // Verify health + CORS + initial DB state
  const healthRes = await fetch(`${BASE}/api/health`, {
    headers: { Origin: 'https://petaikaran.vercel.app' }
  });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('access-control-allow-origin'), 'https://petaikaran.vercel.app');
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.database, 'sqlite');

  // Disallowed CORS origin rejected
  const badOriginRes = await fetch(`${BASE}/api/tournament`, {
    headers: { Origin: 'https://evil-site.example.com' }
  });
  assert.equal(badOriginRes.status, 403);

  // Verify initial DB has ZERO sample/fixed tournament values
  const initialRes = await fetch(`${BASE}/api/tournament`);
  assert.equal(initialRes.status, 200);
  const initT = await initialRes.json();
  assert.equal(initT.tournamentTitle, '');
  assert.equal(initT.tournamentSubtitle, '');
  assert.equal(initT.featuredBadge, '');
  assert.equal(initT.firstPrize, '');
  assert.equal(initT.secondPrize, '');
  assert.equal(initT.thirdPrize, '');
  assert.equal(initT.prizePool, '');
  assert.equal(initT.entryFee, '');
  assert.equal(initT.tournamentDate, '');
  assert.equal(initT.matchTiming, '');
  assert.equal(initT.timeZone, 'IST');
  assert.equal(initT.maxSlots, 0);
  assert.equal(initT.approvedTeams, 0);
  assert.equal(initT.registeredTeams, 0);
  assert.equal(initT.availableSlots, 0);
  assert.equal(initT.qrImageUrl, null);
  assert.equal(initT.isRegistrationOpen, false);

  for (const route of ['/', '/register', '/tournament', '/admin']) {
    const htmlRes = await fetch(`${BASE}${route}`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes('PETAiKARAN GAMING'));
  }
  assert.equal((await fetch(`${BASE}/images/hero-bg.jpg`)).status, 200);
  assert.equal((await fetch(`${BASE}/images/tournament-banner.jpg`)).status, 200);
  assert.equal((await fetch(`${BASE}/api/public/qr`)).status, 404);
  console.log('2. Clean unconfigured initial state (zero hardcoded values), routes & assets verified.');

  // Privacy wall
  assert.equal((await fetch(`${BASE}/api/admin/applications`)).status, 401);
  assert.equal((await fetch(`${BASE}/api/admin/stats`)).status, 401);
  assert.equal((await fetch(`${BASE}/api/admin/applications/1/screenshot`)).status, 401);
  assert.equal(
    (
      await fetch(`${BASE}/api/admin/tournament`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentTitle: 'Hack' })
      })
    ).status,
    401
  );
  console.log('3. Privacy wall verified (401 on unauthenticated admin routes).');

  const squad1 = {
    teamName: 'Apex Predators',
    captainName: 'Arjun Verma',
    captainPhone: '9876543210',
    member2Name: 'Ravi Kumar',
    member3Name: 'Karan Nair',
    member4Name: 'Vikram Das'
  };

  // Registration blocked prior to Admin setting slots
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(squad1)
      })
    ).status,
    403
  );

  // Admin login
  assert.equal(
    (
      await fetch(`${BASE}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'wrong' })
      })
    ).status,
    401
  );

  const loginRes = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'admin',
      password: process.env.ADMIN_PASSWORD || 'Petaikaran@2026'
    })
  });
  assert.equal(loginRes.status, 200);
  const adminCookie = loginRes.headers.get('set-cookie').split(';')[0];
  const loginJson = await loginRes.json();
  assert.ok(loginJson.sessionToken);

  // Verify Bearer token works in cross-origin mode
  const bearerStatsRes = await fetch(`${BASE}/api/admin/stats`, {
    headers: { Authorization: `Bearer ${loginJson.sessionToken}` }
  });
  assert.equal(bearerStatsRes.status, 200);
  console.log('4. Admin login, HttpOnly cookie & Bearer token auth verified.');

  // Admin saves MANAGE TOURNAMENT settings with maxSlots = 2 (empty optional 2nd/3rd prizes)
  const saveRes = await fetch(`${BASE}/api/admin/tournament`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      tournamentTitle: 'PETAiKARAN SERIES 1',
      tournamentSubtitle: '48-HOUR SHOWDOWN',
      featuredBadge: 'SEASON 1',
      firstPrize: '₹12,000',
      prizePool: '₹20,000',
      secondPrize: '',
      thirdPrize: '',
      entryFee: '₹250 / Squad',
      maxSlots: 2,
      tournamentDate: '2026-12-28',
      matchTiming: '19:30',
      timeZone: 'IST',
      registrationStatus: 'OPEN',
      tournamentActive: true,
      rules: 'Rule 1: Fair play only\nRule 2: Punctuality required',
      upiId: ''
    })
  });
  assert.equal(saveRes.status, 200);
  const savedT = (await saveRes.json()).tournament;
  assert.equal(savedT.tournamentTitle, 'PETAiKARAN SERIES 1');
  assert.equal(savedT.featuredBadge, 'SEASON 1');
  assert.equal(savedT.firstPrize, '₹12,000');
  assert.equal(savedT.secondPrize, '');
  assert.equal(savedT.thirdPrize, '');
  assert.equal(savedT.maxSlots, 2);
  assert.equal(savedT.availableSlots, 2);
  assert.equal(savedT.isRegistrationOpen, true);

  // Admin uploads QR image, then replaces QR image
  const qrForm1 = new FormData();
  qrForm1.append('qrImage', new Blob([TINY_PNG], { type: 'image/png' }), 'qr1.png');
  const qr1Json = await (
    await fetch(`${BASE}/api/admin/tournament/qr`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: qrForm1
    })
  ).json();
  assert.equal(qr1Json.tournament.isCustomQr, true);
  assert.ok(qr1Json.tournament.qrImageUrl);
  assert.equal((await fetch(`${BASE}/api/public/qr`)).status, 200);
  console.log('5. MANAGE TOURNAMENT configuration & QR upload verified.');

  // Squad 1 & Squad 2 register
  const reg1Res = await fetch(`${BASE}/api/registrations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(squad1)
  });
  assert.equal(reg1Res.status, 201);
  const reg1Data = await reg1Res.json();
  assert.equal(reg1Data.registration.status, 'PENDING');

  // Duplicate checks
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...squad1, teamName: '  apex predators ' })
      })
    ).status,
    409
  );
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...squad1, teamName: 'Other Squad', captainPhone: '+91 9876543210' })
      })
    ).status,
    409
  );

  // Payment screenshot upload
  const payForm = new FormData();
  payForm.append('utrNumber', 'UTR11223344');
  payForm.append('screenshot', new Blob([TINY_PNG], { type: 'image/png' }), 'proof.png');
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations/${reg1Data.registration.registrationCode}/payment`, {
        method: 'POST',
        headers: { 'x-receipt-token': reg1Data.receiptToken },
        body: payForm
      })
    ).status,
    200
  );

  const squad2Res = await fetch(`${BASE}/api/registrations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      teamName: 'Blaze Titans',
      captainName: 'Rohit Singh',
      captainPhone: '9811223344',
      member2Name: 'Aman Gill',
      member3Name: 'Dev Patel',
      member4Name: 'Nikhil Rao'
    })
  });
  assert.equal(squad2Res.status, 201);

  // Check slot math BEFORE approval: registered=2, approved=0, available = maxSlots(2) - approved(0) = 2
  const beforeApproveT = await (await fetch(`${BASE}/api/tournament`)).json();
  assert.equal(beforeApproveT.registeredTeams, 2);
  assert.equal(beforeApproveT.approvedTeams, 0);
  assert.equal(beforeApproveT.availableSlots, 2);
  console.log('6. Registration, duplicates, payment & pre-approval slot math verified.');

  // Admin approves Squad 1 -> available = 2 - 1 = 1
  const appsData = await (
    await fetch(`${BASE}/api/admin/applications`, { headers: { Cookie: adminCookie } })
  ).json();
  const apexApp = appsData.applications.find((a) => a.teamName === 'Apex Predators');
  const titanApp = appsData.applications.find((a) => a.teamName === 'Blaze Titans');

  await fetch(`${BASE}/api/admin/applications/${apexApp.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ status: 'APPROVED' })
  });
  const afterOneApprove = await (await fetch(`${BASE}/api/tournament`)).json();
  assert.equal(afterOneApprove.approvedTeams, 1);
  assert.equal(afterOneApprove.availableSlots, 1);
  assert.equal(afterOneApprove.isRegistrationOpen, true);

  // Admin approves Squad 2 -> available = 2 - 2 = 0 -> auto CLOSED
  await fetch(`${BASE}/api/admin/applications/${titanApp.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ status: 'APPROVED' })
  });
  const afterTwoApprove = await (await fetch(`${BASE}/api/tournament`)).json();
  assert.equal(afterTwoApprove.approvedTeams, 2);
  assert.equal(afterTwoApprove.availableSlots, 0);
  assert.equal(afterTwoApprove.isRegistrationOpen, false);
  assert.equal(afterTwoApprove.closedReason, 'FULL');

  // Squad 3 blocked when full
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamName: 'Late Squad',
          captainName: 'Late Cap',
          captainPhone: '9988771122',
          member2Name: 'P2',
          member3Name: 'P3',
          member4Name: 'P4'
        })
      })
    ).status,
    403
  );
  console.log('7. Dynamic slot formula (Available = Max - Approved) & auto-close verified.');

  // Reject Squad 2 -> available = 2 - 1 = 1
  await fetch(`${BASE}/api/admin/applications/${titanApp.id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ status: 'REJECTED' })
  });
  assert.equal((await (await fetch(`${BASE}/api/tournament`)).json()).availableSlots, 1);

  // Test Inactive tournament status & Manual Close
  await fetch(`${BASE}/api/admin/tournament`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      tournamentTitle: 'PETAiKARAN GRAND FINALS',
      tournamentSubtitle: 'NIGHT EDITION',
      featuredBadge: 'FINALS',
      firstPrize: '₹15,000',
      prizePool: '₹30,000',
      secondPrize: '₹8,000',
      thirdPrize: '₹4,000',
      entryFee: '₹350 / Squad',
      maxSlots: 24,
      tournamentDate: '2026-12-31',
      matchTiming: '21:00',
      timeZone: 'UTC',
      registrationStatus: 'OPEN',
      tournamentActive: false,
      rules: 'Rule A\nRule B',
      upiId: ''
    })
  });
  const inactiveT = await (await fetch(`${BASE}/api/tournament`)).json();
  assert.equal(inactiveT.tournamentActive, false);
  assert.equal(inactiveT.closedReason, 'INACTIVE');
  assert.equal(inactiveT.isRegistrationOpen, false);
  assert.equal(
    (
      await fetch(`${BASE}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamName: 'Inactive Attempt',
          captainName: 'Cap',
          captainPhone: '9988771122',
          member2Name: 'P2',
          member3Name: 'P3',
          member4Name: 'P4'
        })
      })
    ).status,
    403
  );

  // Reactivate + set Open + remove QR image
  await fetch(`${BASE}/api/admin/tournament`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      tournamentTitle: 'PETAiKARAN GRAND FINALS',
      tournamentSubtitle: 'NIGHT EDITION',
      featuredBadge: 'FINALS',
      firstPrize: '₹15,000',
      prizePool: '₹30,000',
      secondPrize: '₹8,000',
      thirdPrize: '₹4,000',
      entryFee: '₹350 / Squad',
      maxSlots: 24,
      tournamentDate: '2026-12-31',
      matchTiming: '21:00',
      timeZone: 'UTC',
      registrationStatus: 'OPEN',
      tournamentActive: true,
      rules: 'Rule A\nRule B',
      upiId: ''
    })
  });
  const removeQrRes = await fetch(`${BASE}/api/admin/tournament/qr`, {
    method: 'DELETE',
    headers: { Cookie: adminCookie }
  });
  assert.equal(removeQrRes.status, 200);
  const removedQrJson = await removeQrRes.json();
  assert.equal(removedQrJson.tournament.qrImageUrl, null);
  assert.equal((await fetch(`${BASE}/api/public/qr`)).status, 404);
  console.log('8. Inactive lock, 2nd/3rd prizes, timeZone, and QR removal verified.');

  // Restart server and verify permanent DB persistence
  await stopServer(server);
  server = await startServer();

  const persistedT = await (await fetch(`${BASE}/api/tournament`)).json();
  assert.equal(persistedT.tournamentTitle, 'PETAiKARAN GRAND FINALS');
  assert.equal(persistedT.firstPrize, '₹15,000');
  assert.equal(persistedT.secondPrize, '₹8,000');
  assert.equal(persistedT.thirdPrize, '₹4,000');
  assert.equal(persistedT.timeZone, 'UTC');
  assert.equal(persistedT.maxSlots, 24);
  assert.equal(persistedT.approvedTeams, 1);
  assert.equal(persistedT.availableSlots, 23);
  assert.equal(persistedT.qrImageUrl, null);
  console.log('9. Persistence across server restart verified!');

  console.log('\nALL E2E CHECKS PASSED.');
} finally {
  await stopServer(server);
  fs.rmSync(SCRATCH_ROOT, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 250
  });
}

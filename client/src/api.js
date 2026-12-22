const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const ADMIN_TOKEN_STORAGE_KEY = 'pkg_admin_token';

export function resolveApiUrl(pathOrUrl) {
  if (!pathOrUrl) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${API_BASE}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}

export function getAdminToken() {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAdminAuthHeaders() {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function normalizeTournamentMedia(tournament) {
  if (!tournament) return tournament;
  return {
    ...tournament,
    qrImageUrl: tournament.qrImageUrl ? resolveApiUrl(tournament.qrImageUrl) : null,
    bannerImageUrl: tournament.bannerImageUrl
      ? resolveApiUrl(tournament.bannerImageUrl)
      : tournament.bannerImageUrl,
    heroBgUrl: tournament.heroBgUrl ? resolveApiUrl(tournament.heroBgUrl) : tournament.heroBgUrl
  };
}

function normalizeApplication(app) {
  if (!app) return app;
  return {
    ...app,
    screenshotUrl: app.screenshotUrl ? resolveApiUrl(app.screenshotUrl) : null
  };
}

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html') || /^\s*</.test(text)) {
    return {
      error:
        'Backend API returned HTML instead of JSON. Check Vercel /api routing or VITE_API_BASE_URL.',
      isHtmlFallback: true
    };
  }
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

export async function apiRequest(pathOrUrl, options = {}) {
  const url = resolveApiUrl(pathOrUrl);
  const { headers: optHeaders, ...rest } = options;
  const mergedHeaders = {
    ...(url.includes('/api/admin') ? getAdminAuthHeaders() : {}),
    ...(optHeaders || {})
  };

  const res = await fetch(url, {
    credentials: 'include',
    headers: mergedHeaders,
    ...rest
  });
  const data = await parseJsonSafe(res);
  if (data.isHtmlFallback) {
    const err = new Error(data.error);
    err.status = 502;
    err.errors = {};
    throw err;
  }
  if (!res.ok) {
    if (res.status === 401 && url.includes('/api/admin')) {
      setAdminToken('');
    }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data.errors || {};
    throw err;
  }
  return data;
}

export async function fetchPublicTournament() {
  const data = await apiRequest('/api/tournament', { cache: 'no-store' });
  return normalizeTournamentMedia(data);
}

export function submitTeamRegistration(payload) {
  return apiRequest('/api/registrations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function verifySelfRegistration(registrationCode, captainPhone) {
  return apiRequest('/api/registrations/verify-self', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ registrationCode, captainPhone })
  });
}

export function fetchSelfRegistration(code, token) {
  return apiRequest(`/api/registrations/self?code=${encodeURIComponent(code)}`, {
    headers: { 'x-receipt-token': token },
    cache: 'no-store'
  });
}

export function submitPaymentConfirmation(code, token, formData) {
  return apiRequest(`/api/registrations/${encodeURIComponent(code)}/payment`, {
    method: 'POST',
    headers: { 'x-receipt-token': token },
    body: formData
  });
}

// Admin APIs
export function fetchAdminMe() {
  return apiRequest('/api/admin/me', { cache: 'no-store' });
}

export async function adminLogin(username, password) {
  const res = await apiRequest('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  if (res.sessionToken) {
    setAdminToken(res.sessionToken);
  }
  return res;
}

export async function adminLogout() {
  try {
    await apiRequest('/api/admin/logout', { method: 'POST' });
  } finally {
    setAdminToken('');
  }
}

export async function fetchAdminApplications(status = 'ALL', query = '') {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString();
  const data = await apiRequest(`/api/admin/applications${qs ? `?${qs}` : ''}`, {
    cache: 'no-store'
  });
  return {
    ...data,
    applications: Array.isArray(data.applications)
      ? data.applications.map(normalizeApplication)
      : []
  };
}

export async function updateApplicationStatus(id, status, adminNote = '') {
  const data = await apiRequest(`/api/admin/applications/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminNote })
  });
  return {
    ...data,
    application: normalizeApplication(data.application)
  };
}

export async function updateTournamentSettings(payload) {
  const data = await apiRequest('/api/admin/tournament', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function uploadQrImage(file) {
  const form = new FormData();
  form.append('qrImage', file);
  const data = await apiRequest('/api/admin/tournament/qr', {
    method: 'POST',
    body: form
  });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function resetQrImage() {
  const data = await apiRequest('/api/admin/tournament/qr', { method: 'DELETE' });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function uploadBannerImage(file) {
  const form = new FormData();
  form.append('bannerImage', file);
  const data = await apiRequest('/api/admin/tournament/banner', {
    method: 'POST',
    body: form
  });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function resetBannerImage() {
  const data = await apiRequest('/api/admin/tournament/banner', { method: 'DELETE' });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function uploadHeroBgImage(file) {
  const form = new FormData();
  form.append('heroImage', file);
  const data = await apiRequest('/api/admin/tournament/hero-bg', {
    method: 'POST',
    body: form
  });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export async function resetHeroBgImage() {
  const data = await apiRequest('/api/admin/tournament/hero-bg', { method: 'DELETE' });
  return {
    ...data,
    tournament: normalizeTournamentMedia(data.tournament)
  };
}

export function broadcastTournamentUpdate() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('pkg_tournament_updates');
      ch.postMessage({ type: 'UPDATED', at: Date.now() });
      ch.close();
    }
    localStorage.setItem('pkg_tournament_updated_at', String(Date.now()));
  } catch {
    // ignore storage/channel errors
  }
}

export function changeAdminPassword(currentPassword, newPassword) {
  return apiRequest('/api/admin/password', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
}

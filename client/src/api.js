async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

export async function apiRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    ...options
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data.errors || {};
    throw err;
  }
  return data;
}

export function fetchPublicTournament() {
  return apiRequest('/api/tournament', { cache: 'no-store' });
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
  return apiRequest(
    `/api/registrations/self?code=${encodeURIComponent(code)}`,
    {
      headers: { 'x-receipt-token': token },
      cache: 'no-store'
    }
  );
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

export function adminLogin(username, password) {
  return apiRequest('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
}

export function adminLogout() {
  return apiRequest('/api/admin/logout', { method: 'POST' });
}

export function fetchAdminApplications(status = 'ALL', query = '') {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString();
  return apiRequest(`/api/admin/applications${qs ? `?${qs}` : ''}`, {
    cache: 'no-store'
  });
}

export function updateApplicationStatus(id, status, adminNote = '') {
  return apiRequest(`/api/admin/applications/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminNote })
  });
}

export function updateTournamentSettings(payload) {
  return apiRequest('/api/admin/tournament', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function uploadQrImage(file) {
  const form = new FormData();
  form.append('qrImage', file);
  return apiRequest('/api/admin/tournament/qr', {
    method: 'POST',
    body: form
  });
}

export function resetQrImage() {
  return apiRequest('/api/admin/tournament/qr', { method: 'DELETE' });
}

export function uploadBannerImage(file) {
  const form = new FormData();
  form.append('bannerImage', file);
  return apiRequest('/api/admin/tournament/banner', {
    method: 'POST',
    body: form
  });
}

export function resetBannerImage() {
  return apiRequest('/api/admin/tournament/banner', { method: 'DELETE' });
}

export function uploadHeroBgImage(file) {
  const form = new FormData();
  form.append('heroImage', file);
  return apiRequest('/api/admin/tournament/hero-bg', {
    method: 'POST',
    body: form
  });
}

export function resetHeroBgImage() {
  return apiRequest('/api/admin/tournament/hero-bg', { method: 'DELETE' });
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

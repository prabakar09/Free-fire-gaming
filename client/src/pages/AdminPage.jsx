import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  XCircle
} from 'lucide-react';
import {
  adminLogin,
  adminLogout,
  broadcastTournamentUpdate,
  changeAdminPassword,
  fetchAdminApplications,
  fetchAdminMe,
  fetchPublicTournament,
  getAdminAuthHeaders,
  resetBannerImage,
  resetHeroBgImage,
  resetQrImage,
  resolveApiUrl,
  updateApplicationStatus,
  updateTournamentSettings,
  uploadBannerImage,
  uploadHeroBgImage,
  uploadQrImage
} from '../api';
import StatusBadge from '../components/StatusBadge';
import { toDateInputValue, toTimeInputValue } from '../utils/formatters';

function AuthenticatedImage({ src, alt, style }) {
  const [blobUrl, setBlobUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!src) return undefined;
    let active = true;
    let createdUrl = '';
    setFailed(false);

    fetch(resolveApiUrl(src), {
      credentials: 'include',
      headers: getAdminAuthHeaders(),
      cache: 'no-store'
    })
      .then((res) => {
        if (!res.ok) throw new Error('Image fetch failed');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (failed) {
    return (
      <p style={{ margin: 0, color: '#f87171', fontSize: '0.85rem' }}>
        Unable to load payment screenshot.
      </p>
    );
  }
  if (!blobUrl) {
    return (
      <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
        Loading payment screenshot...
      </p>
    );
  }
  return <img src={blobUrl} alt={alt} style={style} />;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export default function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [authChecking, setAuthChecking] = useState(true);
  const [adminUser, setAdminUser] = useState(null);

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Dashboard state
  const initialTab = searchParams.get('tab') === 'settings' ? 'settings' : 'applications';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [applications, setApplications] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingApps, setLoadingApps] = useState(false);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [dashboardMsg, setDashboardMsg] = useState('');
  const [dashboardErr, setDashboardErr] = useState('');

  // Modal state
  const [selectedApp, setSelectedApp] = useState(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');

  // Settings state
  const [settingsForm, setSettingsForm] = useState({
    featuredBadge: '',
    heroPill: '',
    heroDescription: '',
    matchFormat: '',
    verificationLabel: '',
    privacyLabel: '',
    tournamentTitle: '',
    tournamentSubtitle: '',
    entryFee: '',
    prizePool: '',
    firstPrize: '',
    secondPrize: '',
    thirdPrize: '',
    tournamentDate: '',
    matchTiming: '',
    timeZone: 'IST',
    maxSlots: '',
    registrationStatus: 'OPEN',
    tournamentActive: true,
    rules: '',
    upiId: '',
    extraHighlights: []
  });
  const [slotSummary, setSlotSummary] = useState({
    registeredTeams: 0,
    approvedTeams: 0,
    availableSlots: 0,
    maxSlots: 0,
    isRegistrationOpen: false,
    tournamentActive: true
  });
  const [isEditingSettings, setIsEditingSettings] = useState(false);
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [isCustomQr, setIsCustomQr] = useState(false);
  const [qrFile, setQrFile] = useState(null);
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [isCustomBanner, setIsCustomBanner] = useState(false);
  const [bannerFile, setBannerFile] = useState(null);
  const [heroBgUrl, setHeroBgUrl] = useState('');
  const [isCustomHeroBg, setIsCustomHeroBg] = useState(false);
  const [heroFile, setHeroFile] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [settingsErr, setSettingsErr] = useState('');

  // Password update state
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const loadApplications = useCallback(async (filterStatus = statusFilter, query = searchQuery) => {
    setLoadingApps(true);
    try {
      const res = await fetchAdminApplications(filterStatus, query);
      setStats(res.stats);
      setApplications(res.applications);
    } catch (err) {
      if (err.status === 401) {
        setAdminUser(null);
      } else {
        setDashboardErr(err.message || 'Failed to load applications.');
      }
    } finally {
      setLoadingApps(false);
    }
  }, [statusFilter, searchQuery]);

  const applyLoadedSettings = useCallback((t) => {
    setSettingsForm({
      featuredBadge: t.featuredBadge || '',
      heroPill: t.heroPill || '',
      heroDescription: t.heroDescription || '',
      matchFormat: t.matchFormat || '',
      verificationLabel: t.verificationLabel || '',
      privacyLabel: t.privacyLabel || '',
      tournamentTitle: t.tournamentTitle || '',
      tournamentSubtitle: t.tournamentSubtitle || '',
      entryFee: t.entryFee || '',
      prizePool: t.prizePool || '',
      firstPrize: t.firstPrize || '',
      secondPrize: t.secondPrize || '',
      thirdPrize: t.thirdPrize || '',
      tournamentDate: toDateInputValue(t.tournamentDate) || t.tournamentDate || '',
      matchTiming: toTimeInputValue(t.matchTiming) || t.matchTiming || '',
      timeZone: t.timeZone || 'IST',
      maxSlots: Number(t.maxSlots) > 0 ? String(t.maxSlots) : '',
      registrationStatus: t.registrationStatus === 'CLOSED' ? 'CLOSED' : 'OPEN',
      tournamentActive: t.tournamentActive !== false,
      rules: t.rules || '',
      upiId: t.upiId || '',
      extraHighlights: Array.isArray(t.extraHighlights) ? t.extraHighlights : []
    });
    setSlotSummary({
      registeredTeams: Number(t.registeredTeams || 0),
      approvedTeams: Number(t.approvedTeams || 0),
      availableSlots: Number(t.availableSlots || 0),
      maxSlots: Number(t.maxSlots || 0),
      isRegistrationOpen: Boolean(t.isRegistrationOpen),
      tournamentActive: t.tournamentActive !== false
    });
    setQrImageUrl(t.qrImageUrl || '');
    setIsCustomQr(Boolean(t.isCustomQr));
    setBannerImageUrl(t.bannerImageUrl || '');
    setIsCustomBanner(Boolean(t.isCustomBanner));
    setHeroBgUrl(t.heroBgUrl || '');
    setIsCustomHeroBg(Boolean(t.isCustomHeroBg));
  }, []);

  const loadTournamentSettings = useCallback(async () => {
    try {
      const t = await fetchPublicTournament();
      applyLoadedSettings(t);
    } catch {
      // handled gracefully
    }
  }, [applyLoadedSettings]);

  useEffect(() => {
    fetchAdminMe()
      .then((res) => {
        if (res.authenticated) {
          setAdminUser(res.admin);
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    if (!adminUser) return;
    loadApplications(statusFilter, searchQuery);
  }, [adminUser, statusFilter, searchQuery, loadApplications]);

  useEffect(() => {
    if (!adminUser) return;
    loadTournamentSettings();
  }, [adminUser, loadTournamentSettings]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await adminLogin(username.trim(), password);
      setAdminUser(res.admin);
      setPassword('');
    } catch (err) {
      setLoginError(err.message || 'Invalid credentials.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await adminLogout().catch(() => {});
    setAdminUser(null);
    setApplications([]);
    setSelectedApp(null);
  };

  const handleStatusUpdate = async (appId, nextStatus, note = '') => {
    setActionBusyId(appId);
    setDashboardErr('');
    setDashboardMsg('');
    try {
      const res = await updateApplicationStatus(appId, nextStatus, note);
      setStats(res.stats);
      setApplications((prev) =>
        prev
          .map((item) => (item.id === appId ? res.application : item))
          .filter((item) => statusFilter === 'ALL' || item.status === statusFilter)
      );
      if (selectedApp?.id === appId) {
        setSelectedApp(res.application);
      }
      setDashboardMsg(res.message);
      loadTournamentSettings();
      broadcastTournamentUpdate();
    } catch (err) {
      setDashboardErr(err.message || 'Status update failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const openDetailModal = (app) => {
    setSelectedApp(app);
    setAdminNoteInput(app.adminNote || '');
  };

  const applyTournamentResponse = (t) => {
    applyLoadedSettings(t);
    broadcastTournamentUpdate();
  };

  const handleSettingsSave = async (e) => {
    e.preventDefault();
    if (!isEditingSettings) return;
    setSettingsErr('');
    setSettingsMsg('');
    setSavingSettings(true);
    try {
      const res = await updateTournamentSettings({
        ...settingsForm,
        maxSlots: settingsForm.maxSlots === '' ? '' : Number(settingsForm.maxSlots)
      });
      applyTournamentResponse(res.tournament);
      setIsEditingSettings(false);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Could not update tournament settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCancelSettingsEdit = () => {
    setIsEditingSettings(false);
    setSettingsErr('');
    loadTournamentSettings();
  };

  const handleQrUpload = async (e) => {
    e.preventDefault();
    if (!qrFile) {
      setSettingsErr('Select a QR image file first.');
      return;
    }
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingQr(true);
    try {
      const res = await uploadQrImage(qrFile);
      applyTournamentResponse(res.tournament);
      setQrFile(null);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'QR upload failed.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleQrReset = async () => {
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingQr(true);
    try {
      const res = await resetQrImage();
      applyTournamentResponse(res.tournament);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Failed to reset QR image.');
    } finally {
      setUploadingQr(false);
    }
  };

  const handleBannerUpload = async (e) => {
    e.preventDefault();
    if (!bannerFile) {
      setSettingsErr('Select a banner image file first.');
      return;
    }
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingMedia(true);
    try {
      const res = await uploadBannerImage(bannerFile);
      applyTournamentResponse(res.tournament);
      setBannerFile(null);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Banner upload failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleBannerReset = async () => {
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingMedia(true);
    try {
      const res = await resetBannerImage();
      applyTournamentResponse(res.tournament);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Failed to reset banner image.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleHeroUpload = async (e) => {
    e.preventDefault();
    if (!heroFile) {
      setSettingsErr('Select a hero background image file first.');
      return;
    }
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingMedia(true);
    try {
      const res = await uploadHeroBgImage(heroFile);
      applyTournamentResponse(res.tournament);
      setHeroFile(null);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Hero background upload failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleHeroReset = async () => {
    setSettingsErr('');
    setSettingsMsg('');
    setUploadingMedia(true);
    try {
      const res = await resetHeroBgImage();
      applyTournamentResponse(res.tournament);
      setSettingsMsg(res.message);
    } catch (err) {
      setSettingsErr(err.message || 'Failed to reset hero background.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const addExtraHighlight = () => {
    if (settingsForm.extraHighlights.length >= 6) return;
    setSettingsForm((p) => ({
      ...p,
      extraHighlights: [...p.extraHighlights, { label: '', value: '' }]
    }));
  };

  const updateExtraHighlight = (idx, key, val) => {
    setSettingsForm((p) => ({
      ...p,
      extraHighlights: p.extraHighlights.map((item, i) =>
        i === idx ? { ...item, [key]: val } : item
      )
    }));
  };

  const removeExtraHighlight = (idx) => {
    setSettingsForm((p) => ({
      ...p,
      extraHighlights: p.extraHighlights.filter((_, i) => i !== idx)
    }));
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwErr('');
    setPwMsg('');
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwErr('New password and confirmation do not match.');
      return;
    }
    setSavingPw(true);
    try {
      const res = await changeAdminPassword(pwForm.currentPassword, pwForm.newPassword);
      setPwMsg(res.message);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPwErr(err.message || 'Password update failed.');
    } finally {
      setSavingPw(false);
    }
  };

  if (authChecking) {
    return (
      <div className="page-transition page-wrapper" style={{ textAlign: 'center', paddingTop: '5rem' }}>
        <p style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-gaming)' }}>
          VERIFYING ADMIN SESSION...
        </p>
      </div>
    );
  }

  // -------------------- ADMIN LOGIN GATE --------------------
  if (!adminUser) {
    return (
      <div className="page-transition page-wrapper" style={{ maxWidth: 480, paddingTop: '4.5rem' }}>
        <div className="gaming-card gaming-card--ember">
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                background: 'var(--fire-gradient)',
                display: 'grid',
                placeItems: 'center',
                margin: '0 auto 0.9rem',
                boxShadow: '0 0 24px rgba(255, 65, 20, 0.45)'
              }}
            >
              <ShieldAlert size={28} color="#fff" />
            </div>
            <span className="eyebrow" style={{ justifyContent: 'center' }}>
              Restricted Command Center
            </span>
            <h1 className="section-heading" style={{ fontSize: '1.6rem', marginBottom: '0.25rem' }}>
              Admin Login
            </h1>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Sign in with authorized PETAiKARAN GAMING credentials to manage teams and settings.
            </p>
          </div>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
            {loginError && (
              <div className="alert alert-error" role="alert">
                <AlertTriangle size={18} />
                <span>{loginError}</span>
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="adminUsername">
                Admin Username
              </label>
              <input
                id="adminUsername"
                type="text"
                className="form-input"
                placeholder="Enter admin username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="adminPassword">
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="adminPassword"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  style={{ paddingRight: '2.8rem' }}
                  placeholder="Enter admin password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer'
                  }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-fire" disabled={loggingIn} style={{ marginTop: '0.35rem' }}>
              <KeyRound size={17} />
              {loggingIn ? 'Authenticating...' : 'Access Admin Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // -------------------- AUTHENTICATED ADMIN DASHBOARD --------------------
  return (
    <div className="page-transition page-wrapper">
      <div className="page-header-block">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={14} /> Authenticated as {adminUser.username}
          </span>
          <h1 className="section-heading" style={{ marginBottom: 0 }}>
            Admin Command Dashboard
          </h1>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => loadApplications(statusFilter, searchQuery)}
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" className="btn btn-reject btn-sm" onClick={handleLogout}>
            <LogOut size={15} /> Logout
          </button>
        </div>
      </div>

      {/* OVERVIEW METRICS */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div>
            <div className="info-metric-label">Total Registered Teams</div>
            <div className="admin-stat-number">{stats.total}</div>
          </div>
          <Users size={28} color="#ff9d2e" />
        </div>

        <div className="admin-stat-card" style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}>
          <div>
            <div className="info-metric-label">Pending Applications</div>
            <div className="admin-stat-number" style={{ color: '#fbbf24' }}>
              {stats.pending}
            </div>
          </div>
          <Clock size={28} color="#fbbf24" />
        </div>

        <div className="admin-stat-card" style={{ borderColor: 'rgba(16, 185, 129, 0.38)' }}>
          <div>
            <div className="info-metric-label">Approved Teams</div>
            <div className="admin-stat-number" style={{ color: '#34d399' }}>
              {stats.approved}
            </div>
          </div>
          <CheckCircle2 size={28} color="#34d399" />
        </div>

        <div className="admin-stat-card" style={{ borderColor: 'rgba(239, 68, 68, 0.38)' }}>
          <div>
            <div className="info-metric-label">Rejected Teams</div>
            <div className="admin-stat-number" style={{ color: '#f87171' }}>
              {stats.rejected}
            </div>
          </div>
          <XCircle size={28} color="#f87171" />
        </div>
      </div>

      {/* TABS */}
      <div className="admin-tabs">
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'applications' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('applications');
            setSearchParams({});
          }}
        >
          <Users size={16} /> Team Applications ({stats.total})
        </button>
        <button
          type="button"
          className={`admin-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('settings');
            setSearchParams({ tab: 'settings' });
          }}
        >
          <Settings size={16} /> MANAGE TOURNAMENT
        </button>
      </div>

      {/* TAB 1: APPLICATIONS MANAGEMENT */}
      {activeTab === 'applications' && (
        <div>
          {dashboardMsg && (
            <div className="alert alert-success" style={{ marginBottom: '1rem' }}>
              <CheckCircle2 size={18} />
              <span>{dashboardMsg}</span>
            </div>
          )}
          {dashboardErr && (
            <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
              <AlertTriangle size={18} />
              <span>{dashboardErr}</span>
            </div>
          )}

          <div className="filter-toolbar">
            <div className="filter-pills">
              {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`filter-pill ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>

            <div style={{ position: 'relative', minWidth: 260, flex: '0 1 320px' }}>
              <Search
                size={16}
                color="#6c7486"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="search"
                className="form-input"
                style={{ paddingLeft: '2.4rem', paddingTop: '0.55rem', paddingBottom: '0.55rem' }}
                placeholder="Search team, code, captain, player, phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Team & Registration Date</th>
                  <th>Captain Details</th>
                  <th>Squad Members</th>
                  <th>Payment Proof</th>
                  <th>Status</th>
                  <th>Admin Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingApps && applications.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                      Loading team applications...
                    </td>
                  </tr>
                ) : applications.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                      No team applications match the current filter.
                    </td>
                  </tr>
                ) : (
                  applications.map((app) => (
                    <tr key={app.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#fff', fontSize: '0.96rem' }}>
                          {app.teamName}
                        </div>
                        <div style={{ fontFamily: 'var(--font-gaming)', color: 'var(--amber-glow)', fontSize: '0.8rem' }}>
                          {app.registrationCode}
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem', marginTop: 4 }}>
                          {formatDateTime(app.createdAt)}
                        </div>
                      </td>

                      <td>
                        <div className="player-mini">
                          <strong>{app.captainName}</strong>
                          <span style={{ color: '#e2e8f0' }}>{app.captainPhone}</span>
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <div className="player-mini">
                            <span>Player 2:</span> <strong style={{ display: 'inline' }}>{app.member2Name}</strong>
                          </div>
                          <div className="player-mini">
                            <span>Player 3:</span> <strong style={{ display: 'inline' }}>{app.member3Name}</strong>
                          </div>
                          <div className="player-mini">
                            <span>Player 4:</span> <strong style={{ display: 'inline' }}>{app.member4Name}</strong>
                          </div>
                        </div>
                      </td>

                      <td>
                        {app.hasScreenshot ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openDetailModal(app)}
                            style={{ padding: '0.35rem 0.6rem', gap: '0.4rem' }}
                          >
                            <ImageIcon size={14} color="#34d399" />
                            View Proof
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            Not Uploaded
                          </span>
                        )}
                        {app.utrNumber && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                            UTR: {app.utrNumber}
                          </div>
                        )}
                      </td>

                      <td>
                        <StatusBadge status={app.status} />
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                          <button
                            type="button"
                            className="btn btn-approve btn-sm"
                            title="Approve Team"
                            disabled={actionBusyId === app.id || app.status === 'APPROVED'}
                            onClick={() => handleStatusUpdate(app.id, 'APPROVED')}
                          >
                            <Check size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-reject btn-sm"
                            title="Reject Team"
                            disabled={actionBusyId === app.id || app.status === 'REJECTED'}
                            onClick={() => handleStatusUpdate(app.id, 'REJECTED')}
                          >
                            <X size={14} /> Reject
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="View Full Team Details"
                            onClick={() => openDetailModal(app)}
                          >
                            <Eye size={14} /> View Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: TOURNAMENT SETTINGS & QR UPLOAD */}
      {activeTab === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {settingsMsg && (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              <span>{settingsMsg}</span>
            </div>
          )}
          {settingsErr && (
            <div className="alert alert-error">
              <AlertTriangle size={18} />
              <span>{settingsErr}</span>
            </div>
          )}

          <div className="payment-split-grid" style={{ marginBottom: 0 }}>
            {/* MANAGE TOURNAMENT EDITOR */}
            <form onSubmit={handleSettingsSave} className="gaming-card gaming-card--ember" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div className="card-title-row" style={{ flexWrap: 'wrap' }}>
                <h2 className="card-title">
                  <Settings size={19} color="#ff9d2e" /> MANAGE TOURNAMENT
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  {!isEditingSettings ? (
                    <button
                      type="button"
                      className="btn btn-tactical btn-sm"
                      onClick={() => {
                        setSettingsMsg('');
                        setSettingsErr('');
                        setIsEditingSettings(true);
                      }}
                    >
                      <Pencil size={14} /> EDIT SETTINGS
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleCancelSettingsEdit}
                        disabled={savingSettings}
                      >
                        CANCEL CHANGES
                      </button>
                      <button
                        type="submit"
                        className="btn btn-fire btn-sm"
                        disabled={savingSettings}
                      >
                        <Save size={14} /> {savingSettings ? 'Saving...' : 'SAVE SETTINGS'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* DYNAMIC TEAM SLOT CALCULATION */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.8rem 1rem',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.86rem'
                }}
              >
                <span>
                  Approved Teams: <strong style={{ color: '#fff' }}>{slotSummary.approvedTeams}</strong>
                </span>
                <span>
                  Maximum Teams: <strong style={{ color: '#fff' }}>{slotSummary.maxSlots}</strong>
                </span>
                <span>
                  Available Slots:{' '}
                  <strong style={{ color: slotSummary.availableSlots > 0 ? '#34d399' : '#f87171' }}>
                    {slotSummary.availableSlots}
                  </strong>
                </span>
                <span>
                  Registered Teams: <strong style={{ color: '#cbd5e1' }}>{slotSummary.registeredTeams}</strong>
                </span>
                <span
                  className={`status-badge ${
                    slotSummary.isRegistrationOpen ? 'status-badge--approved' : 'status-badge--rejected'
                  }`}
                >
                  {!slotSummary.tournamentActive
                    ? 'INACTIVE'
                    : slotSummary.isRegistrationOpen
                    ? 'OPEN'
                    : 'CLOSED'}
                </span>
              </div>

              {/* TOURNAMENT INFORMATION */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="member-badge" style={{ borderColor: 'rgba(255,107,0,0.28)' }}>
                  Tournament Information
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="tournamentTitle">
                    Tournament Title
                  </label>
                  <input
                    id="tournamentTitle"
                    type="text"
                    className="form-input"
                    placeholder="Enter tournament title"
                    value={settingsForm.tournamentTitle}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, tournamentTitle: e.target.value }))}
                    disabled={!isEditingSettings}
                    required
                  />
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="tournamentSubtitle">
                      Tournament Subtitle
                    </label>
                    <input
                      id="tournamentSubtitle"
                      type="text"
                      className="form-input"
                      placeholder="Enter tournament subtitle"
                      value={settingsForm.tournamentSubtitle}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, tournamentSubtitle: e.target.value }))
                      }
                      disabled={!isEditingSettings}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="featuredBadge">
                      Championship Label
                    </label>
                    <input
                      id="featuredBadge"
                      type="text"
                      className="form-input"
                      placeholder="Enter championship label"
                      value={settingsForm.featuredBadge}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, featuredBadge: e.target.value }))}
                      disabled={!isEditingSettings}
                    />
                  </div>
                </div>
              </div>

              {/* PRIZE DETAILS */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="member-badge" style={{ borderColor: 'rgba(255,107,0,0.28)' }}>
                  Prize Details
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="firstPrize">
                      First Prize Amount
                    </label>
                    <input
                      id="firstPrize"
                      type="text"
                      className="form-input"
                      placeholder="Enter 1st prize amount"
                      value={settingsForm.firstPrize}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, firstPrize: e.target.value }))}
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="prizePool">
                      Total Prize Pool
                    </label>
                    <input
                      id="prizePool"
                      type="text"
                      className="form-input"
                      placeholder="Enter total prize pool"
                      value={settingsForm.prizePool}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, prizePool: e.target.value }))}
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="secondPrize">
                      Second Prize (Optional)
                    </label>
                    <input
                      id="secondPrize"
                      type="text"
                      className="form-input"
                      placeholder="Leave empty if none"
                      value={settingsForm.secondPrize}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, secondPrize: e.target.value }))}
                      disabled={!isEditingSettings}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="thirdPrize">
                      Third Prize (Optional)
                    </label>
                    <input
                      id="thirdPrize"
                      type="text"
                      className="form-input"
                      placeholder="Leave empty if none"
                      value={settingsForm.thirdPrize}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, thirdPrize: e.target.value }))}
                      disabled={!isEditingSettings}
                    />
                  </div>
                </div>
              </div>

              {/* ENTRY DETAILS */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="member-badge" style={{ borderColor: 'rgba(255,107,0,0.28)' }}>
                  Entry Details
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="entryFee">
                      Entry Fee Per Squad
                    </label>
                    <input
                      id="entryFee"
                      type="text"
                      className="form-input"
                      placeholder="Enter entry fee per squad"
                      value={settingsForm.entryFee}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, entryFee: e.target.value }))}
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="maxSlots">
                      Maximum Team Slots
                    </label>
                    <input
                      id="maxSlots"
                      type="number"
                      min={1}
                      max={1000}
                      step={1}
                      placeholder="Enter maximum team limit"
                      className="form-input"
                      value={settingsForm.maxSlots}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, maxSlots: e.target.value }))}
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* DATE AND TIME */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="member-badge" style={{ borderColor: 'rgba(255,107,0,0.28)' }}>
                  Date and Time
                </div>
                <div className="form-grid-3">
                  <div className="form-group">
                    <label className="form-label" htmlFor="tournamentDate">
                      Match Date
                    </label>
                    <input
                      id="tournamentDate"
                      type="date"
                      className="form-input"
                      value={settingsForm.tournamentDate}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, tournamentDate: e.target.value }))
                      }
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="matchTiming">
                      Match Starting Time
                    </label>
                    <input
                      id="matchTiming"
                      type="time"
                      className="form-input"
                      value={settingsForm.matchTiming}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, matchTiming: e.target.value }))}
                      disabled={!isEditingSettings}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="timeZone">
                      Time Zone
                    </label>
                    <input
                      id="timeZone"
                      type="text"
                      className="form-input"
                      value={settingsForm.timeZone}
                      onChange={(e) => setSettingsForm((p) => ({ ...p, timeZone: e.target.value }))}
                      disabled={!isEditingSettings}
                    />
                  </div>
                </div>
              </div>

              {/* TOURNAMENT STATUS */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="member-badge" style={{ borderColor: 'rgba(255,107,0,0.28)' }}>
                  Tournament Status
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="registrationStatus">
                      Registration Open / Closed
                    </label>
                    <select
                      id="registrationStatus"
                      className="form-select"
                      value={settingsForm.registrationStatus}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, registrationStatus: e.target.value }))
                      }
                      disabled={!isEditingSettings}
                    >
                      <option value="OPEN">Open</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="tournamentActive">
                      Tournament Active / Inactive
                    </label>
                    <select
                      id="tournamentActive"
                      className="form-select"
                      value={settingsForm.tournamentActive ? 'ACTIVE' : 'INACTIVE'}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          tournamentActive: e.target.value === 'ACTIVE'
                        }))
                      }
                      disabled={!isEditingSettings}
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* RULES & PAYMENT UPI ID */}
              <div className="form-group">
                <label className="form-label" htmlFor="upiId">
                  UPI ID (Optional)
                </label>
                <input
                  id="upiId"
                  type="text"
                  className="form-input"
                  placeholder="Enter UPI ID (optional)"
                  value={settingsForm.upiId}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, upiId: e.target.value }))}
                  disabled={!isEditingSettings}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="rules">
                  Tournament Rules (one rule per line)
                </label>
                <textarea
                  id="rules"
                  rows={5}
                  className="form-textarea"
                  placeholder="Write tournament rules..."
                  value={settingsForm.rules}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, rules: e.target.value }))}
                  disabled={!isEditingSettings}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="heroDescription">
                  Hero Description
                </label>
                <textarea
                  id="heroDescription"
                  rows={2}
                  className="form-textarea"
                  value={settingsForm.heroDescription}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, heroDescription: e.target.value }))}
                  disabled={!isEditingSettings}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="heroPill">
                  Hero Status Pill
                </label>
                <input
                  id="heroPill"
                  type="text"
                  className="form-input"
                  value={settingsForm.heroPill}
                  onChange={(e) => setSettingsForm((p) => ({ ...p, heroPill: e.target.value }))}
                  disabled={!isEditingSettings}
                />
              </div>

              <div className="form-grid-3">
                <div className="form-group">
                  <label className="form-label" htmlFor="matchFormat">Format Label</label>
                  <input
                    id="matchFormat"
                    type="text"
                    className="form-input"
                    value={settingsForm.matchFormat}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, matchFormat: e.target.value }))}
                    disabled={!isEditingSettings}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="verificationLabel">Verification Label</label>
                  <input
                    id="verificationLabel"
                    type="text"
                    className="form-input"
                    value={settingsForm.verificationLabel}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, verificationLabel: e.target.value }))}
                    disabled={!isEditingSettings}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="privacyLabel">Privacy Label</label>
                  <input
                    id="privacyLabel"
                    type="text"
                    className="form-input"
                    value={settingsForm.privacyLabel}
                    onChange={(e) => setSettingsForm((p) => ({ ...p, privacyLabel: e.target.value }))}
                    disabled={!isEditingSettings}
                  />
                </div>
              </div>

              {/* DYNAMIC EXTRA CARD HIGHLIGHTS */}
              <div
                style={{
                  background: 'rgba(255,255,255,0.025)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: '0.95rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.65rem' }}>
                  <span className="form-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Sparkles size={14} color="#ff9d2e" /> Extra Dynamic Card Boxes (Optional)
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!isEditingSettings || settingsForm.extraHighlights.length >= 6}
                    onClick={addExtraHighlight}
                  >
                    <Plus size={14} /> Add Box
                  </button>
                </div>

                {settingsForm.extraHighlights.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Add optional extra stat boxes to display on the public cards.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {settingsForm.extraHighlights.map((item, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.5rem' }}>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Label"
                          value={item.label}
                          disabled={!isEditingSettings}
                          onChange={(e) => updateExtraHighlight(idx, 'label', e.target.value)}
                        />
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Value"
                          value={item.value}
                          disabled={!isEditingSettings}
                          onChange={(e) => updateExtraHighlight(idx, 'value', e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-reject btn-sm"
                          disabled={!isEditingSettings}
                          onClick={() => removeExtraHighlight(idx)}
                          aria-label="Remove extra box"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {isEditingSettings ? (
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-fire" disabled={savingSettings} style={{ flex: 1 }}>
                    <Save size={16} /> {savingSettings ? 'Saving...' : 'SAVE SETTINGS'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleCancelSettingsEdit}
                    disabled={savingSettings}
                  >
                    CANCEL CHANGES
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-tactical"
                  onClick={() => {
                    setSettingsMsg('');
                    setSettingsErr('');
                    setIsEditingSettings(true);
                  }}
                >
                  <Pencil size={16} /> EDIT SETTINGS
                </button>
              )}
            </form>

            {/* PAYMENT SETTINGS (QR), BANNER, HERO & PASSWORD PANEL */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <form onSubmit={handleQrUpload} className="gaming-card" style={{ textAlign: 'center' }}>
                <div className="card-title-row">
                  <h2 className="card-title">
                    <QrCode size={19} color="#ff9d2e" /> Payment Settings (UPI QR)
                  </h2>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {isCustomQr ? 'QR Uploaded' : 'No QR Uploaded'}
                  </span>
                </div>

                <div className="qr-frame" style={{ maxWidth: 220 }}>
                  {qrImageUrl ? (
                    <img
                      src={qrImageUrl}
                      alt="Active Payment QR"
                      style={{ width: 180, height: 180 }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 180,
                        height: 180,
                        display: 'grid',
                        placeItems: 'center',
                        color: '#475569',
                        fontSize: '0.84rem',
                        padding: '0.75rem'
                      }}
                    >
                      No QR uploaded yet
                    </div>
                  )}
                </div>

                <div className="form-group" style={{ textAlign: 'left', marginBottom: '0.9rem' }}>
                  <label className="form-label" htmlFor="qrImageUpload">
                    Upload UPI QR Scanner Image (PNG / JPG / WEBP)
                  </label>
                  <input
                    id="qrImageUpload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="form-input"
                    onChange={(e) => setQrFile(e.target.files?.[0] || null)}
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'center' }}>
                  <button type="submit" className="btn btn-tactical btn-sm" disabled={uploadingQr}>
                    <Upload size={15} />{' '}
                    {uploadingQr ? 'Uploading...' : isCustomQr ? 'Replace QR Image' : 'Upload QR Image'}
                  </button>
                  {isCustomQr && (
                    <button
                      type="button"
                      className="btn btn-reject btn-sm"
                      disabled={uploadingQr}
                      onClick={handleQrReset}
                    >
                      <Trash2 size={14} /> Remove QR Image
                    </button>
                  )}
                </div>
              </form>

              {/* FEATURED BANNER IMAGE & HERO BACKGROUND UPLOADERS */}
              <div className="gaming-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                <div className="card-title-row" style={{ marginBottom: '0.2rem' }}>
                  <h2 className="card-title">
                    <ImageIcon size={19} color="#ff9d2e" /> Banner & Hero Artwork
                  </h2>
                </div>

                <form onSubmit={handleBannerUpload} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label" htmlFor="bannerUpload">
                      Tournament Card Banner Image
                    </label>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {isCustomBanner ? 'Custom Banner' : 'Default Artwork'}
                    </span>
                  </div>
                  {bannerImageUrl && (
                    <img
                      src={bannerImageUrl}
                      alt="Current tournament banner"
                      style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
                    />
                  )}
                  <input
                    id="bannerUpload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="form-input"
                    onChange={(e) => setBannerFile(e.target.files?.[0] || null)}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button type="submit" className="btn btn-tactical btn-sm" disabled={uploadingMedia}>
                      <Upload size={14} /> Upload Banner
                    </button>
                    {isCustomBanner && (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={uploadingMedia} onClick={handleBannerReset}>
                        Reset Default
                      </button>
                    )}
                  </div>
                </form>

                <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.08)', margin: 0 }} />

                <form onSubmit={handleHeroUpload} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label className="form-label" htmlFor="heroBgUpload">
                      Home Full-Screen Hero Background
                    </label>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {isCustomHeroBg ? 'Custom Background' : 'Default Artwork'}
                    </span>
                  </div>
                  {heroBgUrl && (
                    <img
                      src={heroBgUrl}
                      alt="Current hero background"
                      style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border-subtle)' }}
                    />
                  )}
                  <input
                    id="heroBgUpload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="form-input"
                    onChange={(e) => setHeroFile(e.target.files?.[0] || null)}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button type="submit" className="btn btn-tactical btn-sm" disabled={uploadingMedia}>
                      <Upload size={14} /> Upload Hero BG
                    </button>
                    {isCustomHeroBg && (
                      <button type="button" className="btn btn-ghost btn-sm" disabled={uploadingMedia} onClick={handleHeroReset}>
                        Reset Default
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <form onSubmit={handlePasswordChange} className="gaming-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div className="card-title-row" style={{ marginBottom: '0.35rem' }}>
                  <h2 className="card-title">
                    <KeyRound size={18} color="#ff6b00" /> Admin Security
                  </h2>
                </div>
                {pwMsg && (
                  <div className="alert alert-success">
                    <CheckCircle2 size={17} /> <span>{pwMsg}</span>
                  </div>
                )}
                {pwErr && (
                  <div className="alert alert-error">
                    <AlertTriangle size={17} /> <span>{pwErr}</span>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="curPw">Current Password</label>
                  <input
                    id="curPw"
                    type="password"
                    className="form-input"
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-grid-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="newPw">New Password</label>
                    <input
                      id="newPw"
                      type="password"
                      className="form-input"
                      value={pwForm.newPassword}
                      onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                      minLength={8}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="confPw">Confirm New</label>
                    <input
                      id="confPw"
                      type="password"
                      className="form-input"
                      value={pwForm.confirmPassword}
                      onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      minLength={8}
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-ghost btn-sm" disabled={savingPw}>
                  {savingPw ? 'Updating Password...' : 'Update Admin Password'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* VIEW DETAILS MODAL */}
      {selectedApp && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedApp(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <span className="eyebrow">{selectedApp.registrationCode}</span>
                <h2 className="section-heading" style={{ margin: 0, fontSize: '1.5rem' }}>
                  {selectedApp.teamName}
                </h2>
                <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
                  Registered: {formatDateTime(selectedApp.createdAt)} • Contact:{' '}
                  <strong style={{ color: '#fff' }}>{selectedApp.captainPhone}</strong>
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <StatusBadge status={selectedApp.status} />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedApp(null)}
                  aria-label="Close team details"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
              {[
                {
                  role: 'Team Captain',
                  name: selectedApp.captainName,
                  extra: `Contact: ${selectedApp.captainPhone}`
                },
                {
                  role: 'Player 2',
                  name: selectedApp.member2Name
                },
                {
                  role: 'Player 3',
                  name: selectedApp.member3Name
                },
                {
                  role: 'Player 4',
                  name: selectedApp.member4Name
                }
              ].map((player) => (
                <div key={player.role} className="squad-member-card" style={{ padding: '0.95rem' }}>
                  <div className="member-badge">{player.role}</div>
                  <div style={{ fontSize: '0.9rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Name:</span>{' '}
                      <strong>{player.name}</strong>
                    </div>
                    {player.extra && (
                      <div style={{ marginTop: 4, color: 'var(--amber-glow)', fontSize: '0.84rem' }}>
                        {player.extra}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                background: '#090a0f',
                border: '1px solid var(--border-subtle)',
                borderRadius: 12,
                padding: '1rem',
                marginBottom: '1.25rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                <strong style={{ fontFamily: 'var(--font-gaming)', textTransform: 'uppercase' }}>
                  Payment Verification
                </strong>
                {selectedApp.utrNumber && (
                  <span style={{ fontSize: '0.85rem', color: 'var(--amber-glow)' }}>
                    UTR: <strong>{selectedApp.utrNumber}</strong>
                  </span>
                )}
              </div>

              {selectedApp.hasScreenshot ? (
                <AuthenticatedImage
                  src={`${selectedApp.screenshotUrl}?t=${encodeURIComponent(
                    selectedApp.paymentSubmittedAt || selectedApp.createdAt
                  )}`}
                  alt={`Payment screenshot for ${selectedApp.teamName}`}
                  style={{ maxHeight: 360, margin: '0 auto', borderRadius: 10 }}
                />
              ) : (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No payment screenshot uploaded yet.
                </p>
              )}
            </div>

            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="form-label" htmlFor="adminNoteField">
                Internal Admin Note (Optional)
              </label>
              <input
                id="adminNoteField"
                type="text"
                className="form-input"
                placeholder="e.g. Payment verified via UPI, slot #12 assigned"
                value={adminNoteInput}
                onChange={(e) => setAdminNoteInput(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.7rem' }}>
              <button
                type="button"
                className="btn btn-approve"
                disabled={actionBusyId === selectedApp.id}
                onClick={() => handleStatusUpdate(selectedApp.id, 'APPROVED', adminNoteInput)}
              >
                <Check size={16} /> Approve Application
              </button>
              <button
                type="button"
                className="btn btn-reject"
                disabled={actionBusyId === selectedApp.id}
                onClick={() => handleStatusUpdate(selectedApp.id, 'REJECTED', adminNoteInput)}
              >
                <X size={16} /> Reject Application
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

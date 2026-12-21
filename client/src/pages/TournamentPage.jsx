import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  FileCheck2,
  Lock,
  Maximize2,
  Medal,
  QrCode,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Upload,
  Users,
  X
} from 'lucide-react';
import {
  fetchSelfRegistration,
  resolveApiUrl,
  submitPaymentConfirmation,
  verifySelfRegistration
} from '../api';
import { useTournament } from '../hooks/useTournament';
import StatusBadge from '../components/StatusBadge';
import { formatDisplayDate, formatDisplayTime } from '../utils/formatters';

function loadStoredSession() {
  try {
    const raw = sessionStorage.getItem('pkg_last_registration');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.registrationCode && parsed?.receiptToken) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function TournamentPage() {
  const location = useLocation();
  const { tournament, loading: loadingTournament } = useTournament();

  const initialSession =
    location.state?.registrationCode && location.state?.receiptToken
      ? {
          registrationCode: location.state.registrationCode,
          receiptToken: location.state.receiptToken,
          registration: location.state.registration || null
        }
      : loadStoredSession();

  const [selfAuth, setSelfAuth] = useState(initialSession);
  const [selfReg, setSelfReg] = useState(initialSession?.registration || null);

  // Payment confirmation upload states
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadingPayment, setUploadingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentError, setPaymentError] = useState('');

  // Optional returning captain lookup (requires BOTH registration ID + captain phone)
  const [showLookup, setShowLookup] = useState(false);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  // UI helpers
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);

  useEffect(() => {
    if (!selfAuth?.registrationCode || !selfAuth?.receiptToken) return;
    fetchSelfRegistration(selfAuth.registrationCode, selfAuth.receiptToken)
      .then((res) => {
        setSelfReg(res.registration);
        if (res.registration.utrNumber) {
          setUtrNumber(res.registration.utrNumber);
        }
      })
      .catch(() => {
        // if invalid/expired token, clear stale stored receipt
        sessionStorage.removeItem('pkg_last_registration');
        setSelfAuth(null);
        setSelfReg(null);
      });
  }, [selfAuth?.registrationCode, selfAuth?.receiptToken]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setPaymentError('Only PNG, JPG, JPEG, or WEBP screenshot images are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPaymentError('Screenshot file size must be 5 MB or less.');
      return;
    }
    setPaymentError('');
    setScreenshotFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    if (!selfAuth) return;
    setPaymentError('');
    setPaymentMessage('');

    if (!screenshotFile && !utrNumber.trim()) {
      setPaymentError('Please upload a payment screenshot or enter your UTR / Transaction ID.');
      return;
    }

    setUploadingPayment(true);
    try {
      const formData = new FormData();
      if (screenshotFile) {
        formData.append('screenshot', screenshotFile);
      }
      if (utrNumber.trim()) {
        formData.append('utrNumber', utrNumber.trim());
      }

      const res = await submitPaymentConfirmation(
        selfAuth.registrationCode,
        selfAuth.receiptToken,
        formData
      );
      setSelfReg(res.registration);
      setPaymentMessage(res.message);
      setScreenshotFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl('');
      }
      sessionStorage.setItem(
        'pkg_last_registration',
        JSON.stringify({
          registrationCode: selfAuth.registrationCode,
          receiptToken: selfAuth.receiptToken,
          registration: res.registration
        })
      );
    } catch (err) {
      setPaymentError(err.message || 'Failed to upload payment confirmation.');
    } finally {
      setUploadingPayment(false);
    }
  };

  const handleVerifySelf = async (e) => {
    e.preventDefault();
    setLookupError('');
    setLookupLoading(true);
    try {
      const res = await verifySelfRegistration(lookupCode, lookupPhone);
      const nextSession = {
        registrationCode: res.registration.registrationCode,
        receiptToken: res.receiptToken,
        registration: res.registration
      };
      sessionStorage.setItem('pkg_last_registration', JSON.stringify(nextSession));
      setSelfAuth(nextSession);
      setSelfReg(res.registration);
      setShowLookup(false);
    } catch (err) {
      setLookupError(err.message || 'Could not verify team registration.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCopyUpi = async () => {
    if (!tournament?.upiId) return;
    try {
      await navigator.clipboard.writeText(tournament.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const ruleLines = (tournament?.rules || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const isInactive = !loadingTournament && tournament?.closedReason === 'INACTIVE';
  const isUnconfigured = !loadingTournament && tournament?.closedReason === 'UNCONFIGURED';
  const registrationClosed =
    !loadingTournament &&
    tournament &&
    (tournament.closedReason === 'MANUAL' || tournament.closedReason === 'FULL');

  return (
    <div className="page-transition page-wrapper">
      <div className="page-header-block">
        <div>
          <span className="eyebrow">
            <Trophy size={14} /> PETAiKARAN GAMING • Official Brief & Payment
          </span>
          <h1 className="section-heading" style={{ marginBottom: 0 }}>
            Tournament Details & Payment
          </h1>
        </div>
        <div className="step-indicator">
          <span>01. Team Roster</span>
          <span>/</span>
          <span className="step-badge-active">02. Tournament & Payment</span>
        </div>
      </div>

      {/* OWN REGISTRATION CONFIRMATION BANNER (NEVER SHOWS OTHER TEAMS) */}
      {selfReg ? (
        <div
          className="gaming-card gaming-card--ember"
          style={{
            marginBottom: '1.75rem',
            background:
              'linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(17, 19, 27, 0.96))',
            borderColor: 'rgba(16, 185, 129, 0.42)'
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
              <CheckCircle2 size={26} color="#34d399" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-gaming)',
                    fontSize: '0.8rem',
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: '#6ee7b7'
                  }}
                >
                  Registration Confirmed (Private Receipt)
                </div>
                <h2 style={{ margin: '0.15rem 0', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
                  {selfReg.teamName}{' '}
                  <span style={{ color: 'var(--amber-glow)', fontSize: '0.95rem' }}>
                    ({selfReg.registrationCode})
                  </span>
                </h2>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  Captain: <strong style={{ color: '#fff' }}>{selfReg.captainName}</strong> • Payment Proof:{' '}
                  <strong style={{ color: selfReg.hasScreenshot ? '#34d399' : '#fbbf24' }}>
                    {selfReg.hasScreenshot
                      ? 'Screenshot Uploaded'
                      : selfReg.utrNumber
                      ? `UTR Recorded (${selfReg.utrNumber})`
                      : 'Pending Upload Below'}
                  </strong>
                </p>
              </div>
            </div>
            <StatusBadge status={selfReg.status} />
          </div>
        </div>
      ) : (
        <div
          className="gaming-card"
          style={{
            marginBottom: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem'
            }}
          >
            <div>
              <h2 className="card-title" style={{ marginBottom: '0.25rem' }}>
                Ready to Enter the Battleground?
              </h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                Register your 4-player Free Fire squad first to link your payment confirmation and
                screenshot.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowLookup((v) => !v)}
              >
                {showLookup ? 'Hide Lookup' : 'Already Registered?'}
              </button>
              {isInactive ? (
                <button type="button" className="btn btn-reject" disabled>
                  <Lock size={16} /> TOURNAMENT INACTIVE
                </button>
              ) : registrationClosed ? (
                <button type="button" className="btn btn-reject" disabled>
                  <Lock size={16} /> TOURNAMENT REGISTRATION CLOSED
                </button>
              ) : isUnconfigured ? (
                <button type="button" className="btn btn-ghost" disabled>
                  <Clock size={16} /> REGISTRATION NOT OPEN
                </button>
              ) : (
                <Link to="/register" className="btn btn-fire">
                  JOIN TOURNAMENT
                </Link>
              )}
            </div>
          </div>

          {showLookup && (
            <form
              onSubmit={handleVerifySelf}
              style={{
                borderTop: '1px solid rgba(255,255,255,0.08)',
                paddingTop: '1rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '0.9rem',
                alignItems: 'end'
              }}
            >
              <div className="form-group">
                <label className="form-label" htmlFor="lookupCode">
                  Your Registration ID
                </label>
                <input
                  id="lookupCode"
                  type="text"
                  className="form-input"
                  placeholder="e.g. PKG-7A9C2F"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="lookupPhone">
                  Captain Contact Number
                </label>
                <input
                  id="lookupPhone"
                  type="tel"
                  className="form-input"
                  placeholder="Registered phone number"
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-tactical" disabled={lookupLoading}>
                {lookupLoading ? 'Verifying...' : 'Verify My Squad'}
              </button>
              {lookupError && (
                <div className="alert alert-error" style={{ gridColumn: '1 / -1' }}>
                  <AlertTriangle size={18} />
                  <span>{lookupError}</span>
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TOURNAMENT BANNER */}
      <div className="tournament-hero-banner">
        <img
          src={tournament?.bannerImageUrl || '/images/tournament-banner.jpg'}
          alt="Tournament Banner"
        />
        <div className="tournament-hero-banner__overlay">
          {(isInactive || registrationClosed || tournament?.featuredBadge) && (
            <span className="banner-tag">
              {loadingTournament
                ? 'Loading...'
                : isInactive
                ? 'TOURNAMENT INACTIVE'
                : registrationClosed
                ? 'TOURNAMENT REGISTRATION CLOSED'
                : tournament.featuredBadge}
            </span>
          )}
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(1.35rem, 3vw, 2rem)',
              margin: '0 0 0.25rem'
            }}
          >
            {loadingTournament ? 'Loading...' : tournament?.tournamentTitle || 'Awaiting Admin Setup'}
          </h2>
          {tournament?.tournamentSubtitle && (
            <p style={{ margin: 0, color: 'var(--amber-glow)', fontFamily: 'var(--font-gaming)' }}>
              {tournament.tournamentSubtitle}
            </p>
          )}
        </div>
      </div>

      {/* LIVE ADMIN-MANAGED TOURNAMENT METRICS */}
      <div className="info-metrics-grid">
        <div className="info-metric-card info-metric-card--accent">
          <span className="info-metric-label">
            <Ticket size={14} color="#ff6b00" /> Entry Fee
          </span>
          <span className="info-metric-value">
            {loadingTournament ? '—' : tournament?.entryFee || 'Not Set'}
          </span>
        </div>

        <div className="info-metric-card info-metric-card--accent">
          <span className="info-metric-label">
            <Trophy size={14} color="#ff9d2e" /> Prize Pool
          </span>
          <span className="info-metric-value">
            {loadingTournament ? '—' : tournament?.prizePool || 'Not Set'}
          </span>
        </div>

        <div className="info-metric-card info-metric-card--accent">
          <span className="info-metric-label">
            <Crown size={14} color="#ff9d2e" /> First Prize
          </span>
          <span className="info-metric-value">
            {loadingTournament ? '—' : tournament?.firstPrize || 'Not Set'}
          </span>
        </div>

        {tournament?.secondPrize && (
          <div className="info-metric-card info-metric-card--accent">
            <span className="info-metric-label">
              <Medal size={14} color="#e2e8f0" /> Second Prize
            </span>
            <span className="info-metric-value">{tournament.secondPrize}</span>
          </div>
        )}

        {tournament?.thirdPrize && (
          <div className="info-metric-card info-metric-card--accent">
            <span className="info-metric-label">
              <Award size={14} color="#fb923c" /> Third Prize
            </span>
            <span className="info-metric-value">{tournament.thirdPrize}</span>
          </div>
        )}

        <div className="info-metric-card">
          <span className="info-metric-label">
            <Calendar size={14} color="#ff6b00" /> Tournament Date
          </span>
          <span className="info-metric-value">
            {loadingTournament
              ? '—'
              : tournament?.tournamentDate
              ? formatDisplayDate(tournament.tournamentDate)
              : 'Not Set'}
          </span>
        </div>

        <div className="info-metric-card">
          <span className="info-metric-label">
            <Clock size={14} color="#ff6b00" /> Match Timing
          </span>
          <span className="info-metric-value">
            {loadingTournament
              ? '—'
              : tournament?.matchTiming
              ? formatDisplayTime(tournament.matchTiming, tournament.timeZone)
              : 'Not Set'}
          </span>
        </div>

        <div className="info-metric-card">
          <span className="info-metric-label">
            <Users size={14} color="#ff6b00" /> Team Slots
          </span>
          <span className="info-metric-value">
            {loadingTournament
              ? '—'
              : tournament?.maxSlots > 0
              ? `${tournament.approvedTeams} / ${tournament.maxSlots}`
              : `${tournament?.registeredTeams ?? 0} Registered`}
          </span>
          <span
            style={{
              fontSize: '0.78rem',
              color: isInactive || registrationClosed || isUnconfigured ? '#f87171' : '#34d399'
            }}
          >
            {loadingTournament
              ? ''
              : isInactive
              ? 'TOURNAMENT INACTIVE'
              : registrationClosed
              ? 'TOURNAMENT REGISTRATION CLOSED'
              : tournament?.maxSlots > 0
              ? `Available Slots: ${tournament.availableSlots}`
              : 'Slots Not Set'}
          </span>
        </div>

        {Array.isArray(tournament?.extraHighlights) &&
          tournament.extraHighlights.map((item, idx) => (
            <div key={`${item.label}-${idx}`} className="info-metric-card">
              <span className="info-metric-label">
                <Sparkles size={14} color="#ff9d2e" /> {item.label}
              </span>
              <span className="info-metric-value">{item.value}</span>
            </div>
          ))}
      </div>

      {/* PAYMENT SCANNER & CONFIRMATION SECTION */}
      <div className="payment-split-grid">
        <div className="gaming-card gaming-card--ember" style={{ textAlign: 'center' }}>
          <div className="card-title-row">
            <h2 className="card-title">
              <QrCode size={20} color="#ff9d2e" /> UPI Payment Scanner
            </h2>
            {tournament?.entryFee && (
              <span
                style={{
                  fontFamily: 'var(--font-gaming)',
                  fontSize: '0.78rem',
                  color: 'var(--amber-glow)'
                }}
              >
                Fee: {tournament.entryFee}
              </span>
            )}
          </div>

          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 0 }}>
            Scan this official QR code using PhonePe, Google Pay, Paytm, or any UPI app to pay the
            tournament entry fee.
          </p>

          <div className="qr-frame">
            {tournament?.qrImageUrl ? (
              <img src={tournament.qrImageUrl} alt="Official Tournament UPI QR Scanner" />
            ) : (
              <div
                style={{
                  width: 220,
                  height: 220,
                  display: 'grid',
                  placeItems: 'center',
                  color: '#475569',
                  fontSize: '0.88rem',
                  padding: '1rem'
                }}
              >
                {loadingTournament
                  ? 'Loading QR...'
                  : 'No UPI QR scanner image uploaded by Admin yet.'}
              </div>
            )}
          </div>

          {tournament?.upiId && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.6rem',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid var(--border-subtle)',
                padding: '0.5rem 0.9rem',
                borderRadius: 10,
                marginBottom: '1rem',
                fontSize: '0.9rem'
              }}
            >
              <span>
                UPI ID: <strong style={{ color: '#fff' }}>{tournament.upiId}</strong>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0.3rem 0.6rem' }}
                onClick={handleCopyUpi}
              >
                {copiedUpi ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                {copiedUpi ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
            {tournament?.qrImageUrl && (
              <>
                <button type="button" className="btn btn-tactical btn-sm" onClick={() => setQrZoomOpen(true)}>
                  <Maximize2 size={15} /> Enlarge QR
                </button>
                <a
                  href={tournament.qrImageUrl}
                  download="petaikaran-upi-qr.png"
                  className="btn btn-ghost btn-sm"
                >
                  <Download size={15} /> Download QR
                </a>
              </>
            )}
          </div>
        </div>

        {/* PAYMENT CONFIRMATION SECTION */}
        <div className="gaming-card">
          <div className="card-title-row">
            <h2 className="card-title">
              <FileCheck2 size={20} color="#ff6b00" /> Payment Confirmation
            </h2>
            {selfReg && <StatusBadge status={selfReg.status} />}
          </div>

          {!selfAuth ? (
            <div
              style={{
                background: 'rgba(255,255,255,0.025)',
                border: '1px dashed rgba(255,255,255,0.14)',
                borderRadius: 14,
                padding: '1.6rem',
                textAlign: 'center'
              }}
            >
              <ShieldCheck size={34} color="#ff9d2e" style={{ margin: '0 auto 0.75rem' }} />
              <h3 style={{ fontFamily: 'var(--font-gaming)', margin: '0 0 0.4rem' }}>
                Register Your Squad First
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '0 0 1.2rem' }}>
                Once your team is registered, you can upload your payment screenshot and transaction
                reference right here.
              </p>
              {isInactive ? (
                <button type="button" className="btn btn-reject" disabled>
                  <Lock size={16} /> TOURNAMENT INACTIVE
                </button>
              ) : registrationClosed ? (
                <button type="button" className="btn btn-reject" disabled>
                  <Lock size={16} /> TOURNAMENT REGISTRATION CLOSED
                </button>
              ) : isUnconfigured ? (
                <button type="button" className="btn btn-ghost" disabled>
                  <Clock size={16} /> REGISTRATION NOT OPEN
                </button>
              ) : (
                <Link to="/register" className="btn btn-fire">
                  Go to Team Registration
                </Link>
              )}
            </div>
          ) : (
            <form onSubmit={handlePaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              {paymentError && (
                <div className="alert alert-error">
                  <AlertTriangle size={18} />
                  <span>{paymentError}</span>
                </div>
              )}
              {paymentMessage && (
                <div className="alert alert-success">
                  <CheckCircle2 size={18} />
                  <span>{paymentMessage}</span>
                </div>
              )}

              <div className="form-group">
                <label className="form-label" htmlFor="utrNumber">
                  UPI Transaction / UTR Reference Number (Optional)
                </label>
                <input
                  id="utrNumber"
                  type="text"
                  className="form-input"
                  placeholder="e.g. 435108924123"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  maxLength={60}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="paymentScreenshot">
                  Upload Payment Screenshot (PNG / JPG / WEBP, max 5 MB)
                </label>
                <label htmlFor="paymentScreenshot" className="upload-dropzone">
                  <input
                    id="paymentScreenshot"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                  <Upload size={26} color="#ff9d2e" style={{ margin: '0 auto 0.5rem' }} />
                  <div style={{ fontFamily: 'var(--font-gaming)', fontWeight: 700, color: '#fff' }}>
                    {screenshotFile ? screenshotFile.name : 'Click to Select Payment Screenshot'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Visible only to tournament admins for entry fee verification
                  </div>
                </label>
              </div>

              {previewUrl && (
                <div
                  style={{
                    background: '#090a0f',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 12,
                    padding: '0.75rem',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                    New Screenshot Preview
                  </div>
                  <img
                    src={previewUrl}
                    alt="Selected payment screenshot preview"
                    style={{ maxHeight: 220, margin: '0 auto', borderRadius: 8 }}
                  />
                </div>
              )}

              {!previewUrl && selfReg?.hasScreenshot && (
                <div
                  style={{
                    background: '#090a0f',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: 12,
                    padding: '0.75rem',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#34d399', marginBottom: 6 }}>
                    Your Uploaded Payment Proof
                  </div>
                  <img
                    src={resolveApiUrl(
                      `/api/registrations/${encodeURIComponent(
                        selfAuth.registrationCode
                      )}/screenshot?token=${encodeURIComponent(selfAuth.receiptToken)}`
                    )}
                    alt="Your uploaded payment proof"
                    style={{ maxHeight: 220, margin: '0 auto', borderRadius: 8 }}
                  />
                </div>
              )}

              <button type="submit" className="btn btn-fire" disabled={uploadingPayment}>
                {uploadingPayment ? 'Uploading Proof...' : 'Confirm Payment & Upload Proof'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* TOURNAMENT RULES */}
      <div className="gaming-card">
        <div className="card-title-row">
          <h2 className="card-title">
            <ScrollText size={20} color="#ff9d2e" /> Tournament Rules & Guidelines
          </h2>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Managed Live by Admin
          </span>
        </div>

        {ruleLines.length > 0 ? (
          <ul className="rules-list">
            {ruleLines.map((rule, index) => (
              <li key={`${index}-${rule.slice(0, 12)}`}>
                <span className="rule-num">{String(index + 1).padStart(2, '0')}</span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Tournament rules have not been published by Admin yet.
          </p>
        )}
      </div>

      {/* ENLARGED QR MODAL */}
      {qrZoomOpen && tournament?.qrImageUrl && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="modal-panel"
            style={{ maxWidth: 420, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 className="card-title" style={{ margin: 0 }}>Scan UPI QR Code</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setQrZoomOpen(false)}
                aria-label="Close QR preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className="qr-frame" style={{ maxWidth: 320 }}>
              <img
                src={tournament.qrImageUrl}
                alt="Enlarged Tournament UPI QR"
                style={{ width: 280, height: 280 }}
              />
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: 0 }}>
              Entry Fee: <strong style={{ color: '#fff' }}>{tournament.entryFee}</strong>
              {tournament.upiId ? ` • UPI: ${tournament.upiId}` : ''}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

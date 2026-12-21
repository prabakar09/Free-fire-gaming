import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Calendar,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Lock,
  Medal,
  Pencil,
  QrCode,
  ShieldCheck,
  Sparkles,
  Swords,
  Ticket,
  Trophy,
  Users
} from 'lucide-react';
import { fetchAdminMe } from '../api';
import { useTournament } from '../hooks/useTournament';
import { formatDisplayDate, formatDisplayTime } from '../utils/formatters';

const EMBERS = Array.from({ length: 16 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 6.3 + 4) % 96}%`,
  duration: `${5.5 + (idx % 5) * 1.4}s`,
  delay: `${(idx % 6) * 0.7}s`,
  size: `${3 + (idx % 4)}px`
}));

export { formatDisplayDate };

export default function HomePage() {
  const { tournament, loading } = useTournament();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    fetchAdminMe()
      .then((res) => setIsAdmin(Boolean(res?.authenticated)))
      .catch(() => setIsAdmin(false));
  }, []);

  const heroBgImage = tournament?.heroBgUrl || '/images/hero-bg.jpg';
  const bannerImage = tournament?.bannerImageUrl || '/images/tournament-banner.jpg';
  const extraHighlights = Array.isArray(tournament?.extraHighlights)
    ? tournament.extraHighlights
    : [];

  const isInactive = !loading && tournament?.closedReason === 'INACTIVE';
  const isClosed =
    !loading &&
    tournament &&
    (tournament.closedReason === 'MANUAL' || tournament.closedReason === 'FULL');
  const isUnconfigured = !loading && tournament?.closedReason === 'UNCONFIGURED';

  return (
    <div className="page-transition">
      <section className="hero-screen">
        <div
          className="hero-bg-image"
          style={{ backgroundImage: `url('${heroBgImage}')` }}
          aria-hidden="true"
        />
        <div className="hero-overlay-gradient" aria-hidden="true" />
        <div className="hero-grid-lines" aria-hidden="true" />
        <div className="hero-embers" aria-hidden="true">
          {EMBERS.map((e) => (
            <span
              key={e.id}
              className="ember"
              style={{
                left: e.left,
                width: e.size,
                height: e.size,
                animationDuration: e.duration,
                animationDelay: e.delay
              }}
            />
          ))}
        </div>

        <div className="hero-container">
          <div>
            <div
              className="hero-pill"
              style={
                isClosed || isInactive
                  ? {
                      background: 'rgba(239, 68, 68, 0.18)',
                      borderColor: 'rgba(239, 68, 68, 0.55)',
                      color: '#fca5a5'
                    }
                  : undefined
              }
            >
              <span className="pulse-dot" />
              {loading
                ? 'Loading Arena...'
                : isInactive
                ? 'TOURNAMENT INACTIVE'
                : isClosed
                ? 'TOURNAMENT REGISTRATION CLOSED'
                : tournament?.heroPill}
            </div>

            <h1 className="hero-title">
              PETAiKARAN
              <span className="hero-title-accent">GAMING</span>
            </h1>

            <p className="hero-subtitle">
              {loading ? 'Loading tournament overview...' : tournament?.heroDescription}
            </p>

            <div className="hero-cta-group">
              {isInactive ? (
                <button type="button" className="btn btn-reject btn-lg" disabled>
                  <Lock size={19} />
                  TOURNAMENT INACTIVE
                </button>
              ) : isClosed ? (
                <button type="button" className="btn btn-reject btn-lg" disabled>
                  <Lock size={19} />
                  TOURNAMENT REGISTRATION CLOSED
                </button>
              ) : isUnconfigured ? (
                <button type="button" className="btn btn-ghost btn-lg" disabled>
                  <Clock size={19} />
                  REGISTRATION NOT OPEN
                </button>
              ) : (
                <Link to="/register" className="btn btn-fire btn-lg hero-pulse-btn">
                  <Swords size={19} />
                  JOIN TOURNAMENT
                  <ChevronRight size={18} />
                </Link>
              )}
              <Link to="/tournament" className="btn btn-tactical btn-lg">
                <Trophy size={18} />
                VIEW TOURNAMENT
              </Link>
            </div>

            <div className="hero-quick-meta">
              <div className="quick-meta-item">
                <span className="quick-meta-label">Approved Teams</span>
                <span className="quick-meta-val">
                  {loading ? '—' : tournament?.approvedTeams ?? 0}
                </span>
              </div>
              <div className="quick-meta-item">
                <span className="quick-meta-label">Registered Teams</span>
                <span className="quick-meta-val">
                  {loading ? '—' : tournament?.registeredTeams ?? 0}
                </span>
              </div>
              <div className="quick-meta-item">
                <span className="quick-meta-label">Maximum Teams</span>
                <span className="quick-meta-val">
                  {loading
                    ? '—'
                    : tournament?.maxSlots > 0
                    ? `${tournament.maxSlots} Teams`
                    : 'Not Set'}
                </span>
              </div>
              <div className="quick-meta-item">
                <span className="quick-meta-label">Available Slots</span>
                <span
                  className="quick-meta-val"
                  style={{
                    color:
                      isClosed || isInactive || isUnconfigured ? '#f87171' : '#34d399'
                  }}
                >
                  {loading
                    ? '—'
                    : tournament?.maxSlots > 0
                    ? tournament.availableSlots
                    : 'Not Set'}
                </span>
              </div>
            </div>
          </div>

          <aside className="tournament-banner-card" aria-label="Featured Tournament Banner">
            <div className="banner-visual-header">
              <img
                src={bannerImage}
                alt="PETAiKARAN GAMING Free Fire Tournament Banner"
              />
              <div className="banner-visual-overlay">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginBottom: '0.45rem'
                  }}
                >
                  {isInactive ? (
                    <span className="banner-tag" style={{ marginBottom: 0 }}>
                      <Lock size={13} /> TOURNAMENT INACTIVE
                    </span>
                  ) : isClosed ? (
                    <span className="banner-tag" style={{ marginBottom: 0 }}>
                      <Lock size={13} /> REGISTRATION CLOSED
                    </span>
                  ) : tournament?.featuredBadge ? (
                    <span className="banner-tag" style={{ marginBottom: 0 }}>
                      <Flame size={13} /> {tournament.featuredBadge}
                    </span>
                  ) : (
                    <span />
                  )}

                  {isAdmin && (
                    <Link
                      to="/admin?tab=settings"
                      className="btn btn-ghost btn-sm"
                      style={{
                        padding: '0.28rem 0.6rem',
                        fontSize: '0.72rem',
                        background: 'rgba(5,5,7,0.75)',
                        borderColor: 'rgba(255,157,46,0.5)',
                        color: '#ffbe5c'
                      }}
                    >
                      <Pencil size={12} /> Edit Settings
                    </Link>
                  )}
                </div>
                <h2 className="banner-title">
                  {loading
                    ? 'Loading Tournament...'
                    : tournament?.tournamentTitle || 'Awaiting Admin Setup'}
                </h2>
                {tournament?.tournamentSubtitle && (
                  <p className="banner-subtitle">{tournament.tournamentSubtitle}</p>
                )}
              </div>
            </div>

            <div className="banner-stats-grid">
              <div className="banner-stat-box banner-stat-box--highlight">
                <div className="banner-stat-label">
                  <Crown size={14} color="#ff9d2e" /> First Prize
                </div>
                <div className="banner-stat-value">
                  {loading ? '—' : tournament?.firstPrize || 'Not Set'}
                </div>
              </div>

              <div className="banner-stat-box banner-stat-box--highlight">
                <div className="banner-stat-label">
                  <Trophy size={14} color="#ff9d2e" /> Prize Pool
                </div>
                <div className="banner-stat-value">
                  {loading ? '—' : tournament?.prizePool || 'Not Set'}
                </div>
              </div>

              {tournament?.secondPrize && (
                <div className="banner-stat-box banner-stat-box--highlight">
                  <div className="banner-stat-label">
                    <Medal size={14} color="#e2e8f0" /> Second Prize
                  </div>
                  <div className="banner-stat-value">{tournament.secondPrize}</div>
                </div>
              )}

              {tournament?.thirdPrize && (
                <div className="banner-stat-box banner-stat-box--highlight">
                  <div className="banner-stat-label">
                    <Award size={14} color="#fb923c" /> Third Prize
                  </div>
                  <div className="banner-stat-value">{tournament.thirdPrize}</div>
                </div>
              )}

              <div className="banner-stat-box">
                <div className="banner-stat-label">
                  <Ticket size={14} color="#ff6b00" /> Entry Fee
                </div>
                <div className="banner-stat-value">
                  {loading ? '—' : tournament?.entryFee || 'Not Set'}
                </div>
              </div>

              <div className="banner-stat-box">
                <div className="banner-stat-label">
                  <Calendar size={14} color="#ff6b00" /> Match Date
                </div>
                <div className="banner-stat-value">
                  {loading
                    ? '—'
                    : tournament?.tournamentDate
                    ? formatDisplayDate(tournament.tournamentDate)
                    : 'Not Set'}
                </div>
              </div>

              <div className="banner-stat-box">
                <div className="banner-stat-label">
                  <Users size={14} color="#ff6b00" /> Maximum Teams
                </div>
                <div className="banner-stat-value">
                  {loading
                    ? '—'
                    : tournament?.maxSlots > 0
                    ? `${tournament.maxSlots} Teams`
                    : 'Not Set'}
                </div>
              </div>

              <div className="banner-stat-box">
                <div className="banner-stat-label">
                  <ShieldCheck
                    size={14}
                    color={isClosed || isInactive || isUnconfigured ? '#f87171' : '#34d399'}
                  />{' '}
                  Slots & Teams
                </div>
                <div
                  className="banner-stat-value"
                  style={{
                    fontSize: '0.88rem',
                    color: isClosed || isInactive ? '#f87171' : '#ffffff'
                  }}
                >
                  {loading
                    ? '—'
                    : tournament?.maxSlots > 0
                    ? `Approved: ${tournament.approvedTeams} • Available: ${tournament.availableSlots}`
                    : `Registered: ${tournament?.registeredTeams ?? 0}`}
                </div>
              </div>

              {extraHighlights.map((item, idx) => (
                <div key={`${item.label}-${idx}`} className="banner-stat-box">
                  <div className="banner-stat-label">
                    <Sparkles size={13} color="#ff9d2e" /> {item.label}
                  </div>
                  <div className="banner-stat-value">{item.value}</div>
                </div>
              ))}
            </div>

            <div className="banner-footer-bar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Clock size={15} color="#ff9d2e" />
                Timing:{' '}
                <strong style={{ color: '#fff' }}>
                  {loading
                    ? '—'
                    : tournament?.matchTiming
                    ? formatDisplayTime(tournament.matchTiming, tournament.timeZone)
                    : 'Not Set'}
                </strong>
              </span>
              <Link
                to="/tournament"
                style={{
                  color: '#ff9d2e',
                  fontFamily: 'var(--font-gaming)',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  fontSize: '0.82rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                Rules & UPI QR <ChevronRight size={15} />
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <section className="home-features-section">
        <div className="container">
          <span className="eyebrow">
            <Flame size={14} /> Built For Competitive Squads
          </span>
          <h2 className="section-heading">Why Play With PETAiKARAN GAMING</h2>
          <p className="section-sub">
            Structured registration, transparent rules, fast payment verification, and strict player
            data privacy.
          </p>

          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-icon">
                <Users size={20} />
              </div>
              <h3>4-Player Squad Lock</h3>
              <p>
                Every squad entry is validated and deduplicated so duplicate teams cannot hijack
                tournament slots.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon">
                <QrCode size={20} />
              </div>
              <h3>Direct UPI QR Scanner</h3>
              <p>
                Scan the official tournament QR scanner and upload your payment screenshot directly on
                the tournament page.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon">
                <ShieldCheck size={20} />
              </div>
              <h3>{loading ? 'Admin Verification' : tournament?.verificationLabel}</h3>
              <p>
                Every team starts in pending review and gets verified by our tournament marshals
                before room credentials drop.
              </p>
            </div>

            <div className="feature-card">
              <div className="feature-icon">
                <Lock size={20} />
              </div>
              <h3>{loading ? 'Private Roster Protection' : tournament?.privacyLabel}</h3>
              <p>
                Phone numbers, player names, team rosters, and payment screenshots remain strictly private and
                visible only to admins.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

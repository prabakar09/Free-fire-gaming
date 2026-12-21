import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Lock,
  Shield,
  Trophy,
  Users
} from 'lucide-react';
import { broadcastTournamentUpdate, submitTeamRegistration } from '../api';
import { useTournament } from '../hooks/useTournament';

const INITIAL_FORM = {
  teamName: '',
  captainName: '',
  captainPhone: '',
  member2Name: '',
  member3Name: '',
  member4Name: ''
};

function validateClientForm(form) {
  const errors = {};
  const t = (v) => v.trim();

  if (t(form.teamName).length < 2 || t(form.teamName).length > 40) {
    errors.teamName = 'Team Name must be 2 to 40 characters.';
  }

  const nameFields = [
    ['captainName', 'Captain Name'],
    ['member2Name', 'Player 2 Name'],
    ['member3Name', 'Player 3 Name'],
    ['member4Name', 'Player 4 Name']
  ];
  for (const [key, label] of nameFields) {
    if (t(form[key]).length < 2 || t(form[key]).length > 50) {
      errors[key] = `${label} must be 2 to 50 characters.`;
    }
  }

  const digits = form.captainPhone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    errors.captainPhone = 'Enter a valid 10 to 15 digit contact number.';
  }

  return errors;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const { tournament, loading: loadingTournament, reload } = useTournament();

  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);

  useEffect(() => {
    if (!successData) return undefined;
    const timer = setTimeout(() => {
      navigate('/tournament', {
        state: {
          justRegistered: true,
          registrationCode: successData.registration.registrationCode,
          receiptToken: successData.receiptToken,
          registration: successData.registration
        }
      });
    }, 1600);
    return () => clearTimeout(timer);
  }, [successData, navigate]);

  const handleChange = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const clientErrors = validateClientForm(form);
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      setSubmitError('Please fix the highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitTeamRegistration(form);
      sessionStorage.setItem(
        'pkg_last_registration',
        JSON.stringify({
          registrationCode: result.registration.registrationCode,
          receiptToken: result.receiptToken,
          registration: result.registration
        })
      );
      broadcastTournamentUpdate();
      setSuccessData(result);
    } catch (err) {
      setSubmitError(err.message || 'Unable to submit registration.');
      if (err.status === 403) {
        reload();
      }
      if (err.errors && Object.keys(err.errors).length > 0) {
        setErrors(err.errors);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const proceedNow = () => {
    if (!successData) return;
    navigate('/tournament', {
      state: {
        justRegistered: true,
        registrationCode: successData.registration.registrationCode,
        receiptToken: successData.receiptToken,
        registration: successData.registration
      }
    });
  };

  const isClosed = !loadingTournament && tournament && !tournament.isRegistrationOpen;
  const isInactive = tournament?.closedReason === 'INACTIVE';
  const isUnconfigured = tournament?.closedReason === 'UNCONFIGURED';

  return (
    <div className="page-transition page-wrapper">
      <div className="page-header-block">
        <div>
          <span className="eyebrow">
            <Shield size={14} /> PETAiKARAN GAMING • Squad Entry
          </span>
          <h1 className="section-heading" style={{ marginBottom: 0 }}>
            Team Registration
          </h1>
        </div>
        <div className="step-indicator">
          <span className="step-badge-active">01. Team Roster</span>
          <span>/</span>
          <span>02. Tournament & Payment</span>
        </div>
      </div>

      {/* LIVE SLOT AVAILABILITY BANNER */}
      {!loadingTournament && tournament && !successData && (
        <div
          className="gaming-card"
          style={{
            marginBottom: '1.35rem',
            padding: '1rem 1.35rem',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.85rem',
            borderColor: isClosed ? 'rgba(239, 68, 68, 0.45)' : 'rgba(255, 107, 0, 0.35)'
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'center' }}>
            <div>
              <span className="quick-meta-label">Tournament</span>
              <div style={{ fontWeight: 700, fontFamily: 'var(--font-gaming)' }}>
                {tournament.tournamentTitle || 'Not Set'}
              </div>
            </div>
            <div>
              <span className="quick-meta-label">Approved Teams</span>
              <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                {tournament.approvedTeams} / {tournament.maxSlots}
              </div>
            </div>
            <div>
              <span className="quick-meta-label">Registered Teams</span>
              <div style={{ fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                {tournament.registeredTeams}
              </div>
            </div>
            <div>
              <span className="quick-meta-label">Available Slots</span>
              <div
                style={{
                  fontWeight: 700,
                  fontFamily: 'var(--font-display)',
                  color: isClosed ? '#f87171' : '#34d399'
                }}
              >
                {tournament.availableSlots}
              </div>
            </div>
          </div>

          <span className={`status-badge ${isClosed ? 'status-badge--rejected' : 'status-badge--approved'}`}>
            {isClosed ? 'CLOSED' : 'REGISTRATION OPEN'}
          </span>
        </div>
      )}

      {successData ? (
        <div className="gaming-card gaming-card--ember" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '2px solid #10b981',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 1.2rem'
            }}
          >
            <CheckCircle2 size={36} color="#34d399" />
          </div>
          <h2 className="section-heading" style={{ color: '#34d399', marginBottom: '0.5rem' }}>
            Registration Successful!
          </h2>
          <p style={{ color: '#dce1ec', maxWidth: 560, margin: '0 auto 1.2rem' }}>
            Squad <strong>{successData.registration.teamName}</strong> has been registered with
            status <strong>PENDING</strong>. Redirecting you to the Tournament Details & Payment
            page...
          </p>
          <div
            style={{
              display: 'inline-block',
              padding: '0.7rem 1.3rem',
              borderRadius: 10,
              background: 'rgba(255, 107, 0, 0.12)',
              border: '1px solid rgba(255, 107, 0, 0.4)',
              fontFamily: 'var(--font-display)',
              letterSpacing: '0.08em',
              marginBottom: '1.5rem'
            }}
          >
            REGISTRATION ID: <strong>{successData.registration.registrationCode}</strong>
          </div>
          <div>
            <button type="button" className="btn btn-fire" onClick={proceedNow}>
              Continue to Tournament & Payment <ArrowRight size={18} />
            </button>
          </div>
        </div>
      ) : isClosed ? (
        <div
          className="gaming-card"
          style={{
            textAlign: 'center',
            padding: '2.8rem 1.5rem',
            borderColor: 'rgba(239, 68, 68, 0.45)'
          }}
        >
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.14)',
              border: '2px solid #ef4444',
              display: 'grid',
              placeItems: 'center',
              margin: '0 auto 1.2rem'
            }}
          >
            <Lock size={32} color="#f87171" />
          </div>
          <h2 className="section-heading" style={{ color: isUnconfigured ? '#fbbf24' : '#f87171', marginBottom: '0.6rem' }}>
            {isInactive
              ? 'TOURNAMENT INACTIVE'
              : isUnconfigured
              ? 'REGISTRATION NOT OPEN YET'
              : 'TOURNAMENT REGISTRATION CLOSED'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 520, margin: '0 auto 1.5rem' }}>
            {isInactive
              ? 'This tournament is currently set to Inactive by Admin.'
              : isUnconfigured
              ? 'Tournament settings and maximum team slots have not been published by Admin yet.'
              : tournament.closedReason === 'FULL'
              ? `All ${tournament.maxSlots} approved team slots (${tournament.approvedTeams} / ${tournament.maxSlots}) have been filled.`
              : 'Registrations have been closed by the tournament administrator.'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
            <Link to="/" className="btn btn-ghost">
              Back to Home
            </Link>
            <Link to="/tournament" className="btn btn-tactical">
              <Trophy size={16} /> View Tournament Details
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {submitError && (
            <div className="alert alert-error" role="alert">
              <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>{submitError}</div>
            </div>
          )}

          {/* 1. TEAM NAME & 2. TEAM CAPTAIN DETAILS */}
          <div className="gaming-card gaming-card--ember">
            <div className="card-title-row">
              <h2 className="card-title">
                <Crown size={20} color="#ff9d2e" /> Team & Captain Details
              </h2>
              <span
                style={{
                  fontFamily: 'var(--font-gaming)',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase'
                }}
              >
                Required Squad Information
              </span>
            </div>

            <div className="form-grid-2">
              <div className="form-group form-group--full">
                <label className="form-label" htmlFor="teamName">
                  Team Name <span className="required-star">*</span>
                </label>
                <input
                  id="teamName"
                  name="teamName"
                  type="text"
                  className={`form-input ${errors.teamName ? 'form-input--error' : ''}`}
                  placeholder="Enter your team name"
                  value={form.teamName}
                  onChange={handleChange('teamName')}
                  maxLength={40}
                  required
                />
                {errors.teamName && <span className="field-error">{errors.teamName}</span>}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="captainName">
                  Captain Name <span className="required-star">*</span>
                </label>
                <input
                  id="captainName"
                  name="captainName"
                  type="text"
                  className={`form-input ${errors.captainName ? 'form-input--error' : ''}`}
                  placeholder="Full name of team captain"
                  value={form.captainName}
                  onChange={handleChange('captainName')}
                  maxLength={50}
                  required
                />
                {errors.captainName && <span className="field-error">{errors.captainName}</span>}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="captainPhone">
                  Captain Contact Number <span className="required-star">*</span>
                </label>
                <input
                  id="captainPhone"
                  name="captainPhone"
                  type="tel"
                  inputMode="tel"
                  className={`form-input ${errors.captainPhone ? 'form-input--error' : ''}`}
                  placeholder="10-digit WhatsApp / Mobile number"
                  value={form.captainPhone}
                  onChange={handleChange('captainPhone')}
                  maxLength={18}
                  required
                />
                {errors.captainPhone && <span className="field-error">{errors.captainPhone}</span>}
              </div>
            </div>
          </div>

          {/* 3. SQUAD MEMBERS */}
          <div className="gaming-card">
            <div className="card-title-row">
              <h2 className="card-title">
                <Users size={20} color="#ff6b00" /> Squad Members
              </h2>
              <span
                style={{
                  fontFamily: 'var(--font-gaming)',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase'
                }}
              >
                Players 2, 3 & 4
              </span>
            </div>

            <div className="form-grid-3">
              {[2, 3, 4].map((num) => {
                const nameKey = `member${num}Name`;
                return (
                  <div key={num} className="squad-member-card">
                    <div className="member-badge">Player {num}</div>
                    <div className="form-group">
                      <label className="form-label" htmlFor={nameKey}>
                        Player {num} Name <span className="required-star">*</span>
                      </label>
                      <input
                        id={nameKey}
                        name={nameKey}
                        type="text"
                        className={`form-input ${errors[nameKey] ? 'form-input--error' : ''}`}
                        placeholder={`Enter Player ${num} name`}
                        value={form[nameKey]}
                        onChange={handleChange(nameKey)}
                        maxLength={50}
                        required
                      />
                      {errors[nameKey] && <span className="field-error">{errors[nameKey]}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="alert alert-info">
            <Lock size={19} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Privacy Guarantee:</strong> Your contact number, player names, and payment
              screenshot are strictly protected and visible only to authorized PETAiKARAN GAMING
              administrators.
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
            <Link to="/" className="btn btn-ghost">
              Back to Home
            </Link>
            <button type="submit" className="btn btn-fire btn-lg" disabled={submitting}>
              {submitting ? 'Submitting Squad...' : 'SUBMIT REGISTRATION'}
              <ArrowRight size={19} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

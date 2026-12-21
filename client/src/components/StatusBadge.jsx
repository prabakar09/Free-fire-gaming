import { CheckCircle2, Clock, XCircle } from 'lucide-react';

export default function StatusBadge({ status }) {
  const normalized = (status || 'PENDING').toUpperCase();
  if (normalized === 'APPROVED') {
    return (
      <span className="status-badge status-badge--approved">
        <CheckCircle2 size={14} />
        APPROVED
      </span>
    );
  }
  if (normalized === 'REJECTED') {
    return (
      <span className="status-badge status-badge--rejected">
        <XCircle size={14} />
        REJECTED
      </span>
    );
  }
  return (
    <span className="status-badge status-badge--pending">
      <Clock size={14} />
      PENDING
    </span>
  );
}

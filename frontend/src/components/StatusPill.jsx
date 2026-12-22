const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

export function StatusPill({ status }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABELS[status] ?? status}</span>;
}

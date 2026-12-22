import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import { formatDateRange, formatDateTime, initials, leaveTypeLabel } from '../dates.js';
import { StatCard } from './StatCard.jsx';
import { StatusPill } from './StatusPill.jsx';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
];

function pluralDays(count) {
  return `${count} working day${count === 1 ? '' : 's'}`;
}

function ProgressBar({ usedDays, pendingDays, allowanceDays }) {
  const allowance = Math.max(1, allowanceDays);
  const usedPct = Math.min(100, (usedDays / allowance) * 100);
  const pendingPct = Math.min(100 - usedPct, (pendingDays / allowance) * 100);
  return (
    <div
      className="progress"
      role="img"
      aria-label={`${usedDays} of ${allowanceDays} annual days used, ${pendingDays} pending approval`}
    >
      <div className="progress-used" style={{ width: `${usedPct}%` }} />
      <div className="progress-pending" style={{ width: `${pendingPct}%` }} />
    </div>
  );
}

export function ManagerView({ user, onUnauthorized }) {
  const [requests, setRequests] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [banner, setBanner] = useState(null);
  const [filter, setFilter] = useState('all');
  const [notes, setNotes] = useState({});
  const [cardErrors, setCardErrors] = useState({});
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [listData, teamData] = await Promise.all([api.listRequests(), api.team()]);
      setRequests(listData.requests);
      setTeam(teamData.employees);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const pending = useMemo(() => requests.filter((request) => request.status === 'pending'), [requests]);
  const counts = useMemo(() => {
    const base = { all: requests.length, pending: 0, approved: 0, rejected: 0, cancelled: 0 };
    for (const request of requests) base[request.status] = (base[request.status] ?? 0) + 1;
    return base;
  }, [requests]);
  const visible = useMemo(
    () => (filter === 'all' ? requests : requests.filter((request) => request.status === filter)),
    [requests, filter]
  );

  function clearCardError(id) {
    setCardErrors((prev) => ({ ...prev, [id]: null }));
  }

  async function decide(request, decision) {
    const comment = (notes[request.id] ?? '').trim();
    if (decision === 'rejected' && comment.length === 0) {
      setCardErrors((prev) => ({
        ...prev,
        [request.id]: 'Add a short reason before rejecting — the employee will see it.',
      }));
      return;
    }
    setBanner(null);
    clearCardError(request.id);
    setBusy({ id: request.id, decision });
    try {
      const { request: updated } = await api.decideRequest(request.id, decision, comment);
      setNotes((prev) => ({ ...prev, [request.id]: '' }));
      setBanner({
        type: 'success',
        text: `${decision === 'approved' ? 'Approved' : 'Rejected'} ${updated.employee.name}'s ${leaveTypeLabel(updated.leaveType).toLowerCase()} for ${formatDateRange(updated.startDate, updated.endDate)} (${pluralDays(updated.workingDays)}). ${updated.employee.name} can see this decision and your note.`,
      });
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setCardErrors((prev) => ({ ...prev, [request.id]: err.message }));
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="loading-inline">
        <span className="spinner" aria-hidden="true" /> Loading the review queue…
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Review requests from your team</h1>
          <p>
            Approve or reject pending requests as {user.name}. Decisions are final and the note is shown to the
            employee.
          </p>
        </div>
      </div>

      {banner && (
        <div className="banner banner-success" role="status" aria-live="polite">
          {banner.text}
        </div>
      )}
      {loadError && (
        <div className="banner banner-error" role="alert">
          {loadError}{' '}
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      <section className="stat-grid" aria-label="Review overview">
        <StatCard label="Awaiting review" value={counts.pending} sub="Needs a decision" tone="amber" />
        <StatCard label="Approved" value={counts.approved} sub="All time in this demo" tone="green" />
        <StatCard label="Rejected" value={counts.rejected} sub="All time in this demo" tone="purple" />
        <StatCard label="Team members" value={team.length} sub="Employees you can review for" tone="ink" />
      </section>

      <section className="card" aria-labelledby="review-queue-title">
        <div className="card-head">
          <div>
            <h2 id="review-queue-title">Review queue</h2>
            <p>Rejections need a note; approvals can include one. The employee sees your note immediately.</p>
          </div>
          <span className="pill pill-pending">{counts.pending} pending</span>
        </div>
        <div className="card-body">
          {pending.length === 0 ? (
            <div className="empty-state">
              <strong>You&rsquo;re all caught up</strong>
              <span>No requests are waiting for a decision.</span>
            </div>
          ) : (
            <div className="queue-list">
              {pending.map((request) => {
                const isBusy = busy?.id === request.id;
                return (
                  <article className="queue-card" key={request.id} aria-label={`Pending request from ${request.employee.name}`}>
                    <div className="queue-top">
                      <div className="queue-person">
                        <span className="avatar avatar-lg" aria-hidden="true">
                          {initials(request.employee.name)}
                        </span>
                        <div>
                          <div className="queue-person-name">{request.employee.name}</div>
                          <div className="queue-person-sub">{request.employee.email}</div>
                        </div>
                      </div>
                      <div className="queue-facts">
                        <span className={`type-chip type-${request.leaveType}`}>
                          {leaveTypeLabel(request.leaveType)}
                        </span>
                        <span className="cell-strong">{formatDateRange(request.startDate, request.endDate)}</span>
                        <span className="cell-sub">{pluralDays(request.workingDays)}</span>
                        <span className="cell-sub">Submitted {formatDateTime(request.createdAt)}</span>
                      </div>
                    </div>

                    <p className={`queue-reason ${request.reason ? '' : 'empty'}`}>
                      {request.reason || 'No reason given.'}
                    </p>

                    <div className="queue-decision">
                      <label htmlFor={`note-${request.id}`}>
                        Decision note for {request.employee.name}{' '}
                        <span style={{ fontWeight: 400, color: 'var(--muted)' }}>
                          (required to reject, optional to approve)
                        </span>
                      </label>
                      <textarea
                        id={`note-${request.id}`}
                        className="input"
                        rows={2}
                        maxLength={500}
                        placeholder="Add a note for the employee — required when rejecting"
                        value={notes[request.id] ?? ''}
                        onChange={(event) => {
                          const value = event.target.value;
                          setNotes((prev) => ({ ...prev, [request.id]: value }));
                          if (cardErrors[request.id]) clearCardError(request.id);
                        }}
                        disabled={isBusy}
                      />
                      {cardErrors[request.id] && (
                        <div className="banner banner-error" role="alert">
                          {cardErrors[request.id]}
                        </div>
                      )}
                      <div className="queue-actions">
                        <button
                          type="button"
                          className="btn btn-success"
                          disabled={isBusy}
                          onClick={() => decide(request, 'approved')}
                        >
                          {isBusy && busy.decision === 'approved' ? 'Approving…' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline"
                          disabled={isBusy}
                          onClick={() => decide(request, 'rejected')}
                        >
                          {isBusy && busy.decision === 'rejected' ? 'Rejecting…' : 'Reject'}
                        </button>
                        <span className="cell-sub">Decisions are final.</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="card" aria-labelledby="team-overview-title">
        <div className="card-head">
          <div>
            <h2 id="team-overview-title">Team overview</h2>
            <p>Annual leave usage. Solid purple = approved, striped green = pending approval.</p>
          </div>
        </div>
        <div className="card-body">
          <div className="team-grid">
            {team.map((member) => (
              <div className="team-card" key={member.id}>
                <div className="team-top">
                  <span className="avatar" aria-hidden="true">
                    {initials(member.name)}
                  </span>
                  <div>
                    <div className="queue-person-name">{member.name}</div>
                    <div className="queue-person-sub">{member.email}</div>
                  </div>
                </div>
                <ProgressBar
                  usedDays={member.usedDays}
                  pendingDays={member.pendingDays}
                  allowanceDays={member.allowanceDays}
                />
                <div className="team-numbers">
                  <span>
                    <strong>{member.usedDays}</strong> used
                  </span>
                  <span>
                    <strong>{member.pendingDays}</strong> pending
                  </span>
                  <span>
                    <strong>{member.availableDays}</strong> of {member.allowanceDays} available
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="all-requests-title">
        <div className="card-head">
          <div>
            <h2 id="all-requests-title">All requests</h2>
            <p>Every request from the team, newest first.</p>
          </div>
          <div className="filter-row" role="group" aria-label="Filter requests by status">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`filter-btn ${filter === item.key ? 'active' : ''}`}
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
              >
                {item.label}
                <span className="filter-count">{counts[item.key] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
        {visible.length === 0 ? (
          <div className="empty-state">
            <strong>Nothing to show</strong>
            <span>No requests match this filter.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <caption className="sr-only">All leave requests</caption>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Dates</th>
                  <th>Type</th>
                  <th>Days</th>
                  <th>Status</th>
                  <th>Decision note</th>
                  <th>Submitted</th>
                  <th>Decided</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((request) => (
                  <tr key={request.id}>
                    <td>
                      <div className="cell-strong">{request.employee.name}</div>
                      <div className="cell-sub">{request.employee.email}</div>
                    </td>
                    <td>
                      <div className="cell-strong">{formatDateRange(request.startDate, request.endDate)}</div>
                      {request.reason && <div className="cell-sub">{request.reason}</div>}
                    </td>
                    <td>
                      <span className={`type-chip type-${request.leaveType}`}>
                        {leaveTypeLabel(request.leaveType)}
                      </span>
                    </td>
                    <td>{request.workingDays}</td>
                    <td>
                      <StatusPill status={request.status} />
                    </td>
                    <td>
                      <div className={`cell-note ${request.decisionComment ? '' : 'empty'}`}>
                        {request.decisionComment || '—'}
                      </div>
                      {request.decidedBy && <div className="cell-sub">by {request.decidedBy}</div>}
                    </td>
                    <td>
                      <div className="cell-sub">{formatDateTime(request.createdAt)}</div>
                    </td>
                    <td>
                      <div className="cell-sub">{formatDateTime(request.decidedAt)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

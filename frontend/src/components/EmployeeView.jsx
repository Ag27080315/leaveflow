import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import {
  countWorkingDays,
  formatDateRange,
  formatDateTime,
  leaveTypeLabel,
  todayLocalIso,
} from '../dates.js';
import { StatCard } from './StatCard.jsx';
import { StatusPill } from './StatusPill.jsx';

export function EmployeeView({ user, onUnauthorized }) {
  const [summary, setSummary] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [banner, setBanner] = useState(null);

  const [leaveType, setLeaveType] = useState('annual');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [summaryData, listData] = await Promise.all([api.summary(), api.listRequests()]);
      setSummary(summaryData);
      setRequests(listData.requests);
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

  const workingDays = countWorkingDays(startDate, endDate);

  const hint = useMemo(() => {
    if (!startDate || !endDate) {
      return { text: 'Pick a start and end date — weekends are not counted.', error: false };
    }
    if (workingDays < 0) {
      return { text: 'End date must be on or after the start date.', error: true };
    }
    if (workingDays === 0) {
      return { text: 'These dates contain no working days (Monday–Friday).', error: true };
    }
    return {
      text: `${workingDays} working day${workingDays === 1 ? '' : 's'} will be requested.`,
      error: false,
    };
  }, [startDate, endDate, workingDays]);

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError(null);
    setBanner(null);
    if (!startDate || !endDate) {
      setFormError('Choose both a start date and an end date.');
      return;
    }
    if (workingDays < 1) {
      setFormError('Pick a date range with at least one working day (Monday–Friday).');
      return;
    }
    if (reason.length > 500) {
      setFormError('Reason must be 500 characters or fewer.');
      return;
    }
    setSubmitting(true);
    try {
      const { request } = await api.createRequest({ leaveType, startDate, endDate, reason });
      setLeaveType('annual');
      setStartDate('');
      setEndDate('');
      setReason('');
      setBanner({
        type: 'success',
        text: `Request submitted for ${formatDateRange(request.startDate, request.endDate)} (${request.workingDays} working day${request.workingDays === 1 ? '' : 's'}). It is now awaiting your manager's decision.`,
      });
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(request) {
    setBanner(null);
    setCancellingId(request.id);
    try {
      await api.cancelRequest(request.id);
      setBanner({
        type: 'success',
        text: `Cancelled the request for ${formatDateRange(request.startDate, request.endDate)}.`,
      });
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setBanner({ type: 'error', text: err.message });
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hi {user.name}, plan your time off</h1>
          <p>Request leave, track your balance and see every decision in one place.</p>
        </div>
      </div>

      {banner && (
        <div
          className={`banner banner-${banner.type}`}
          role={banner.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {banner.text}
        </div>
      )}

      <section className="stat-grid" aria-label="Annual leave balance">
        <StatCard
          label="Annual allowance"
          value={summary ? summary.allowanceDays : '…'}
          unit="days"
          sub="Working days per employee"
          tone="purple"
        />
        <StatCard
          label="Used"
          value={summary ? summary.usedDays : '…'}
          unit="days"
          sub="Approved annual leave"
          tone="green"
        />
        <StatCard
          label="Pending approval"
          value={summary ? summary.pendingDays : '…'}
          unit="days"
          sub="Held until a decision is made"
          tone="amber"
        />
        <StatCard
          label="Available now"
          value={summary ? summary.availableDays : '…'}
          unit="days"
          sub="Allowance − used − pending"
          tone="ink"
        />
      </section>

      {loadError && (
        <div className="banner banner-error" role="alert">
          {loadError}{' '}
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      <div className="employee-grid">
        <section className="card" aria-labelledby="request-form-title">
          <div className="card-head">
            <div>
              <h2 id="request-form-title">Request leave</h2>
              <p>Annual leave uses your balance; sick and unpaid leave do not.</p>
            </div>
          </div>
          <div className="card-body">
            <form onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label htmlFor="leave-type">Leave type</label>
                <select
                  id="leave-type"
                  className="input"
                  value={leaveType}
                  onChange={(event) => setLeaveType(event.target.value)}
                >
                  <option value="annual">Annual leave</option>
                  <option value="sick">Sick leave</option>
                  <option value="unpaid">Unpaid leave</option>
                </select>
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="start-date">Start date</label>
                  <input
                    id="start-date"
                    className="input"
                    type="date"
                    min={todayLocalIso()}
                    value={startDate}
                    onChange={(event) => {
                      setStartDate(event.target.value);
                      if (endDate && event.target.value && endDate < event.target.value) {
                        setEndDate(event.target.value);
                      }
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="end-date">End date</label>
                  <input
                    id="end-date"
                    className="input"
                    type="date"
                    min={startDate || todayLocalIso()}
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                </div>
              </div>
              <p className={`field-hint ${hint.error ? 'hint-error' : ''}`} aria-live="polite">
                {hint.text}
              </p>

              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="reason">
                  Reason{' '}
                  <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(optional, {reason.length}/500)</span>
                </label>
                <textarea
                  id="reason"
                  className="input"
                  maxLength={500}
                  placeholder="A short note for your manager, e.g. family trip."
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>

              {formError && (
                <div className="banner banner-error" role="alert">
                  {formError}
                </div>
              )}
              <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit request'}
              </button>
            </form>
          </div>
        </section>

        <section className="card" aria-labelledby="my-requests-title">
          <div className="card-head">
            <div>
              <h2 id="my-requests-title">My requests</h2>
              <p>Newest first. You can cancel a request while it is still pending.</p>
            </div>
          </div>
          {loading ? (
            <div className="loading-inline">
              <span className="spinner" aria-hidden="true" /> Loading your requests…
            </div>
          ) : requests.length === 0 ? (
            <div className="empty-state">
              <strong>No requests yet</strong>
              <span>Your leave requests will appear here once you submit one.</span>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <caption className="sr-only">Your leave requests</caption>
                <thead>
                  <tr>
                    <th>Dates</th>
                    <th>Type</th>
                    <th>Days</th>
                    <th>Status</th>
                    <th>Manager response</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => (
                    <tr key={request.id}>
                      <td>
                        <div className="cell-strong">{formatDateRange(request.startDate, request.endDate)}</div>
                        {request.reason && <div className="cell-sub">{request.reason}</div>}
                        <div className="cell-sub">Submitted {formatDateTime(request.createdAt)}</div>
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
                          {request.decisionComment ||
                            (request.status === 'pending' ? 'Awaiting review' : '—')}
                        </div>
                        {request.decidedBy && (
                          <div className="cell-sub">
                            {request.decidedBy} · {formatDateTime(request.decidedAt)}
                          </div>
                        )}
                      </td>
                      <td className="cell-actions">
                        {request.status === 'pending' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={cancellingId === request.id}
                            onClick={() => handleCancel(request)}
                          >
                            {cancellingId === request.id ? 'Cancelling…' : 'Cancel'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { pool, withTransaction } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { countWorkingDays, isValidDateString, todayUtc } from './dates.js';
import { createSession, destroySession, requireAuth, requireRole, verifyCredentials } from './auth.js';

const LEAVE_TYPES = ['annual', 'sick', 'unpaid'];
const MAX_REASON_LENGTH = 500;

export const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());

function toPublicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    annualAllowanceDays: row.annual_allowance_days,
  };
}

function requestSelectSql(whereClause) {
  return `SELECT r.*, u.name AS employee_name, u.email AS employee_email, d.name AS decided_by_name
            FROM leave_requests r
            JOIN users u ON u.id = r.user_id
            LEFT JOIN users d ON d.id = r.decided_by
            ${whereClause}`;
}

function toPublicRequest(row) {
  return {
    id: row.id,
    employee: { id: row.user_id, name: row.employee_name, email: row.employee_email },
    leaveType: row.leave_type,
    startDate: row.start_date,
    endDate: row.end_date,
    workingDays: row.working_days,
    reason: row.reason,
    status: row.status,
    decisionComment: row.decision_comment,
    decidedBy: row.decided_by_name ?? null,
    decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function parseRequestId(raw) {
  if (!/^\d+$/.test(String(raw))) throw new HttpError(404, 'NOT_FOUND', 'Leave request not found.');
  return Number(raw);
}

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'up', time: new Date().toISOString() });
  } catch (err) {
    next(new HttpError(503, 'DB_UNAVAILABLE', 'Database is not reachable.'));
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) throw new HttpError(400, 'VALIDATION', 'Email and password are required.');
    const user = await verifyCredentials(email, password);
    if (!user) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    await createSession(res, user.id);
    res.json({ user: toPublicUser(user) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    await destroySession(req, res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      annualAllowanceDays: req.user.annualAllowanceDays,
    },
  });
});

// ---------- Employee: balance summary ----------

app.get('/api/me/summary', requireAuth, requireRole('employee'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         COALESCE(SUM(working_days) FILTER (WHERE status = 'approved' AND leave_type = 'annual'), 0)::int AS used,
         COALESCE(SUM(working_days) FILTER (WHERE status = 'pending' AND leave_type = 'annual'), 0)::int AS pending
       FROM leave_requests
       WHERE user_id = $1`,
      [req.user.id]
    );
    const usedDays = rows[0].used;
    const pendingDays = rows[0].pending;
    const allowanceDays = req.user.annualAllowanceDays;
    res.json({
      allowanceDays,
      usedDays,
      pendingDays,
      availableDays: allowanceDays - usedDays - pendingDays,
    });
  } catch (err) {
    next(err);
  }
});

// ---------- Leave requests: list ----------

app.get('/api/leave-requests', requireAuth, async (req, res, next) => {
  try {
    // Employees are scoped to their own rows on the server; managers will see everything
    // once the review flow is enabled on the feature branch.
    const { rows } = await pool.query(
      requestSelectSql('WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC'),
      [req.user.id]
    );
    res.json({ requests: rows.map(toPublicRequest) });
  } catch (err) {
    next(err);
  }
});

// ---------- Leave requests: create (employee) ----------

app.post('/api/leave-requests', requireAuth, requireRole('employee'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const leaveType = typeof body.leaveType === 'string' ? body.leaveType.trim().toLowerCase() : '';
    const startDate = body.startDate;
    const endDate = body.endDate;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!LEAVE_TYPES.includes(leaveType)) {
      throw new HttpError(400, 'VALIDATION', 'Leave type must be annual, sick or unpaid.');
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      throw new HttpError(400, 'VALIDATION', 'Start and end dates must be valid dates in YYYY-MM-DD format.');
    }
    if (endDate < startDate) {
      throw new HttpError(400, 'VALIDATION', 'End date must be on or after the start date.');
    }
    if (startDate < todayUtc()) {
      throw new HttpError(400, 'VALIDATION', 'The start date cannot be in the past.');
    }
    if (reason.length > MAX_REASON_LENGTH) {
      throw new HttpError(400, 'VALIDATION', `Reason must be ${MAX_REASON_LENGTH} characters or fewer.`);
    }
    const workingDays = countWorkingDays(startDate, endDate);
    if (workingDays < 1) {
      throw new HttpError(400, 'VALIDATION', 'The selected dates contain no working days (Monday to Friday).');
    }

    const created = await withTransaction(async (client) => {
      // Serialize concurrent submissions per employee so overlap and balance checks stay correct.
      const { rows: lock } = await client.query(
        'SELECT id, annual_allowance_days FROM users WHERE id = $1 FOR UPDATE',
        [req.user.id]
      );
      const allowance = lock[0].annual_allowance_days;

      const overlap = await client.query(
        `SELECT id, start_date, end_date, status
           FROM leave_requests
          WHERE user_id = $1 AND status IN ('pending', 'approved')
            AND start_date <= $3 AND end_date >= $2
          LIMIT 1`,
        [req.user.id, startDate, endDate]
      );
      if (overlap.rowCount > 0) {
        const existing = overlap.rows[0];
        throw new HttpError(
          409,
          'OVERLAP',
          `These dates overlap an existing ${existing.status} request (${existing.start_date} to ${existing.end_date}).`
        );
      }

      if (leaveType === 'annual') {
        const { rows: sums } = await client.query(
          `SELECT
             COALESCE(SUM(working_days) FILTER (WHERE status = 'approved'), 0)::int AS used,
             COALESCE(SUM(working_days) FILTER (WHERE status = 'pending'), 0)::int AS pending
           FROM leave_requests
           WHERE user_id = $1 AND leave_type = 'annual'`,
          [req.user.id]
        );
        const available = allowance - sums[0].used - sums[0].pending;
        if (workingDays > available) {
          throw new HttpError(
            409,
            'INSUFFICIENT_ALLOWANCE',
            `This request needs ${workingDays} annual working day(s) but only ${Math.max(0, available)} are available (${sums[0].used} used, ${sums[0].pending} awaiting approval).`
          );
        }
      }

      const { rows: inserted } = await client.query(
        `INSERT INTO leave_requests (user_id, leave_type, start_date, end_date, working_days, reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [req.user.id, leaveType, startDate, endDate, workingDays, reason]
      );
      const { rows } = await client.query(requestSelectSql('WHERE r.id = $1'), [inserted[0].id]);
      return rows[0];
    });

    res.status(201).json({ request: toPublicRequest(created) });
  } catch (err) {
    next(err);
  }
});

// ---------- Leave requests: cancel own pending request (employee) ----------

app.post('/api/leave-requests/:id/cancel', requireAuth, requireRole('employee'), async (req, res, next) => {
  try {
    const id = parseRequestId(req.params.id);
    const updated = await withTransaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM leave_requests WHERE id = $1 FOR UPDATE', [id]);
      const request = rows[0];
      // Someone else's request is reported as not found so the API never confirms it exists.
      if (!request || request.user_id !== req.user.id) {
        throw new HttpError(404, 'NOT_FOUND', 'Leave request not found.');
      }
      if (request.status !== 'pending') {
        throw new HttpError(
          409,
          'NOT_PENDING',
          `Only pending requests can be cancelled (this one is already ${request.status}).`
        );
      }
      await client.query(`UPDATE leave_requests SET status = 'cancelled', updated_at = now() WHERE id = $1`, [id]);
      const { rows: full } = await client.query(requestSelectSql('WHERE r.id = $1'), [id]);
      return full[0];
    });
    res.json({ request: toPublicRequest(updated) });
  } catch (err) {
    next(err);
  }
});

app.use('/api', (req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint not found.')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
  }
  console.error('[api] unexpected error:', err);
  res
    .status(500)
    .json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.' } });
});

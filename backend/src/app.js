import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { createSession, destroySession, requireAuth, verifyCredentials } from './auth.js';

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

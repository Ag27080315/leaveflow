import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const maxAgeMs = config.sessionTtlHours * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs);
  await pool.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    hashToken(token),
    userId,
    expiresAt,
  ]);
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

export async function verifyCredentials(email, password) {
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user) return null;
  const matches = await bcrypt.compare(password, user.password_hash);
  return matches ? user : null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[config.cookieName];
    if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.annual_allowance_days, s.token_hash
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(token)]
    );
    if (rows.length === 0) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Your session has expired. Please sign in again.');
    }
    const row = rows[0];
    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      annualAllowanceDays: row.annual_allowance_days,
      sessionTokenHash: row.token_hash,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
    if (req.user.role !== role) {
      return next(new HttpError(403, 'FORBIDDEN', 'Your account does not have access to this action.'));
    }
    next();
  };
}

export async function destroySession(req, res) {
  const token = req.cookies?.[config.cookieName];
  if (token) {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }
  res.clearCookie(config.cookieName, { path: '/' });
}

import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { config } from './config.js';

// Synthetic demo accounts. Passwords are hashed at seed time; the plain password is
// documented (README / .env.example) because this is a demo dataset.
const USERS = [
  { name: 'Agylen', email: 'agylen@grubbs.test', role: 'employee', allowance: 20 },
  { name: 'Nizam', email: 'nizam@grubbs.test', role: 'employee', allowance: 20 },
  { name: 'Maeva', email: 'maeva@grubbs.test', role: 'manager', allowance: 0 },
];

const SAMPLE_REQUESTS = [
  {
    employee: 'agylen@grubbs.test',
    type: 'annual',
    start: '2026-01-12',
    end: '2026-01-16',
    days: 5,
    reason: 'Family visit back home.',
    status: 'approved',
    created: '2026-01-02T09:00:00Z',
    decided: '2026-01-05T10:00:00Z',
    comment: 'Approved — enjoy your time off.',
  },
  {
    employee: 'nizam@grubbs.test',
    type: 'sick',
    start: '2026-02-03',
    end: '2026-02-03',
    days: 1,
    reason: 'Flu, unable to work.',
    status: 'rejected',
    created: '2026-02-03T07:30:00Z',
    decided: '2026-02-03T09:15:00Z',
    comment: 'Please add your medical note reference and resubmit.',
  },
  {
    employee: 'agylen@grubbs.test',
    type: 'annual',
    start: '2027-02-02',
    end: '2027-02-04',
    days: 3,
    reason: 'Winter short break.',
    status: 'pending',
    created: '2026-12-19T11:20:00Z',
  },
  {
    employee: 'nizam@grubbs.test',
    type: 'annual',
    start: '2027-01-05',
    end: '2027-01-07',
    days: 3,
    reason: "Cousin's wedding.",
    status: 'pending',
    created: '2026-12-20T14:05:00Z',
  },
];

export async function runSeed() {
  const passwordHash = await bcrypt.hash(config.seedPassword, 10);

  for (const user of USERS) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role, annual_allowance_days)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [user.name, user.email, passwordHash, user.role, user.allowance]
    );
  }

  const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM leave_requests');
  if (countRows[0].count > 0) {
    console.log('[seed] users ensured; leave requests already present, skipping sample data');
    return;
  }

  const { rows: users } = await pool.query('SELECT id, email FROM users');
  const idByEmail = new Map(users.map((u) => [u.email, u.id]));
  const managerId = idByEmail.get('maeva@grubbs.test');

  for (const request of SAMPLE_REQUESTS) {
    const decidedAt = request.decided ?? null;
    await pool.query(
      `INSERT INTO leave_requests
         (user_id, leave_type, start_date, end_date, working_days, reason, status,
          decision_comment, decided_by, decided_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        idByEmail.get(request.employee),
        request.type,
        request.start,
        request.end,
        request.days,
        request.reason,
        request.status,
        request.comment ?? null,
        request.status === 'pending' ? null : managerId,
        decidedAt,
        request.created,
        decidedAt ?? request.created,
      ]
    );
  }
  console.log(`[seed] inserted ${SAMPLE_REQUESTS.length} sample leave requests`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSeed()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[seed] failed:', err);
      process.exit(1);
    });
}

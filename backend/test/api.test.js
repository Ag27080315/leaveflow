import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

// Integration tests for the LeaveFlow API.
// Prerequisite: a freshly seeded database (./scripts/reset-db.sh), then:
//   docker compose exec backend npm test
// The tests create their own requests with future dates and check persisted state through the API.

const BASE_URL = process.env.API_BASE_URL || 'http://localhost:4000';
const PASSWORD = process.env.SEED_PASSWORD || 'DemoPass123!';
const ACCOUNTS = {
  agylen: 'agylen@grubbs.test',
  nizam: 'nizam@grubbs.test',
  maeva: 'maeva@grubbs.test',
};

class Session {
  constructor() {
    this.user = null;
  }

  async request(path, { method = 'GET', body, rawBody, headers: extraHeaders } = {}) {
    const headers = { ...(extraHeaders || {}) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers.Cookie = this.cookie;
    const response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : rawBody,
    });
    const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      if (pair.startsWith('lm_session=')) {
        const value = pair.slice('lm_session='.length);
        this.cookie = value ? `lm_session=${value}` : null;
      }
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      // keep null for non-JSON bodies
    }
    return { status: response.status, data };
  }

  async login(email) {
    const res = await this.request('/auth/login', { method: 'POST', body: { email, password: PASSWORD } });
    assert.equal(res.status, 200, `login should succeed for ${email}`);
    this.user = res.data.user;
    return this.user;
  }
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function startOfFutureMonday(offsetDays = 35) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

// A range starting on a Monday that contains exactly `count` working days.
function workingDayRange(startMonday, count) {
  let remaining = count;
  let cursor = new Date(startMonday);
  for (;;) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      remaining -= 1;
      if (remaining === 0) {
        return { startDate: isoDate(startMonday), endDate: isoDate(cursor) };
      }
    }
    cursor = addDays(cursor, 1);
  }
}

// Start well clear of the seeded demo dates (early 2026 and January/February 2027).
const baseMonday = startOfFutureMonday(120);
const week = (n) => addDays(baseMonday, (n - 1) * 7);

const anon = new Session();
const agylen = new Session();
const nizam = new Session();
const maeva = new Session();

const state = {}; // ids and values shared between sequential tests

before(async () => {
  let health;
  try {
    health = await anon.request('/health');
  } catch {
    throw new Error(`API is not reachable at ${BASE_URL}. Start the stack first (./scripts/start.sh).`);
  }
  assert.equal(health.status, 200, 'API health endpoint should be reachable');
});

after(async () => {
  try {
    const { pool } = await import('../src/db.js');
    await pool.end();
  } catch {
    // pool was never opened (or DB helpers unavailable) — nothing to close
  }
});

test('health endpoint reports ok with a reachable database', async () => {
  const res = await anon.request('/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.equal(res.data.database, 'up');
});

test('signed-out requests are rejected with 401', async () => {
  for (const [method, path, body] of [
    ['GET', '/leave-requests'],
    ['GET', '/team'],
    ['GET', '/me/summary'],
    ['POST', '/leave-requests', { leaveType: 'annual', startDate: isoDate(week(1)), endDate: isoDate(week(1)) }],
  ]) {
    const res = await anon.request(path, { method, body });
    assert.equal(res.status, 401, `${method} ${path} should require a session`);
    assert.equal(res.data.error.code, 'UNAUTHENTICATED');
  }
});

test('login rejects a wrong password and an unknown email with the same generic message', async () => {
  const wrongPassword = await anon.request('/auth/login', {
    method: 'POST',
    body: { email: ACCOUNTS.agylen, password: 'not-the-password' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.data.error.code, 'INVALID_CREDENTIALS');

  const unknownEmail = await anon.request('/auth/login', {
    method: 'POST',
    body: { email: 'nobody@grubbs.test', password: PASSWORD },
  });
  assert.equal(unknownEmail.status, 401);
  assert.equal(unknownEmail.data.error.message, wrongPassword.data.error.message);
});

test('seeded employees and manager can sign in and read their own profile', async () => {
  const a = await agylen.login(ACCOUNTS.agylen);
  assert.equal(a.name, 'Agylen');
  assert.equal(a.role, 'employee');
  assert.equal(a.annualAllowanceDays, 20);

  const n = await nizam.login(ACCOUNTS.nizam);
  assert.equal(n.name, 'Nizam');
  assert.equal(n.role, 'employee');

  const m = await maeva.login(ACCOUNTS.maeva);
  assert.equal(m.name, 'Maeva');
  assert.equal(m.role, 'manager');

  const me = await agylen.request('/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, ACCOUNTS.agylen);
});

test('role separation is enforced by the API, not just the UI', async () => {
  // employee -> manager-only endpoints
  const teamAsEmployee = await agylen.request('/team');
  assert.equal(teamAsEmployee.status, 403);
  assert.equal(teamAsEmployee.data.error.code, 'FORBIDDEN');

  const decideAsEmployee = await agylen.request('/leave-requests/1/decision', {
    method: 'POST',
    body: { decision: 'approved' },
  });
  assert.equal(decideAsEmployee.status, 403);

  // manager -> employee-only endpoints
  const summaryAsManager = await maeva.request('/me/summary');
  assert.equal(summaryAsManager.status, 403);

  const createAsManager = await maeva.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', startDate: isoDate(week(1)), endDate: isoDate(week(1)) },
  });
  assert.equal(createAsManager.status, 403);

  // employees can read their own summary
  const summaryAsEmployee = await agylen.request('/me/summary');
  assert.equal(summaryAsEmployee.status, 200);
});

test('request input is validated before anything is saved', async () => {
  const cases = [
    {
      name: 'end date before start date',
      body: { leaveType: 'annual', startDate: isoDate(week(1)), endDate: isoDate(addDays(week(1), -1)) },
    },
    {
      name: 'invalid date format',
      body: { leaveType: 'annual', startDate: '01/02/2027', endDate: '2027-01-03' },
    },
    {
      name: 'impossible calendar date',
      body: { leaveType: 'annual', startDate: '2027-02-30', endDate: '2027-03-02' },
    },
    {
      name: 'start date in the past',
      body: { leaveType: 'annual', startDate: '2020-01-06', endDate: '2020-01-07' },
    },
    {
      name: 'weekend-only range',
      body: {
        leaveType: 'annual',
        startDate: isoDate(addDays(week(1), 5)),
        endDate: isoDate(addDays(week(1), 6)),
      },
    },
    {
      name: 'unknown leave type',
      body: { leaveType: 'holiday', startDate: isoDate(week(1)), endDate: isoDate(week(1)) },
    },
    {
      name: 'reason longer than 500 characters',
      body: { leaveType: 'annual', startDate: isoDate(week(1)), endDate: isoDate(week(1)), reason: 'x'.repeat(501) },
    },
  ];

  for (const testCase of cases) {
    const res = await agylen.request('/leave-requests', { method: 'POST', body: testCase.body });
    assert.equal(res.status, 400, testCase.name);
    assert.equal(res.data.error.code, 'VALIDATION', testCase.name);
  }

  const list = await agylen.request('/leave-requests');
  const createdToday = list.data.requests.filter((r) => r.startDate >= isoDate(week(1)));
  assert.equal(createdToday.length, 0, 'no invalid request should have been saved');
});

test('employee creates a 5-day annual request and sees it as pending', async () => {
  const beforeSummary = (await agylen.request('/me/summary')).data;
  const range = workingDayRange(week(1), 5);
  const res = await agylen.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', startDate: range.startDate, endDate: range.endDate, reason: 'Family trip' },
  });
  assert.equal(res.status, 201);
  const request = res.data.request;
  assert.equal(request.status, 'pending');
  assert.equal(request.workingDays, 5);
  assert.equal(request.employee.name, 'Agylen');
  assert.equal(request.decisionComment, null);
  state.agylenFiveDayId = request.id;

  const afterSummary = (await agylen.request('/me/summary')).data;
  assert.equal(afterSummary.pendingDays, beforeSummary.pendingDays + 5);
  assert.equal(afterSummary.availableDays, beforeSummary.availableDays - 5);
  assert.equal(afterSummary.usedDays, beforeSummary.usedDays);

  const list = await agylen.request('/leave-requests');
  assert.ok(list.data.requests.some((r) => r.id === request.id));
});

test('overlapping pending or approved requests are rejected with 409', async () => {
  const sameRange = workingDayRange(week(1), 5);
  const identical = await agylen.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'sick', ...sameRange, reason: 'Overlap check' },
  });
  assert.equal(identical.status, 409);
  assert.equal(identical.data.error.code, 'OVERLAP');

  // Wednesday of week 1 through Monday of week 2 overlaps the Mon-Fri request.
  const partial = await agylen.request('/leave-requests', {
    method: 'POST',
    body: {
      leaveType: 'annual',
      startDate: isoDate(addDays(week(1), 2)),
      endDate: isoDate(addDays(week(1), 7)),
      reason: 'Partial overlap',
    },
  });
  assert.equal(partial.status, 409);
  assert.equal(partial.data.error.code, 'OVERLAP');

  // Days inside the existing range also overlap.
  const insideRange = await agylen.request('/leave-requests', {
    method: 'POST',
    body: {
      leaveType: 'annual',
      startDate: isoDate(addDays(week(1), 2)),
      endDate: isoDate(addDays(week(1), 3)),
      reason: 'Inside range',
    },
  });
  assert.equal(insideRange.status, 409);
});

test('employees cannot see or cancel another employee\u2019s request', async () => {
  const nizamList = await nizam.request('/leave-requests');
  assert.equal(nizamList.status, 200);
  assert.ok(
    nizamList.data.requests.every((r) => r.employee.name === 'Nizam'),
    'Nizam must only see his own requests'
  );
  assert.ok(!nizamList.data.requests.some((r) => r.id === state.agylenFiveDayId));

  const cancelOther = await nizam.request(`/leave-requests/${state.agylenFiveDayId}/cancel`, { method: 'POST' });
  assert.equal(cancelOther.status, 404, 'another employee\u2019s request is reported as not found');
});

test('employee can cancel their own pending request once', async () => {
  const range = workingDayRange(week(1), 2);
  const created = await nizam.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', ...range, reason: 'Short break' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.request.workingDays, 2);

  const cancel = await nizam.request(`/leave-requests/${created.data.request.id}/cancel`, { method: 'POST' });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.request.status, 'cancelled');

  const cancelAgain = await nizam.request(`/leave-requests/${created.data.request.id}/cancel`, { method: 'POST' });
  assert.equal(cancelAgain.status, 409);
  assert.equal(cancelAgain.data.error.code, 'NOT_PENDING');

  const summary = (await nizam.request('/me/summary')).data;
  assert.equal(summary.pendingDays, 3, 'cancelled request releases the reserved balance (seed pending is 3)');
});

test('manager sees every request and the team balance overview', async () => {
  const list = await maeva.request('/leave-requests');
  assert.equal(list.status, 200);
  const names = new Set(list.data.requests.map((r) => r.employee.name));
  assert.ok(names.has('Agylen') && names.has('Nizam'));

  const team = await maeva.request('/team');
  assert.equal(team.status, 200);
  assert.equal(team.data.employees.length, 2);
  const agylenRow = team.data.employees.find((e) => e.name === 'Agylen');
  assert.equal(agylenRow.allowanceDays, 20);
  assert.equal(agylenRow.pendingDays, 8, 'seed pending 3 + new pending 5');
  assert.equal(agylenRow.availableDays, 20 - agylenRow.usedDays - 8);
});

test('manager rejects with a required note and the employee sees the outcome', async () => {
  const range = workingDayRange(week(2), 2);
  const created = await nizam.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', ...range, reason: 'Wedding' },
  });
  assert.equal(created.status, 201);
  const id = created.data.request.id;

  const noNote = await maeva.request(`/leave-requests/${id}/decision`, {
    method: 'POST',
    body: { decision: 'rejected', comment: '   ' },
  });
  assert.equal(noNote.status, 400);
  assert.equal(noNote.data.error.code, 'COMMENT_REQUIRED');

  const reject = await maeva.request(`/leave-requests/${id}/decision`, {
    method: 'POST',
    body: { decision: 'rejected', comment: 'Team is short-staffed that week — please pick another week.' },
  });
  assert.equal(reject.status, 200);
  assert.equal(reject.data.request.status, 'rejected');
  assert.equal(reject.data.request.decidedBy, 'Maeva');
  assert.ok(reject.data.request.decidedAt, 'decidedAt should be set');
  assert.equal(
    reject.data.request.decisionComment,
    'Team is short-staffed that week — please pick another week.'
  );

  // Nizam comes back and sees the saved rejection and the manager's note.
  const nizamList = await nizam.request('/leave-requests');
  const saved = nizamList.data.requests.find((r) => r.id === id);
  assert.equal(saved.status, 'rejected');
  assert.equal(saved.decisionComment, 'Team is short-staffed that week — please pick another week.');
  assert.equal(saved.decidedBy, 'Maeva');

  // Rejected leave did not consume Nizam's annual balance.
  const summary = (await nizam.request('/me/summary')).data;
  assert.equal(summary.usedDays, 0);

  state.rejectedRequestId = id;
});

test('decided requests are final: no re-deciding and no cancelling', async () => {
  const id = state.rejectedRequestId;

  const approveDecided = await maeva.request(`/leave-requests/${id}/decision`, {
    method: 'POST',
    body: { decision: 'approved', comment: 'Changed my mind' },
  });
  assert.equal(approveDecided.status, 409);
  assert.equal(approveDecided.data.error.code, 'ALREADY_DECIDED');

  const cancelDecided = await nizam.request(`/leave-requests/${id}/cancel`, { method: 'POST' });
  assert.equal(cancelDecided.status, 409);
  assert.equal(cancelDecided.data.error.code, 'NOT_PENDING');
});

test('manager approves a pending request, the note is saved and the balance updates', async () => {
  const before = (await agylen.request('/me/summary')).data;
  const res = await maeva.request(`/leave-requests/${state.agylenFiveDayId}/decision`, {
    method: 'POST',
    body: { decision: 'approved', comment: 'Approved — enjoy your trip.' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.request.status, 'approved');
  assert.equal(res.data.request.decidedBy, 'Maeva');
  assert.equal(res.data.request.decisionComment, 'Approved — enjoy your trip.');

  const after = (await agylen.request('/me/summary')).data;
  assert.equal(after.usedDays, before.usedDays + 5);
  assert.equal(after.pendingDays, before.pendingDays - 5);
  assert.equal(after.availableDays, before.availableDays);

  const list = await agylen.request('/leave-requests');
  const saved = list.data.requests.find((r) => r.id === state.agylenFiveDayId);
  assert.equal(saved.status, 'approved');
  assert.equal(saved.decisionComment, 'Approved — enjoy your trip.');
});

test('a request larger than the available annual balance is rejected at creation', async () => {
  const summary = (await agylen.request('/me/summary')).data;
  assert.ok(summary.availableDays >= 0);
  const tooLong = workingDayRange(week(6), summary.availableDays + 1);
  const res = await agylen.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', ...tooLong, reason: 'Too much leave' },
  });
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'INSUFFICIENT_ALLOWANCE');

  // The same range works for unpaid leave, which does not consume the annual balance.
  const unpaid = await agylen.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'unpaid', ...tooLong, reason: 'Unpaid alternative' },
  });
  assert.equal(unpaid.status, 201);
  const cancel = await agylen.request(`/leave-requests/${unpaid.data.request.id}/cancel`, { method: 'POST' });
  assert.equal(cancel.status, 200);
});

test('approval re-checks the allowance against the employee\u2019s current balance', async () => {
  const { pool } = await import('../src/db.js');
  const range = workingDayRange(week(4), 4);
  const created = await agylen.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'annual', ...range, reason: 'Long weekend' },
  });
  assert.equal(created.status, 201);
  const id = created.data.request.id;

  // Simulate an allowance change after the request was submitted (direct DB edit, as an admin would do).
  const summary = (await agylen.request('/me/summary')).data;
  const tightenedAllowance = summary.usedDays + 4 - 1; // one day short of approving this request
  await pool.query('UPDATE users SET annual_allowance_days = $1 WHERE email = $2', [
    tightenedAllowance,
    ACCOUNTS.agylen,
  ]);
  try {
    const blocked = await maeva.request(`/leave-requests/${id}/decision`, {
      method: 'POST',
      body: { decision: 'approved', comment: 'Should be blocked' },
    });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.data.error.code, 'INSUFFICIENT_ALLOWANCE');
  } finally {
    await pool.query('UPDATE users SET annual_allowance_days = 20 WHERE email = $1', [ACCOUNTS.agylen]);
  }

  const allowed = await maeva.request(`/leave-requests/${id}/decision`, {
    method: 'POST',
    body: { decision: 'approved', comment: '' },
  });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.data.request.status, 'approved');
  assert.equal(allowed.data.request.decisionComment, null, 'approval note is optional');
});

test('sick and unpaid leave are approved without touching the annual balance', async () => {
  const nizamBefore = (await nizam.request('/me/summary')).data;

  const sickDay = workingDayRange(week(6), 1);
  const sick = await nizam.request('/leave-requests', {
    method: 'POST',
    body: { leaveType: 'sick', ...sickDay, reason: 'Doctor appointment' },
  });
  assert.equal(sick.status, 201);
  assert.equal(sick.data.request.workingDays, 1);

  const approveSick = await maeva.request(`/leave-requests/${sick.data.request.id}/decision`, {
    method: 'POST',
    body: { decision: 'approved', comment: 'Get well soon.' },
  });
  assert.equal(approveSick.status, 200);

  const nizamAfter = (await nizam.request('/me/summary')).data;
  assert.equal(nizamAfter.usedDays, nizamBefore.usedDays);
  assert.equal(nizamAfter.pendingDays, nizamBefore.pendingDays);
  assert.equal(nizamAfter.availableDays, nizamBefore.availableDays);
});

test('unknown request ids and malformed JSON return proper errors', async () => {
  const missing = await maeva.request('/leave-requests/999999/decision', {
    method: 'POST',
    body: { decision: 'approved' },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error.code, 'NOT_FOUND');

  const badJson = await anon.request('/auth/login', {
    method: 'POST',
    rawBody: '{"email": "agylen@grubbs.test", ',
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.data.error.code, 'INVALID_JSON');

  const unknownEndpoint = await anon.request('/does-not-exist');
  assert.equal(unknownEndpoint.status, 404);
});

test('logout invalidates the stored session', async () => {
  const temp = new Session();
  await temp.login(ACCOUNTS.agylen);
  const oldCookie = temp.cookie;
  const beforeLogout = await temp.request('/auth/me');
  assert.equal(beforeLogout.status, 200);

  const logout = await temp.request('/auth/logout', { method: 'POST' });
  assert.equal(logout.status, 200);

  const afterLogout = await temp.request('/auth/me');
  assert.equal(afterLogout.status, 401);

  // Replaying the old cookie must fail because the session row was deleted on logout.
  const replay = await anon.request('/auth/me', { headers: { Cookie: oldCookie } });
  assert.equal(replay.status, 401);
});

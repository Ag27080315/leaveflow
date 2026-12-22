# Delivery plan — LeaveFlow

Dated: 2026-12-22 (written before coding)

## 1. What I am building

A leave-management app for Grubbs Co. An employee requests time off, a manager approves or rejects it,
and both roles can come back later and understand the saved outcome.

**Core outcome (must work end to end):**

1. Employee signs in and submits a leave request.
2. Manager signs in, sees the request and approves or rejects it (rejection needs a note).
3. Employee signs in again (or refreshes) and sees the saved outcome and the manager's note.
4. Everything survives a restart because it is stored in PostgreSQL, not in memory or the browser.

## 2. Journeys mapped

### Employee journey
Sign in → see balance (allowance, used, pending, available) → request leave (type, dates, reason) →
see live working-day count → submit → request appears as Pending → can cancel while still pending →
after the manager decides, sees Approved/Rejected with the manager's note → balance moves only when
a request is approved.

### Manager journey
Sign in → see the review queue (employee, type, dates, working days, reason, submitted date) →
approve (note optional) or reject (note required) → queue and totals update immediately →
team overview shows each employee's allowance usage → "All requests" table with status filters
gives the full history.

### Unsuccessful and edge paths
- Wrong password, unknown email, signed-out access, expired session.
- Employee calls manager endpoints (403) or tries to read/cancel another employee's request (404).
- Invalid dates, end before start, weekend-only range, start date in the past, bad leave type, reason too long.
- New request overlapping the same employee's pending or approved request (409).
- Request larger than the remaining annual allowance (409) and an approval that would push an
  employee over the allowance (409, re-checked inside a locked transaction).
- Reject without a note (400), deciding twice (409), cancelling a decided request (409).
- API/database briefly unreachable → clear error and retry, no data loss.

## 3. Open questions and my answers (assumptions)

| # | Question | Answer / assumption | Why |
|---|----------|---------------------|-----|
| Q1 | Who can use the app? | Two employees (Agylen, Nizam) and one manager (Maeva), seeded. No self-registration. | Brief asks to seed 2 employees + 1 manager; sign-up is not part of the core outcome. |
| Q2 | Does a manager request leave? | Managers review only; they cannot submit requests in this version. | Keeps the two roles and the demo clean; recorded as a future idea. |
| Q3 | How are days counted? | Working days, Monday–Friday inclusive. Weekend-only ranges are rejected. | Leave is normally counted in working days; avoids "2 days" that are really a weekend. |
| Q4 | Can requests start in the past? | No — start date must be today or later. | Simple, predictable rule for a demo; retroactive sick leave is listed as a limitation/future idea. |
| Q5 | How much leave do employees get? | 20 working days of annual leave per employee (seeded), a single balance for this demo. | One clear number both roles can verify; per-year accrual is a future idea. |
| Q6 | Do pending requests count against the balance? | Yes — available = allowance − approved − pending (annual leave only). Sick and unpaid do not use the annual balance. | Prevents stacking pending requests beyond the allowance; re-checked at approval time too. |
| Q7 | Can a request change after a decision? | No. Decisions are final. A pending request can be cancelled by the employee; decided ones cannot. | Keeps the audit trail simple and avoids silent edits. |
| Q8 | Is a note required? | Rejection requires a note; approval note is optional; the employee sees the note. | A bare rejection gives no feedback; the brief asks both roles to understand outcomes. |
| Q9 | How does sign-in work? | Email + password (bcrypt), server-side sessions stored in PostgreSQL, httpOnly cookie. | Real authentication — an identity picker is not a substitute. Sessions survive restarts. |
| Q10 | Where are roles enforced? | On the server for every endpoint (401 / 403 / 404). The UI only hides what a role cannot use. | Hiding a button is not security. |
| Q11 | What is "today"? | Dates are plain calendar dates (YYYY-MM-DD). The server runs in UTC and compares the start date with the UTC date. | Avoids timezone drift in stored dates and weekday math. |
| Q12 | What is out of scope? | Email notifications, password reset, self-registration, per-year accrual, half-days, mobile-specific layout, deployment. | Prioritised the core workflow, rules and QA over breadth. |

## 4. Proposed rules

- **R1 Auth:** all data endpoints require a signed-in session; login failures are generic.
- **R2 Roles:** employees read/create/cancel only their own requests; managers read all requests, decide
  pending ones, and never their own.
- **R3 Validation:** leave type ∈ annual/sick/unpaid; valid YYYY-MM-DD dates; end ≥ start; start ≥ today;
  at least one working day; reason ≤ 500 chars; rejection note required and comment ≤ 500 chars.
- **R4 Overlap:** a new request cannot overlap the same employee's pending or approved request.
- **R5 Balance:** annual request needs workingDays ≤ allowance − approved − pending at creation;
  approval re-checks approved + request ≤ allowance inside a transaction with row locks.
- **R6 State machine:** pending → approved | rejected | cancelled. Anything else is 409.
- **R7 Persistence:** PostgreSQL only; migrations and an idempotent seed run on startup; normal
  restarts keep all data. Destructive reset is documented separately.

## 5. Priorities

**P0 — core outcome:** auth, roles, create request, manager approve + reject with note, persisted
outcome, `docker compose up --build` works on a clean checkout.

**P0 — rules and authorization:** enforced server-side and covered by automated tests.

**P1 — coherent UI:** purple/green/white theme, loading/empty/error/success states, manager queue,
team overview, cancel pending.

**P1 — QA and evidence:** executed scenarios, screenshots/API transcripts, defects found and fixed.

**P2 — parked:** email notifications, per-year accrual, manager requesting leave, self-registration,
retroactive sick leave, half-days.

## 6. Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Docker setup fails on a reviewer's machine | Root compose.yaml with healthchecks and working defaults; no .env required; clean-checkout test from a fresh clone |
| Data lost or duplicated on restart | Named volume; idempotent migrations and seed; persistence tested with a backend restart |
| Employee sees another employee's data | Server-side scoping, 404 for other people's requests, automated + manual QA |
| Double decision or allowance race | Row locks inside transactions on create, cancel and decide |
| Timezone/date bugs | DATE columns, serialized as YYYY-MM-DD strings, weekday math done in UTC |
| Scope creep | P0/P1 list above; everything else recorded on the task board as an idea |

## 7. Verification plan

- Automated API integration tests (`node --test`) inside the backend container against a freshly
  seeded database: auth, roles, validation, overlap, balance, approve/reject/cancel, re-decision, logout.
- Manual QA table in README across employee, manager and negative paths, exercised in the real UI
  (screenshots) plus direct API checks.
- Restart test: `docker compose restart backend` → sessions and data still present.
- Clean-checkout test: clone the repo into a temp folder, follow the README verbatim, confirm health.
- Inspection: `docker compose ps`, container logs.

## 8. Delivery steps

1. Planning docs (this file, decision log, task board) committed before code. — commit 1
2. Repo scaffold, Docker Compose, env example, migration + seed. — commit 2
3. Auth backend + login UI. — commit 3
4. Employee workflow backend + employee dashboard. — commit 4
5. Branch `feature/manager-review-flow`: manager decision API + review UI + team overview + tests.
   PR #1 description, self-review, merge. — commits 5–8 + merge
6. QA run, fixes, README, evidence, clean-checkout verification. — final commits

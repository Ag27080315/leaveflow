# LeaveFlow — leave management demo for Grubbs Co.

A small full-stack leave-management product: an employee requests time off, a manager approves or rejects it with a note, and both roles can come back later and see the saved outcome. Everything is stored in PostgreSQL, so it survives restarts, refreshes and new sign-ins.

| Employee dashboard | Manager review queue |
|---|---|
| ![Employee dashboard](docs/evidence/screenshots/02-employee-dashboard.png) | ![Manager dashboard](docs/evidence/screenshots/06-manager-dashboard.png) |

More screenshots (login, form states, errors, post-decision views) are in [`docs/evidence/screenshots/`](docs/evidence/screenshots).

---

## 1. What it does

**Core outcome (works end to end):**

1. An employee (Agylen or Nizam) signs in with email + password and sees their annual-leave balance (allowance, used, pending approval, available now).
2. They pick a leave type, start/end dates and an optional reason; the form shows the working-day count live (Mon–Fri, weekends excluded) and blocks invalid input before sending.
3. The request is saved as **Pending** and reserves annual-leave balance while it waits.
4. The manager (Maeva) signs in, sees the **Review queue**, and approves (note optional) or rejects (**note required**).
5. The employee signs in again or refreshes and sees **Approved / Rejected** together with the manager's note, name and time.
6. Everything is in PostgreSQL — closing the browser, restarting a container or coming back tomorrow changes nothing.

**Also included:** cancel a pending request as the employee; a manager team overview with used/pending bars; an "All requests" table with status filters; seeded sample history; loading, empty, error and success states; keyboard-accessible native controls with visible focus outlines.

**Roles**

| Role | Can do | Cannot do |
|---|---|---|
| Employee | Sign in, view own balance and own requests, create requests, cancel own **pending** requests | See or cancel another employee's request (404), decide anything, open manager endpoints (403) |
| Manager | Sign in, see every request, approve/reject pending requests, view the team overview | Submit or cancel requests (403), change a decided request (409), decide their own request (403) |

---

## 2. Demo accounts (synthetic)

Created automatically by the seed on first start. All three share the password **`DemoPass123!`** (change it with `SEED_PASSWORD` before starting if you like; the login screen's quick-fill buttons use the default password). Addresses use the reserved `.test` domain and all names/data are synthetic.

| Name | Email | Role | Annual allowance |
|---|---|---|---|
| Agylen | `agylen@grubbs.test` | Employee | 20 working days |
| Nizam | `nizam@grubbs.test` | Employee | 20 working days |
| Maeva | `maeva@grubbs.test` | Manager | — |

Sign-in is real authentication (bcrypt password hashes, server-side sessions in PostgreSQL, httpOnly cookie). There is no "pick a user" identity switcher. The login screen does show three one-click **quick-fill** buttons for the synthetic demo accounts (they only fill the email/password fields — you still submit the form through `POST /api/auth/login`).

---

## 3. Setup guide (from a clean checkout)

**Prerequisites:** Docker Desktop (or Docker Engine) with Compose v2 (`docker compose version`). Nothing else — Node, npm and PostgreSQL all run inside containers.

```bash
git clone <your-repo-url> leaveflow
cd leaveflow
./scripts/start.sh
```

`./scripts/start.sh` runs `docker compose up -d --build --wait`, which builds the images, starts the three services (db → backend → frontend in dependency order), waits for every healthcheck to pass, and prints the URLs and demo credentials. The equivalent plain command, if you prefer:

```bash
docker compose up -d --build --wait
```

| Where | URL |
|---|---|
| Web app | http://localhost:3000 |
| API health | http://localhost:4000/api/health |
| API base | http://localhost:4000/api |

No `.env` file is needed: `compose.yaml` falls back to safe local defaults. Copy `.env.example` to `.env` only if you want to change ports, credentials or session lifetime.

**What happens on first start**

1. `db` (postgres:16-alpine) starts and becomes healthy (`pg_isready`), storing its data in the named volume `leaveflow_db_data`.
2. `backend` (node:22-alpine) starts only after the database is healthy. Its start command is
   `node src/migrate.js && node src/seed.js && node src/server.js` — migrations are applied, seed data is inserted, then the API listens on port 4000.
3. `frontend` (React build served by nginx:1.27-alpine) starts once the API is healthy and proxies `/api/*` to the backend container, so the browser only talks to `http://localhost:3000` (same-origin cookies, no CORS setup).

### Everyday commands

| What | Command |
|---|---|
| Start / rebuild and wait until healthy | `./scripts/start.sh` |
| Check container status + health | `docker compose ps` |
| Follow API logs | `docker compose logs -f backend` |
| Stop containers, **keep all data** | `docker compose down` |
| Restart services, **keep all data** | `docker compose restart` (or `docker compose restart backend`) |
| Run automated API tests | `./scripts/reset-db.sh && docker compose exec backend npm test` |
| Run browser QA (Playwright container) + save screenshots | see [QA record §8](#8-qa-record) |
| **Destructive reset** — wipe all data, re-migrate, re-seed | `./scripts/reset-db.sh` |

### ⚠️ Destructive reset (separate from normal use)

`./scripts/reset-db.sh` runs `docker compose down -v --remove-orphans` first. **`-v` deletes the `leaveflow_db_data` volume: every user-created request, decision and session is permanently lost**, then the stack is rebuilt from scratch with only the seed data. You should *never* need it for a normal restart — use `docker compose restart` or `docker compose down` for that (data is preserved). The automated API tests assume the freshly seeded state, so run the reset before them.

### Clean-checkout verification

Performed from a fresh `git clone` into an empty temporary directory, following this README verbatim (`./scripts/start.sh`, then health + login checks). Transcript: [`docs/evidence/clean-checkout-2026-12-22.txt`](docs/evidence/clean-checkout-2026-12-22.txt).

---

## 4. Migrations and sample data

- **Migrations** live in `backend/migrations/` as plain SQL files (`001_init.sql`), applied in filename order and recorded in the `schema_migrations` table, so they run once and are safe on every start. To add a change, add `002_*.sql` and restart the backend.
- **Seed** (`backend/src/seed.js`) runs on every start and is idempotent: users are inserted with `ON CONFLICT (email) DO NOTHING`; the four sample requests are only inserted when `leave_requests` is empty, so restarts never duplicate data.

Seeded sample requests (give both roles visible history on first sign-in):

| Employee | Type | Dates | Days | Status | Reason | Decision note |
|---|---|---|---|---|---|---|
| Agylen | annual | 2026-01-12 → 2026-01-16 | 5 | Approved | Family visit back home. | Approved — enjoy your time off. |
| Nizam | sick | 2026-02-03 → 2026-02-03 | 1 | Rejected | Flu, unable to work. | Please add your medical note reference and resubmit. |
| Agylen | annual | 2027-02-02 → 2027-02-04 | 3 | Pending | Winter short break. | — |
| Nizam | annual | 2027-01-05 → 2027-01-07 | 3 | Pending | Cousin's wedding. | — |

So on a fresh database: Agylen has 5 used, 3 pending, 12 available; Nizam has 0 used, 3 pending, 17 available; Maeva's queue has 2 pending requests.

---

## 5. Architecture and stack choices

```
 Browser (http://localhost:3000)
    │  HTML/CSS/JS + fetch('/api/…')   (same-origin, httpOnly cookie)
    ▼
 frontend container ── nginx:1.27-alpine
    │  serves the built React app, proxies /api/* → http://backend:4000
    ▼
 backend container ── node:22-alpine + Express 4
    │  JSON API, session auth, business rules, SQL via pg
    ▼
 db container ── postgres:16-alpine  (named volume: db_data)
```

| Piece | Choice | Why |
|---|---|---|
| Frontend | React 18 + Vite 5, hand-written CSS design system, served by nginx | Fast static bundle, small dependency tree (`react`, `react-dom`), no UI kit needed; one origin for reviewers |
| Backend | Node 22 + Express 4 + `pg` | Same language as the frontend; explicit, easy-to-review route code; no ORM magic |
| Database | PostgreSQL 16 | Relational data with real constraints (`CHECK`, `UNIQUE`, `FOREIGN KEY`) and row locks for balance checks |
| Auth | `bcryptjs` hashes + server-side sessions in PostgreSQL + httpOnly SameSite=Lax cookie (`lm_session`, 24h TTL) | Sessions can be revoked on logout, survive API restarts, and cannot be read by page scripts |
| Tests | `node:test` + built-in `fetch` (integration, inside the backend container); Playwright only as an external QA tool | The API suite adds zero dependencies and hits the real HTTP API + PostgreSQL |
| Orchestration | Root `compose.yaml` with three services, healthchecks and a named volume | `docker compose up --build` is the only command a reviewer needs |

PHP was ruled out by the brief; Next.js and Django were optional extras, not required, and a clear SPA + JSON API split shows the frontend/backend boundary more directly. Full reasoning for every choice is in [`docs/decision-log.md`](docs/decision-log.md).

### Repository layout

```
.
├── compose.yaml                  # db + backend + frontend, healthchecks, named volume
├── .env.example                  # optional overrides (safe defaults live in compose.yaml)
├── scripts/
│   ├── start.sh                  # build + start + wait until healthy, print URLs/credentials
│   ├── reset-db.sh               # DESTRUCTIVE: down -v + fresh start
│   └── qa-ui.mjs                 # Playwright browser QA script (run from the Playwright container)
├── backend/
│   ├── Dockerfile                # node:22-alpine
│   ├── package.json              # start / migrate / seed / test scripts
│   ├── migrations/001_init.sql   # users, leave_requests, sessions
│   ├── src/
│   │   ├── server.js             # http listen + graceful shutdown
│   │   ├── app.js                # all routes, validation, business rules, error handler
│   │   ├── auth.js               # session create/verify/destroy, requireAuth, requireRole
│   │   ├── dates.js              # YYYY-MM-DD validation + working-day counting
│   │   ├── db.js                 # pg pool, transaction helper, DATE as string
│   │   ├── migrate.js / seed.js  # idempotent startup jobs
│   │   ├── config.js / errors.js
│   └── test/api.test.js          # 19 integration tests (node:test)
├── frontend/
│   ├── Dockerfile                # multi-stage: vite build → nginx:1.27-alpine
│   ├── nginx.conf                # SPA fallback + /api proxy (re-resolves backend via Docker DNS)
│   ├── public/logo.svg, favicon.svg
│   └── src/
│       ├── App.jsx               # boot (me), loading / offline / login / role-based view
│       ├── api.js, dates.js, styles.css, main.jsx
│       └── components/           # LoginPage, AppHeader, EmployeeView, ManagerView, StatCard, StatusPill
└── docs/
    ├── plan.md                   # written before coding: journeys, Q1–Q12, rules R1–R7, priorities, risks
    ├── decision-log.md           # D1–D12
    ├── tasks.md                  # task board T1–T14 with history, defects, ideas
    ├── pull-requests/PR-001.md   # PR description, validation evidence, self-review
    └── evidence/                 # transcripts + 12 screenshots
```

### Data model

- **users** — `id`, `name`, `email` (unique), `password_hash`, `role` (`employee` | `manager`), `annual_allowance_days` (default 20), `created_at`.
- **leave_requests** — `id`, `user_id` → users, `leave_type` (`annual` | `sick` | `unpaid`), `start_date`, `end_date` (DATE, `end_date >= start_date`), `working_days` (CHECK > 0), `reason`, `status` (`pending` | `approved` | `rejected` | `cancelled`, default `pending`), `decision_comment`, `decided_by` → users, `decided_at`, `created_at`, `updated_at`. Indexes on `user_id` and `status`.
- **sessions** — `token_hash` (SHA-256 of the cookie token, primary key), `user_id` → users, `created_at`, `expires_at`. The raw token only exists in the httpOnly cookie.

### API reference

All request/response bodies are JSON. Errors always have the shape `{ "error": { "code": "…", "message": "…" } }`, and messages are written so the UI can display them directly.

| Method & path | Access | Notes |
|---|---|---|
| `GET /api/health` | public | `{ status: "ok", database: "up", time }`; 503 if the database is unreachable |
| `POST /api/auth/login` | public | `{ email, password }` → `{ user }` + sets `lm_session` cookie. Wrong email and wrong password give the same `401 INVALID_CREDENTIALS` message |
| `POST /api/auth/logout` | signed in | Deletes the session row and clears the cookie; replaying the old cookie afterwards → `401` |
| `GET /api/auth/me` | signed in | Returns the current user (used on page load) |
| `GET /api/me/summary` | employee | `{ allowanceDays, usedDays, pendingDays, availableDays }` for **annual** leave |
| `GET /api/leave-requests` | signed in | Employees: own requests only (scoped in SQL). Managers: all requests. Newest first |
| `POST /api/leave-requests` | employee | `{ leaveType, startDate, endDate, reason? }` → `201 { request }`. Rules R3–R5 below |
| `POST /api/leave-requests/:id/cancel` | employee (own only) | Pending → cancelled. Someone else's request → `404`; already decided → `409 NOT_PENDING` |
| `POST /api/leave-requests/:id/decision` | manager | `{ decision: "approved" \| "rejected", comment? }` → `{ request }`. Reject needs a note; decisions are final; approval of annual leave re-checks the balance |
| `GET /api/team` | manager | Employees with `allowanceDays`, `usedDays`, `pendingDays`, `availableDays` |

**Error codes:** `400 VALIDATION` · `400 COMMENT_REQUIRED` · `400 INVALID_JSON` · `401 UNAUTHENTICATED` / `INVALID_CREDENTIALS` · `403 FORBIDDEN` · `404 NOT_FOUND` · `409 OVERLAP` / `INSUFFICIENT_ALLOWANCE` / `NOT_PENDING` / `ALREADY_DECIDED` · `413 PAYLOAD_TOO_LARGE` · `500 INTERNAL` · `503 DB_UNAVAILABLE`.

Example API checks (after `./scripts/start.sh`):

```bash
curl -s http://localhost:4000/api/health
curl -s -c /tmp/lf.jar -H 'Content-Type: application/json' \
  -d '{"email":"agylen@grubbs.test","password":"DemoPass123!"}' \
  http://localhost:4000/api/auth/login
curl -s -b /tmp/lf.jar http://localhost:4000/api/me/summary
```

---

## 6. Rules, assumptions and scope

The full plan (journeys, edge paths, assumptions Q1–Q12, rules R1–R7, priorities, risks) was written **before coding** and is in [`docs/plan.md`](docs/plan.md). In short:

- **R1 Auth** — every data endpoint requires a signed-in session; login failures are generic.
- **R2 Roles** — employees read/create/cancel only their own requests; managers read all and decide pending ones; nobody can decide their own request.
- **R3 Validation** — leave type ∈ annual/sick/unpaid; valid `YYYY-MM-DD`; end ≥ start; start ≥ today (UTC); at least one working day; reason ≤ 500 chars; rejection note required; comment ≤ 500 chars.
- **R4 Overlap** — a new request cannot overlap the same employee's pending or approved request (409).
- **R5 Balance** — 20-day annual allowance per employee; an annual request needs `workingDays ≤ allowance − approved − pending` at creation; approval re-checks `approved + request ≤ allowance` inside a transaction with `FOR UPDATE` row locks on the request and the employee row. Sick and unpaid leave never touch the annual balance.
- **R6 State machine** — `pending → approved | rejected | cancelled`. Any other transition is 409. Decisions are final.
- **R7 Persistence** — PostgreSQL only (no browser storage, no in-memory data); migrations + idempotent seed at startup; restarts keep all data; destructive reset is documented separately.

Key assumptions (full list with reasons in `docs/plan.md` §3): managers review only and do not submit requests (Q2); days are working days Mon–Fri (Q3); requests cannot start in the past — retroactive sick leave is parked as an idea (Q4); one 20-day annual balance, pending requests reserve it (Q5–Q6); rejection note is required, approval note optional, both visible to the employee (Q8); "today" is the UTC date (Q11).

**Out of scope / limitations:** email or in-app notifications, password reset/self-registration, per-year accrual/carry-over, half-days, retroactive sick leave, manager-initiated requests, CSV export, login rate limiting, and HTTPS. The layout was built and tested for desktop (1440×900 screenshots; the CSS has responsive breakpoints but a phone-specific pass was not part of QA). Dates are compared in UTC, so near midnight a user in another timezone could see "today" differ by one day. See §9 for more.

---

## 7. Decision log, task board and pull request

- **Decision log:** [`docs/decision-log.md`](docs/decision-log.md) — 12 entries, each with rationale, user impact and how it was verified. Highlights: D1 stack; D2 server-side sessions in Postgres (not JWT/localStorage); D3 404 instead of 403 for another employee's request; D5 row-locked balance checks; D7 nginx same-origin proxy; D8 startup migrations + idempotent seed; D9 custom SVG logo and hand-written CSS instead of a watermarked stock image; D10 error contract; D11 nginx re-resolves the API container via Docker DNS (a bug found by the restart test); D12 testing tools.
- **Task board:** [`docs/tasks.md`](docs/tasks.md) — T1–T14 with status history (planned → in progress → done, with approximate times), a defect log (DEF-01…DEF-03), and an ideas list where each item is marked **[DONE]** (implemented during delivery) or **[IDEA]** (deliberately not built).
- **Branch + pull request:** work on the manager flow was done on `feature/manager-review-flow`, reviewed, documented and merged with `--no-ff`. The PR record — description, API changes, validation evidence, self-review checklist and merge note — is [`docs/pull-requests/PR-001.md`](docs/pull-requests/PR-001.md). The merge commit is visible in `git log --graph`.

Incremental commit history on `main` (oldest → newest):

```
docs: initial plan, assumptions and task board
chore: docker compose stack, schema migration and idempotent seed
feat(auth): session auth API and login screen
feat(employee): request leave, view balance and cancel pending requests
Merge pull request #1 from feature/manager-review-flow — manager review queue, decisions and team overview
  ├─ feat(manager): review queue API with decision rules and team overview
  ├─ feat(manager): review queue UI with decision notes and team overview
  ├─ test(api): integration suite for auth, roles, balances and decisions
  ├─ fix(web): re-resolve the API container through Docker DNS
  ├─ test(qa): save API test output, browser QA transcript, screenshots and persistence check
  └─ docs: PR #1 description, decision log D11-D12 and task board history
docs: README with setup guide, QA record and effort/AI disclosure
```

---

## 8. QA record

**Environment:** Docker Desktop 29.10.2 / Docker Compose v5.8.1 on macOS (Apple silicon); app at `http://localhost:3000`; API integration suite run inside the backend container; browser checks run in headless Chromium 131 via `mcr.microsoft.com/playwright:v1.49.1-noble` at 1440×900. All three runs below were executed on **2026-12-22** against a freshly reset database (`./scripts/reset-db.sh`).

**How to reproduce**

```bash
# 1) API integration tests (19)
./scripts/reset-db.sh
docker compose exec backend npm test

# 2) Browser QA (20 checks, saves the 12 screenshots) — uses the Playwright container, not a project dependency
./scripts/reset-db.sh
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$PWD/docs/evidence/screenshots":/evidence -v "$PWD/scripts":/src:ro \
  -e APP_URL=http://host.docker.internal:3000 -e OUT_DIR=/evidence \
  mcr.microsoft.com/playwright:v1.49.1-noble \
  sh -c "mkdir -p /work && cp /src/qa-ui.mjs /work/ && cd /work && npm install --no-save playwright@1.49.1 && node qa-ui.mjs" \
  | tee docs/evidence/ui-qa-transcript-2026-12-22.txt

# 3) Leave the demo in its clean seeded state
./scripts/reset-db.sh
```

### 8.1 API integration tests — 19 / 19 pass

Transcript: [`docs/evidence/automated-tests-2026-12-22.txt`](docs/evidence/automated-tests-2026-12-22.txt). Each test makes real HTTP calls with cookie jars against the running API and PostgreSQL (test data is generated relative to today so it stays in the future).

| # | Scenario / preconditions | Steps / test data | Expected | Actual | Result |
|---|---|---|---|---|---|
| A-01 | Health | `GET /api/health` | 200, database up | `status: ok`, database `up` | PASS |
| A-02 | Signed-out access | `GET /api/auth/me`, `GET /api/leave-requests`, `GET /api/me/summary` with no cookie | 401 on all | 401 `UNAUTHENTICATED` on all | PASS |
| A-03 | Bad credentials | Login with wrong password, then unknown email | Same generic 401 message for both | `Incorrect email or password.` identically | PASS |
| A-04 | Seeded sign-ins | Login as Agylen, Nizam, Maeva; `GET /api/auth/me` each | 200, correct role | employees/manager returned correctly | PASS |
| A-05 | Server-side role separation | Employee → `GET /api/team`, employee → `POST …/decision`, manager → `POST /api/leave-requests`, manager → `GET /api/me/summary` | 403 on all | 403 `FORBIDDEN` on all | PASS |
| A-06 | Input validation | End < start; bad format; impossible date `2026-02-30`; past start; weekend-only range; bad type; 501-char reason | 400 `VALIDATION` each | 400 `VALIDATION` each | PASS |
| A-07 | Create request | Agylen creates annual 5-day Mon–Fri request, future dates | 201, status pending, 5 days; summary pending/available move by 5 | 201 pending, 5 days, balance updated | PASS |
| A-08 | Overlap | Identical dates, partial overlap, date inside an existing pending/approved request | 409 `OVERLAP` each | 409 `OVERLAP` each | PASS |
| A-09 | Other employee's request | Nizam lists requests (no Agylen rows), Nizam cancels Agylen's request | Not listed; 404 on cancel | Not listed; 404 `NOT_FOUND` | PASS |
| A-10 | Cancel own pending | Employee cancels own pending request, then cancels again | First 200 `cancelled` + balance released; second 409 `NOT_PENDING` | cancelled, summary restored; second attempt 409 | PASS |
| A-11 | Manager visibility + team | Maeva lists requests; `GET /api/team` | Sees every employee's requests; team rows with allowance/used/pending/available | All visible (Agylen pendingDays 8 after A-07); 2 employees | PASS |
| A-12 | Reject needs note | Reject with empty/whitespace note, then with a note; Nizam lists own requests | 400 `COMMENT_REQUIRED`; then rejected with note, usedDays stays 0; employee sees note | 400 then 200; Nizam sees rejection + note | PASS |
| A-13 | Decisions are final | Manager re-decides an approved request; employee cancels a decided request | 409 `ALREADY_DECIDED`; 409 `NOT_PENDING` | 409 on both | PASS |
| A-14 | Approve with note | Manager approves pending annual request with note | 200 approved, note saved, usedDays increases, availableDays decreases | Approved; decisionComment saved; balance moved | PASS |
| A-15 | Over-balance creation | Annual request larger than available; then an unpaid request on the same dates | 409 `INSUFFICIENT_ALLOWANCE`; unpaid creation allowed (201) | 409 then 201 | PASS |
| A-16 | Approval re-check | Test lowers Agylen's allowance in the DB so approving a pending 4-day request would exceed it; manager approves; allowance restored; manager approves again with empty note | 409 `INSUFFICIENT_ALLOWANCE`; later approval succeeds with `decisionComment: null` | 409, then 200 with null comment | PASS |
| A-17 | Sick/unpaid isolation | Approve a sick request and an unpaid request | 200 each; annual balance unchanged | Balance unchanged | PASS |
| A-18 | Bad input / unknown routes | Unknown request id, non-numeric id, malformed JSON body, unknown `/api/...` path | 404, 404, 400 `INVALID_JSON`, 404 | 404, 404, 400, 404 | PASS |
| A-19 | Logout invalidates session | Login, capture cookie, logout, replay old cookie on `/api/auth/me` | Logout 200; replay 401 | 200 then 401 | PASS |

### 8.2 Browser QA (headless Chromium) — 20 / 20 pass

Transcript: [`docs/evidence/ui-qa-transcript-2026-12-22.txt`](docs/evidence/ui-qa-transcript-2026-12-22.txt). Screenshots: `docs/evidence/screenshots/01…12`. Each row is one check in `scripts/qa-ui.mjs`; "actual" is copied from the transcript.

| # | Scenario / preconditions | Steps / test data | Expected | Actual | Result |
|---|---|---|---|---|---|
| UI-01 | Login screen renders (signed out) | Open `http://localhost:3000` | Branded login with hero heading | "Time off, without the back-and-forth." — [01](docs/evidence/screenshots/01-login.png) | PASS |
| UI-02 | Wrong password | `agylen@grubbs.test` / `wrong-password` | Generic error banner | "Incorrect email or password." | PASS |
| UI-03 | Employee sign-in | Quick-fill Agylen, submit | Employee dashboard with balance cards + seeded requests | Visible — [02](docs/evidence/screenshots/02-employee-dashboard.png) | PASS |
| UI-04 | Live working-day hint | Type annual, 2027-03-01 → 2027-03-05 | "5 working days will be requested." | Same — [03](docs/evidence/screenshots/03-employee-form-filled.png) | PASS |
| UI-05 | Submit request | Reason "Spring break with family", submit | Success banner mentioning 5 working days; row appears as Pending | "Request submitted for 1 Mar – 5 Mar 2027 (5 working days)…" | PASS |
| UI-06 | Balance reserves pending days | Check "Pending approval" card after submit | 8 days (3 seeded + 5 new) | 8 days — [04](docs/evidence/screenshots/04-employee-request-submitted.png) | PASS |
| UI-07 | Overlap rejected | Submit 2027-03-03 → 2027-03-04 (inside the new request) | API error mentioning overlap shown in the form | "These dates overlap an existing pending request (2027-03-01 to 2027-03-05)." — [05](docs/evidence/screenshots/05-employee-overlap-error.png) | PASS |
| UI-08 | Weekend-only flagged live | Dates 2027-03-06 → 2027-03-07 (Sat–Sun) | Hint: no working days | "These dates contain no working days (Monday–Friday)." | PASS |
| UI-09 | Weekend-only submit blocked | Click Submit with weekend-only dates | Form error asks for at least one working day | "Pick a date range with at least one working day (Monday–Friday)." | PASS |
| UI-10 | Manager sees review queue | Sign out, quick-fill Maeva, sign in | 3 pending cards (2 seeded + 1 new) | 3 | PASS |
| UI-11 | Team overview | Same screen | 2 employee cards | 2 — [06](docs/evidence/screenshots/06-manager-dashboard.png) | PASS |
| UI-12 | Reject without a note blocked | Click Reject on Agylen's new card with empty note | Inline message asking for a reason | "Add a short reason before rejecting — the employee will see it." — [07](docs/evidence/screenshots/07-manager-reject-requires-note.png) | PASS |
| UI-13 | Reject with note | Note "Launch week — please pick the following week instead.", Reject | Success banner names Agylen + dates; card leaves queue | "Rejected Agylen's annual leave for 1 Mar – 5 Mar 2027 (5 working days)…" — [08](docs/evidence/screenshots/08-manager-after-reject.png) | PASS |
| UI-14 | Approve with note | On Nizam's "Cousin's wedding." card add "Approved — enjoy the wedding!" and Approve | Banner says Approved Nizam; queue shrinks to 1 | Banner shown, 1 card left — [09](docs/evidence/screenshots/09-manager-after-approve.png) | PASS |
| UI-15 | Status filter | Click "Approved" filter pill | 2 rows (seeded + Nizam's) | 2 rows — [10](docs/evidence/screenshots/10-manager-filter-approved.png) | PASS |
| UI-16 | Employee sees saved rejection + note | Sign out, sign in as Agylen | Agylen's row: Rejected + manager note + Maeva + time | "Rejected … Launch week — please pick the following week instead." — [11](docs/evidence/screenshots/11-employee-sees-rejection-note.png) | PASS |
| UI-17 | Balance released after rejection | Agylen's "Pending approval" card | Back to 3 days (seeded only) | 3 days | PASS |
| UI-18 | Employee sees saved approval + note | Sign out, sign in as Nizam | Row: Approved + "enjoy the wedding" note | Approved + note visible — [12](docs/evidence/screenshots/12-employee-nizam-approved.png) | PASS |
| UI-19 | Session survives reload | Reload page as Nizam | Still signed in (dashboard shown) | Visible | PASS |
| UI-20 | No uncaught JS / page errors | Whole run | 0 JS/page errors | 0 JS/page errors (3 expected network console lines for the intentional 401/409 responses, listed in the transcript) | PASS |

### 8.3 Persistence across restart — PASS

Transcript: [`docs/evidence/persistence-check-2026-12-22.txt`](docs/evidence/persistence-check-2026-12-22.txt).

| Scenario | Steps / test data | Expected | Actual | Result |
|---|---|---|---|---|
| Data + session survive a backend and database restart | Reset → sign in as Agylen through `:3000` → create annual request 2027-02-08 → 2027-02-10 ("Persistence check request.") → note summary `{used 5, pending 6, available 9}` → `docker compose restart backend db` → wait for health → reuse **same cookie** on `/api/auth/me`, `/api/me/summary`, `/api/leave-requests` | Same cookie still valid; request and balance unchanged; volume `leaveflow_db_data` present | `/api/auth/me` 200 (Agylen / employee); summary identical; request id 5 still pending with same dates; `leaveflow_db_data` mounted | PASS (after fixing DEF-03 below) |

### 8.4 Clean-checkout verification — PASS

Transcript: [`docs/evidence/clean-checkout-2026-12-22.txt`](docs/evidence/clean-checkout-2026-12-22.txt). Fresh `git clone` of `main` into an empty temp directory on the same machine, then exactly the steps in §3: `./scripts/start.sh` (build from scratch, all three healthchecks healthy), `curl /api/health`, `curl /` (200, app HTML), login through the proxy as Maeva (200, manager). The temporary clone and its volumes were removed afterwards.

---

## 9. Defects, fixes and retests

| ID | Found during | What happened | Fix | Retest |
|---|---|---|---|---|
| DEF-01 | First manual run | `scripts/reset-db.sh` initially contained the non-destructive start logic and `scripts/start.sh` did not exist, so the reset path couldn't wipe the volume | Added `scripts/start.sh` (`up -d --build --wait`) and rewrote `reset-db.sh` to run `docker compose down -v --remove-orphans` then `start.sh` | Ran reset from a running and a stopped stack — both end healthy with the seeded state |
| DEF-02 | First `docker compose exec backend npm test` | `node --test test/` failed on Node 22 with `Cannot find module '/app/test'` | Test script changed to `node --test test/*.test.js`, image rebuilt | `npm test` → 19 / 19 pass (A-01…A-19) |
| DEF-03 | Restart persistence check (T12) | After `docker compose restart backend db`, `/api/auth/me` through `http://localhost:3000` returned **502**: nginx caches the upstream IP from `proxy_pass http://backend:4000` at startup, and the restarted container got a new IP | `frontend/nginx.conf`: `resolver 127.0.0.11 valid=10s ipv6=off;` + `set $backend_upstream http://backend:4000; proxy_pass $backend_upstream;` (decision D11) | Rebuilt web image, re-ran the persistence check → 200 with the same cookie and intact data (§8.3); browser QA re-run 20/20 |
| DEF-04 | First browser QA run | Check UI-20 (console errors) failed only because Chromium logs `Failed to load resource … 401/409` for the intentional wrong-password / overlap checks | QA script now separates browser network log lines (listed in the transcript for transparency) from uncaught JS/page errors, which still fail the run | Re-ran on a fresh DB → 20 / 20 pass, 0 JS/page errors |

No open defects are known against the rules in §6.

---

## 10. Effort and AI

Recorded as the brief asks (approximate time, tools, their contribution and my checks). AI use was allowed in the brief; this is an honest record.

- **Approximate effort:** one working day, **2026-12-22**, roughly **2 hours of hands-on time** from the first planning commit to the clean-checkout verification — `[adjust this number to your own estimate before submitting]`.
- **Tools used:** Docker Desktop 29.10.2 + Docker Compose v5.8.1; Node 22, Express 4, PostgreSQL 16, React 18 + Vite 5 inside containers; `node:test` + `fetch` for the API integration suite; the official Playwright container (`mcr.microsoft.com/playwright:v1.49.1-noble`) for the headless-Chromium QA script; **AI coding assistant: Qoder**, used as a coding assistant throughout.
- **What the AI assistant contributed:** first drafts of the repository scaffold, the Express routes, React components and CSS, the SQL migration and seed, the 19 API tests, the Playwright QA script and drafts of the docs (plan, decision log, task board, PR description, this README) — all produced under my direction from the plan and answers I gave it.
- **What I decided and did myself:** the product decisions and rules (Q1–Q12, R1–R7), the stack choice and visual direction (purple/green/white, custom SVG logo), review and adjustment of every file, running the stack, and the QA passes below.
- **Checks I ran:** `./scripts/start.sh` and `./scripts/reset-db.sh` (multiple times, from stopped and running states); `docker compose ps` / logs to watch healthchecks; `docker compose exec backend npm test` → 19/19; the browser QA script → 20/20 with 12 screenshots reviewed by eye; the restart persistence check (which exposed DEF-03, fixed and re-verified); the clean-checkout clone test. Evidence for each is in `docs/evidence/`.
- **Time by area (rough):** planning + docs 20%, backend (API, auth, rules, migration) 25%, frontend (components, styles, states) 25%, tests + QA + defect fixes 20%, README + clean-checkout verification 10%.

---

## 11. Next ideas

Parked deliberately (see `docs/tasks.md` → "Remaining ideas"):

- Email or in-app notifications when a manager decides a request.
- Per-year allowance accrual, carry-over and pro-rating for new joiners.
- Manager can also request leave (dual employee/manager role).
- Self-registration or an admin screen to manage users.
- Retroactive sick leave with a medical-note reference/upload.
- Half-day requests and a calendar view of the team's leave.
- Password reset, login rate limiting, account lockout.
- CSV export of the requests table.

Already slipped in during delivery (marked `[DONE]` on the board): rejection note required and shown to the employee, cancel pending request, pending days reserve annual balance, manager team overview bars, login quick-fill for demo accounts, custom SVG logo.

---

## 12. Assets and notes

- **Logo:** the initial idea was a "workplace leave approval" mark found through Google Images, but the only preview available was a watermarked stock image that cannot be reused, so I drew an original SVG mark instead (`frontend/public/logo.svg`, `frontend/public/favicon.svg` — a purple-to-green rounded tile with a calendar and green check) in the app's palette. No third-party images, fonts or UI kits are loaded; the page makes no external requests.
- **Palette:** deep purple `#5B21B6` / mid purple `#7C3AED` with green `#059669` accents on white/lavender surfaces (`frontend/src/styles.css`).
- **No real data or secrets:** all users, emails (`.test` domain), reasons and dates are synthetic; the demo password is documented on purpose; `.env` is git-ignored and `compose.yaml` ships safe local defaults only.

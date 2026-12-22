# Task board — LeaveFlow

Single-day delivery, 2026-12-22 (times are local, UTC+4). Updated as work moved: planned → in progress → done.
The git history shows when each change landed; commits are referenced where useful.

## Tasks

| ID | Task | Outcome / completion check | Depends on | Status | History |
|----|------|----------------------------|------------|--------|---------|
| T1 | Plan and assumptions | `docs/plan.md` + decision log committed before any code: journeys, open questions, rules, priorities, risks, verification | — | Done | 11:40 Planned → 11:45 In progress → 11:50 Done (`822b9c1`) |
| T2 | Repo scaffold + Docker Compose + env example | `docker compose up --build` starts db + api + web with working defaults; healthchecks green | T1 | Done | 11:50 Planned → 11:55 Done (`92f3776`) |
| T3 | Database migration + idempotent seed | Schema for users/leave_requests/sessions; 3 seeded users (Agylen, Nizam, Maeva) + 4 sample requests; restart does not duplicate | T2 | Done | 11:52 Planned → 11:57 Done (`92f3776`) |
| T4 | Auth API + session handling | Login / logout / me with bcrypt + httpOnly cookie; 401 for signed-out requests | T3 | Done | 11:56 Planned → 12:00 Done (`a8b707d`) |
| T5 | Login UI | Branded login screen, error + loading states, demo account quick-fill | T4 | Done | 11:58 Planned → 12:02 Done (`a8b707d`) |
| T6 | Employee leave workflow (API) | Create with validation/overlap/balance rules, list own, cancel own pending, summary | T4 | Done | 12:00 Planned → 12:05 Done (`842a012`) |
| T7 | Employee dashboard UI | Stat cards, request form with live working-day hint, own requests table, cancel, states | T6 | Done | 12:02 Planned → 12:08 Done (`842a012`) |
| T8 | Manager review API (branch `feature/manager-review-flow`) | List all requests, approve/reject with note rules, team summary, role guards | T6 | Done | 12:08 Planned → 12:08 In progress (branch created) → 12:12 Done (`2e8db94`) |
| T9 | Manager review UI | Review queue with Approve/Reject + note, team overview bars, all-requests table + filters | T8 | Done | 12:12 Planned → 12:18 Done (`2c8b473`) |
| T10 | Automated API tests | `node --test` suite (19 tests) covering auth, roles, validation, overlap, balance, approve/reject/cancel, conflicts, logout | T8 | Done | 12:18 Planned → 12:24 Done (19/19 pass; fixed `npm test` script for Node 22, see DEF-02) |
| T11 | Self-review + PR #1 | Branch reviewed against rules, PR description with validation evidence (`docs/pull-requests/PR-001.md`), merged to main with `--no-ff` | T8, T9, T10 | Done | 12:24 Planned → 12:30 Self-review complete → 12:32 Merged (`--no-ff`) |
| T12 | QA run (UI + API + restart) | QA table rows filled with actual results; transcripts + 12 screenshots saved under `docs/evidence/` | T7, T9, T10 | Done | 12:20 Planned → 12:40 UI 20/20, API 19/19 → 12:42 Persistence check FAILED (502 after backend restart, DEF-03) → fixed nginx, re-ran: PASS, UI re-run 20/20 |
| T13 | README + handover | Setup guide, decision log, rules, QA record, defects, effort/AI disclosure, evidence links | T12 | Done | 12:42 Planned → 12:44 In progress → 12:56 Done (`8aad931`) |
| T14 | Clean-checkout verification | Fresh `git clone` in temp dir follows README verbatim and comes up healthy | T13 | Done | 12:56 Planned → 13:07 PASS (`docs/evidence/clean-checkout-2026-12-22.txt`); temp clone + volume removed afterwards |

## Defects found during this delivery

| ID | Found in | What happened | Fix | Retest |
|----|----------|---------------|-----|--------|
| DEF-01 | Manual run before first commit | `./scripts/reset-db.sh` initially contained the non-destructive start logic and `scripts/start.sh` did not exist, so the reset path could not wipe the volume | Wrote `scripts/start.sh` (up --build --wait) and made `reset-db.sh` call `docker compose down -v --remove-orphans` before `start.sh` | `./scripts/reset-db.sh` from a running stack and from a stopped stack — both end healthy with fresh seed |
| DEF-02 | First `docker compose exec backend npm test` | `node --test test/` failed on Node 22 with `Cannot find module '/app/test'` | Changed the script to `node --test test/*.test.js` and rebuilt the image | `docker compose exec backend npm test` → 19/19 pass (`docs/evidence/automated-tests-2026-12-22.txt`) |
| DEF-03 | Restart persistence check (T12) | After `docker compose restart backend db`, `GET /api/auth/me` through `http://localhost:3000` returned **502** — nginx had cached the API container's old IP | `frontend/nginx.conf`: `resolver 127.0.0.11 valid=10s` + `set $backend_upstream http://backend:4000; proxy_pass $backend_upstream;` (D11) | Rebuilt web image, re-ran persistence check → 200 with same cookie, data intact (`docs/evidence/persistence-check-2026-12-22.txt`) |

## Ideas (not in the core plan)

### Implemented during delivery
- [DONE] Rejection requires a note and the note is shown to the employee — added while defining rules (T6/T8, D6).
- [DONE] Employee can cancel a pending request (T6/T7).
- [DONE] Pending annual requests reserve balance so several pending requests cannot exceed the allowance (T6, D5).
- [DONE] Manager team overview with used/pending/available bars (T8/T9).
- [DONE] Login screen quick-fill buttons for the three synthetic demo accounts (T5).
- [DONE] Custom SVG logo instead of the watermarked stock image found on Google Images (D9).

### Remaining ideas (deliberately not built)
- [IDEA] Email or in-app notifications when a manager decides a request.
- [IDEA] Per-year allowance accrual, carry-over and pro-rating for new joiners.
- [IDEA] Manager can also request leave (dual employee/manager role).
- [IDEA] Self-registration or an admin screen to manage users.
- [IDEA] Retroactive sick leave with a medical-note reference/upload.
- [IDEA] Half-day requests and calendar view of the team's leave.
- [IDEA] Password reset, login rate limiting, account lockout.
- [IDEA] CSV export of the requests table.

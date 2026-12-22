# Task board — LeaveFlow

Single-day delivery, 2026-12-22. Updated as work moved (planned → in progress → done).
Times are approximate. The git history shows when each change landed.

## Tasks

| ID | Task | Outcome / completion check | Depends on | Status | History |
|----|------|----------------------------|------------|--------|---------|
| T1 | Plan and assumptions | `docs/plan.md` + decision log committed before any code: journeys, open questions, rules, priorities, risks, verification | — | Done | 11:40 Planned → 11:50 Done (commit 1) |
| T2 | Repo scaffold + Docker Compose + env example | `docker compose up --build` starts db + api + web with working defaults; healthchecks green | T1 | Planned | |
| T3 | Database migration + idempotent seed | Schema for users/leave_requests/sessions; 3 seeded users (Agylen, Nizam, Maeva) + sample history; restart does not duplicate | T2 | Planned | |
| T4 | Auth API + session handling | Login / logout / me with bcrypt + httpOnly cookie; 401 for signed-out requests | T3 | Planned | |
| T5 | Login UI | Branded login screen, error + loading states, demo account quick-fill | T4 | Planned | |
| T6 | Employee leave workflow (API) | Create with validation/overlap/balance rules, list own, cancel own pending, summary | T4 | Planned | |
| T7 | Employee dashboard UI | Stat cards, request form with live working-day hint, own requests table, cancel, states | T6 | Planned | |
| T8 | Manager review API (branch `feature/manager-review-flow`) | List all requests, approve/reject with note rules, team summary, role guards | T6 | Planned | |
| T9 | Manager review UI | Review queue with Approve/Reject + note, team overview bars, all-requests table + filters | T8 | Planned | |
| T10 | Automated API tests | `node --test` suite covering auth, roles, validation, overlap, balance, approve/reject/cancel, conflicts, logout | T8 | Planned | |
| T11 | Self-review + PR #1 | Branch reviewed against rules, PR description with validation evidence, merged to main with `--no-ff` | T8, T9, T10 | Planned | |
| T12 | QA run (manual + API + restart + clean checkout) | README QA table rows filled with actual results; screenshots/transcripts saved under `docs/evidence/` | T7, T9, T10 | Planned | |
| T13 | README + handover | Setup guide, decision log, rules, QA record, defects, effort/AI disclosure, evidence links | T12 | Planned | |
| T14 | Clean-checkout verification | Fresh `git clone` in temp dir follows README verbatim and comes up healthy | T13 | Planned | |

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

## 2026-10-20 05:15 (UTC) — Claude Code — F-604 go-live checklist and fas-prod catch-up SQL
Did: QA PASS and squash-merge of Cursor PRs #433–#439 and #441 and of #429; fas-dev got migration 20261020020000 (index-only scan verified) and leaked-password protection (org is Pro). Wrote `docs/ops/REAL_DATA_GO_LIVE_2026-10-20.md` (George's ordered steps for the aggregate-only start, D-045) and `docs/ops/fas-prod-catchup-2026-10-20.sql` (re-runnable schema catch-up for George to paste into fas-prod; agents never run it).
State: docs only; smoke green on main after the merges (1219 unit tests). #432 READY FOR QA; #409 blocked on applying 20261019221000 to fas-dev (connector hangs on PL/pgSQL bodies; management-API call needs George's permission).
Evidence: PR comments on #429, #433–#441; issue #442.
Left: George runs the catch-up SQL, creates the FAS org row and accounts, points production Vercel at fas-prod, enters totals (runbook 5a). Second catch-up bundle after #420 merges.
Decisions: none.

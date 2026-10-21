## 2026-10-20 (UTC) — Cursor Cloud Agent — #452 m4_m5_m6_episodes anchor_date index
Did: EXPLAIN on local seeded DB (scaled to ~20k episodes for a measurable plan); slow node was Seq Scan + Filter on `COALESCE(last_session_date, first_session_date)`. Added one forward-only migration `delivery_episode_anchor_date_idx` on that expression. View unchanged (`security_invoker`).
State: before mean ~7.3 ms / after ~6.0 ms on the dashboard-shaped query locally; plan switches to Bitmap Index Scan.
Left: QA PASS; no `db push` (supervisor applies after merge if needed).
Decisions: none new (D-055 Cursor lane perf indexes).

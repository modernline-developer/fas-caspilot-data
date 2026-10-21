-- F-306 (George, 2026-10-18; app side in #350): m4_completion_by_income_band_shared now counts the same rows and applies
-- the same rules as compute.m4 in lib/dashboard/metrics-query.ts (suppressTable with pairs [['completed','closed']]):
--   * window: one row set per (org, period). period is the window end as the app's period string ('2026-Q3'); the
--     window is that quarter and the three before it (M4_QUARTERS = 4), bucketed by the quarter of anchor_date as
--     quarterOf() does. Episodes with no anchor_date count in no window. A period appears when its window has rows.
--     Callers select one window with .eq('period', '2026-Q3'), the same string the dashboard filters carry.
--   * complement rule: closed − completed of 1–10 hides both counts and the rate (0 or ≥ 11 is allowed); the same
--     test on the window total decides whether the total is "shown".
--   * complementary suppression per count column, as before, now ranked over the cells the two rules above left shown.
--     One pass equals suppressTable's loop: hiding a cell of one column never changes another column's hidden count.
-- CREATE OR REPLACE keeps the existing columns, their types and grants (period is a new trailing column);
-- security_invoker stays on, so F-102 org RLS applies to the caller and rls_guard_violations() is unaffected.

CREATE OR REPLACE VIEW m4_completion_by_income_band_shared WITH (security_invoker = true) AS
WITH win AS (
  SELECT e.org_id, coalesce(e.income_band, 'unknown') AS income_band, e.completed, e.closed,
    (date_trunc('quarter', e.anchor_date::timestamp) + make_interval(months => 3 * k))::date AS window_end
  FROM m4_m5_m6_episodes e CROSS JOIN generate_series(0, 3) AS k
  WHERE e.anchor_date IS NOT NULL),
band AS (
  SELECT org_id, to_char(window_end, 'YYYY"-Q"Q') AS period, income_band,
    (count(*) FILTER (WHERE completed))::int AS completed, (count(*) FILTER (WHERE closed))::int AS closed
  FROM win
  GROUP BY org_id, window_end, income_band),
base AS (
  SELECT b.*,
    completed < 11 OR closed - completed BETWEEN 1 AND 10 AS base_completed,
    closed < 11 OR closed - completed BETWEEN 1 AND 10 AS base_closed
  FROM band b),
ranked AS (
  SELECT b.*,
    sum(completed) OVER o >= 11 AND sum(closed) OVER o >= 11
      AND NOT (sum(closed) OVER o - sum(completed) OVER o BETWEEN 1 AND 10) AS total_shown,
    count(*) FILTER (WHERE base_completed) OVER o AS small_completed,
    count(*) FILTER (WHERE base_closed) OVER o AS small_closed,
    row_number() OVER (PARTITION BY org_id, period ORDER BY base_completed, completed, income_band COLLATE "C") AS rank_completed,
    row_number() OVER (PARTITION BY org_id, period ORDER BY base_closed, closed, income_band COLLATE "C") AS rank_closed
  FROM base b
  WINDOW o AS (PARTITION BY org_id, period)),
flags AS (
  SELECT *,
    total_shown AND small_completed = 1 AND NOT base_completed AND rank_completed = 1 AS comp_completed,
    total_shown AND small_closed = 1 AND NOT base_closed AND rank_closed = 1 AS comp_closed
  FROM ranked),
hidden AS (
  SELECT *, base_completed OR comp_completed AS hide_completed, base_closed OR comp_closed AS hide_closed FROM flags)
SELECT org_id, income_band,
  CASE WHEN NOT hide_completed THEN completed END AS completed,
  CASE WHEN NOT hide_closed THEN closed END AS closed,
  CASE WHEN NOT (hide_completed OR hide_closed) THEN suppress_rate(completed, closed) END AS rate,
  hide_completed OR hide_closed AS suppressed,
  comp_completed OR comp_closed AS complementary,
  period
FROM hidden;
COMMENT ON VIEW m4_completion_by_income_band_shared IS
  'M4 shared: completion by income band over the 12 months ending in period (YYYY-Qn); cells < 11 hidden, a completed/closed pair hidden when 1–10 did not complete, plus complementary suppression against the window total (F-306).';

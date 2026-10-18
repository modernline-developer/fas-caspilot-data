-- F-306 fix (QA audit 2026-10-18): complementary suppression in the band-table shared views, so a reader of the view
-- can no longer recover a hidden cell from a shown column total (the dashboard publishes the M4 total and M6's n).
-- Same rule as lib/metrics/suppress.ts suppressTable, per org and per count column:
--   * a count below 11 is hidden;
--   * the column total (sum over the org's rows) is "shown" when every count column's total is >= 11;
--   * when the total is shown and exactly one row of the column is hidden, the next-smallest shown row of that column
--     is hidden too (ties: band/group name in code-point order, as JS sort() over the sorted bands), and marked
--     complementary;
--   * rates (and M6 dollars) go with any hidden count of their row.
-- New trailing columns: suppressed (any cell of the row hidden) and complementary (a cell hidden only to protect another).
-- CREATE OR REPLACE keeps the existing columns, their types and grants; security_invoker stays on (F-102 org RLS
-- applies to the caller, and rls_guard_violations() is unaffected).

CREATE OR REPLACE VIEW m4_completion_by_income_band_shared WITH (security_invoker = true) AS
WITH band AS (
  SELECT org_id, coalesce(income_band, 'unknown') AS income_band,
    (count(*) FILTER (WHERE completed))::int AS completed, (count(*) FILTER (WHERE closed))::int AS closed
  FROM m4_m5_m6_episodes
  GROUP BY org_id, coalesce(income_band, 'unknown')),
ranked AS (
  SELECT b.*,
    sum(completed) OVER o >= 11 AND sum(closed) OVER o >= 11 AS total_shown,
    count(*) FILTER (WHERE completed < 11) OVER o AS small_completed,
    count(*) FILTER (WHERE closed < 11) OVER o AS small_closed,
    row_number() OVER (PARTITION BY org_id ORDER BY completed < 11, completed, income_band COLLATE "C") AS rank_completed,
    row_number() OVER (PARTITION BY org_id ORDER BY closed < 11, closed, income_band COLLATE "C") AS rank_closed
  FROM band b
  WINDOW o AS (PARTITION BY org_id)),
flags AS (
  SELECT *,
    total_shown AND small_completed = 1 AND completed >= 11 AND rank_completed = 1 AS comp_completed,
    total_shown AND small_closed = 1 AND closed >= 11 AND rank_closed = 1 AS comp_closed
  FROM ranked),
hidden AS (
  SELECT *, completed < 11 OR comp_completed AS hide_completed, closed < 11 OR comp_closed AS hide_closed FROM flags)
SELECT org_id, income_band,
  CASE WHEN NOT hide_completed THEN completed END AS completed,
  CASE WHEN NOT hide_closed THEN closed END AS closed,
  CASE WHEN NOT (hide_completed OR hide_closed) THEN suppress_rate(completed, closed) END AS rate,
  hide_completed OR hide_closed AS suppressed,
  comp_completed OR comp_closed AS complementary
FROM hidden;
COMMENT ON VIEW m4_completion_by_income_band_shared IS
  'M4 shared: completion by income band; cells < 11 hidden plus complementary suppression against the column total (F-306).';

-- M6: count column = episodes; dollars and avg_rate_per_unit go with it. With two groups, one hidden group and a shown
-- total hides the other group as well.
CREATE OR REPLACE VIEW m6_dollars_by_provider_group_shared WITH (security_invoker = true) AS
WITH grp AS (
  SELECT org_id, CASE WHEN provider_affiliated THEN 'affiliated' ELSE 'other' END AS provider_group,
    (count(*))::int AS n, sum(coalesce(dollars_paid, 0)) AS dollars,
    sum(coalesce(units, 0) * coalesce(rate, 0)) AS weighted, sum(coalesce(units, 0)) AS units
  FROM m4_m5_m6_episodes
  GROUP BY org_id, provider_affiliated),
ranked AS (
  SELECT g.*, sum(n) OVER o >= 11 AS total_shown, count(*) FILTER (WHERE n < 11) OVER o AS small,
    row_number() OVER (PARTITION BY org_id ORDER BY n < 11, n, provider_group COLLATE "C") AS rank_n
  FROM grp g
  WINDOW o AS (PARTITION BY org_id)),
flags AS (
  SELECT *, total_shown AND small = 1 AND n >= 11 AND rank_n = 1 AS comp FROM ranked),
hidden AS (
  SELECT *, n < 11 OR comp AS hide FROM flags)
SELECT org_id, provider_group, CASE WHEN NOT hide THEN dollars END AS dollars, CASE WHEN NOT hide THEN n END AS episodes,
  CASE WHEN NOT hide AND units > 0 THEN round(weighted / units, 4) END AS avg_rate_per_unit,
  hide AS suppressed, comp AS complementary
FROM hidden;
COMMENT ON VIEW m6_dollars_by_provider_group_shared IS
  'M6 shared: dollars and avg rate per unit by provider group; cells < 11 hidden plus complementary suppression (F-306).';

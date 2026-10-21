-- #452: m4_m5_m6_episodes filters on anchor_date = COALESCE(last_session_date, first_session_date)
-- (dashboard MetricsQuery date range). Without an expression index Postgres seq-scans delivery_episode
-- and filters the coalesce; this index matches that predicate so date-bounded reads use a bitmap index.
-- View definition and security_invoker are unchanged.

CREATE INDEX IF NOT EXISTS delivery_episode_anchor_date_idx
  ON public.delivery_episode ((COALESCE(last_session_date, first_session_date)));

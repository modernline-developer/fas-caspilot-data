-- F-210: need score v3 draft config (D-042, supersedes the D-026 v1/v2 weights): SAHIE uninsured 25, CDC PLACES frequent mental
-- distress 25, HRSA mental health shortage score 20, Utah Courts juvenile filings per 1,000 residents (÷ ACS total population) 20,
-- SAIPE child poverty 10. D-025: stored as fractions of 1, shown as points of 100. Params as v1.1 (z_cap 3, cv_flag_pct 30).
-- `court_filings_juvenile_per_1000` is derived at compute time (lib/need-score/derived.ts); no new public_indicator code.
-- Created with approved_by NULL: George approves it in the app; until then the map and the methodology page ignore it.
-- Changing weights means a new row with a new version; this row is never edited. No new table, RLS unchanged.
INSERT INTO need_score_config (version, weights, params, created_at)
VALUES (
  'v3-mental-health-draft',
  '{"uninsured_rate": 0.25, "mental_distress_rate": 0.25, "mh_hpsa_score_max": 0.2, "court_filings_juvenile_per_1000": 0.2, "child_poverty_rate": 0.1}',
  '{"z_cap": 3, "cv_flag_pct": 30}',
  '2026-10-18'
)
ON CONFLICT (version) DO NOTHING;

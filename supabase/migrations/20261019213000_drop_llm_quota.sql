-- D-003 amendment (Gemini only, 2026-10-18): the OpenRouter quota store (F-508a2, 20261016050000_f508a2_llm_quota.sql) has no caller left.
-- Forward-only: drop the function first (it writes the table), then the table and its policy.
DROP FUNCTION IF EXISTS public.llm_reserve(text, integer, integer, timestamptz);
DROP TABLE IF EXISTS public.llm_quota;

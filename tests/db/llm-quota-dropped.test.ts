import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';

// D-003 Gemini only: 20261019213000_drop_llm_quota.sql removes the unused F-508a2 OpenRouter quota store.
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const pg = assertLocalSupabase(need('SUPABASE_URL'), need('SUPABASE_DB_URL'));
const psql = (q: string) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', q], { encoding: 'utf8', env: localPgEnv(pg) }).trim();

describe('llm_quota and llm_reserve are dropped', () => {
  it('neither the table nor the function exists', () => {
    expect(psql(`SELECT to_regclass('public.llm_quota') IS NULL`)).toBe('t');
    expect(psql(`SELECT count(*) FROM pg_proc WHERE proname = 'llm_reserve' AND pronamespace = 'public'::regnamespace`)).toBe('0');
  });
});

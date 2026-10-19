import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';

// D-043: FAS serves all 29 Utah counties. Re-running the migration in a rolled-back transaction checks it lists all 29 and is idempotent
// (rls.test.ts frees 49001 while it runs, so the count is taken after the migration's own insert, never from the live table alone).
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const pg = assertLocalSupabase(need('SUPABASE_URL'), need('SUPABASE_DB_URL'));
const psql = (...cmds: string[]) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-qAt', ...cmds.flatMap((c) => ['-c', c])], { encoding: 'utf8', env: localPgEnv(pg) }).trim();
const MIGRATION = readFileSync('supabase/migrations/20261018060000_f211_service_area_all_utah.sql', 'utf8');
const COUNT = "SELECT count(*) || '/' || count(*) FILTER (WHERE g.state = 'UT') FROM fas_service_county f JOIN geo_county g USING (fips)";

describe('fas_service_county is statewide (D-043)', () => {
  it('holds all 29 Utah counties after the migration, and running it twice changes nothing', () => {
    expect(psql('BEGIN', MIGRATION, COUNT, MIGRATION, COUNT, 'ROLLBACK').split('\n')).toEqual(['29/29', '29/29']);
  });

  it('keeps RLS forced on the table', () => {
    expect(psql("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'fas_service_county'")).toBe('t|t');
  });
});

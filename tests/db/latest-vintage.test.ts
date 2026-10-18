import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';

// F-209 fix: public_indicator_latest_vintage returns each source's newest vintage by year, not by text.
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const pg = assertLocalSupabase(need('SUPABASE_URL'), need('SUPABASE_DB_URL'));
const psql = (...cmds: string[]) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-qAt', ...cmds.flatMap((c) => ['-c', c])], { encoding: 'utf8', env: localPgEnv(pg) }).trim();

const SRC = { courts: 'f2090000-0000-0000-0000-000000000001', acs: 'f2090000-0000-0000-0000-000000000002', mixed: 'f2090000-0000-0000-0000-000000000003' };
const rows = (id: string, vintages: string[]) => vintages.map((v) => `('${id}', 'x_f209', '49035', '${v}', 1, '${v}')`);

describe('public_indicator_latest_vintage (F-209)', () => {
  it('picks the newest vintage per source by year (FY and plain years, ranges), one row per source', () => {
    const fy = Array.from({ length: 17 }, (_, i) => `FY${2010 + i}`);
    const out = psql(
      'BEGIN',
      `INSERT INTO source_registry (id, name, status) VALUES ('${SRC.courts}', 'f209_courts', 'active'), ('${SRC.acs}', 'f209_acs', 'active'), ('${SRC.mixed}', 'f209_mixed', 'active')`,
      `INSERT INTO public_indicator (source_id, indicator_code, geo_fips, period, value, vintage) VALUES ${[
        ...rows(SRC.courts, fy), ...rows(SRC.acs, ['2022', '2024', '2023']), ...rows(SRC.mixed, ['FY2025', '2026', '2019-2023']),
      ].join(', ')}`,
      `SELECT source_id || '=' || vintage FROM public_indicator_latest_vintage WHERE source_id IN ('${SRC.courts}', '${SRC.acs}', '${SRC.mixed}') ORDER BY source_id`,
      'ROLLBACK',
    );
    expect(out.split('\n')).toEqual([`${SRC.courts}=FY2026`, `${SRC.acs}=2024`, `${SRC.mixed}=2026`]);
  });

  it('is a security_invoker view, so public_indicator RLS applies to the caller', () => {
    expect(psql("SELECT array_to_string(reloptions, ',') FROM pg_class WHERE relname = 'public_indicator_latest_vintage'")).toContain('security_invoker=true');
  });
});

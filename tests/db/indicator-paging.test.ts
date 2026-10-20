import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { fetchAll } from '../../lib/db/fetch-all';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';

// #406: the latest-vintage view uses the new index, and a public_indicator read pages past 1000 rows.
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const API = need('SUPABASE_URL'), SVC = need('SUPABASE_SERVICE_ROLE_KEY');
const pg = assertLocalSupabase(API, need('SUPABASE_DB_URL'));
const psql = (sql: string) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql], { encoding: 'utf8', env: localPgEnv(pg) }).trim();
const SRC = 'f4060000-0000-4000-8000-000000000406';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

describe('public_indicator index and paging (#406)', () => {
  const svc = createClient(API, SVC, opts);

  afterAll(async () => {
    await svc.from('public_indicator').delete().eq('source_id', SRC);
    await svc.from('source_registry').delete().eq('id', SRC);
  });

  it('the latest-vintage view is an index scan on (source_id, vintage_year, vintage)', () => {
    const plan = psql(`
      BEGIN;
      INSERT INTO source_registry (id, name, status) VALUES ('${SRC}', 'f406-bench', 'active')
        ON CONFLICT (id) DO NOTHING;
      INSERT INTO public_indicator (source_id, indicator_code, geo_fips, period, value, vintage)
      SELECT '${SRC}', 'bench', '49035', g::text, 1, (2000 + (g % 20))::text
      FROM generate_series(1, 4000) g
      ON CONFLICT DO NOTHING;
      ANALYZE public_indicator;
      EXPLAIN (COSTS OFF) SELECT source_id, vintage FROM public_indicator_latest_vintage;
      ROLLBACK;
    `);
    expect(plan).toContain('public_indicator_source_vintage_year_idx');
    expect(psql("SELECT reloptions FROM pg_class WHERE relname = 'public_indicator_latest_vintage'")).toContain('security_invoker=true');
  });

  it('fetchAll returns every public_indicator row past the 1000-row cap', async () => {
    expect((await svc.from('source_registry').upsert({ id: SRC, name: 'f406-bench', status: 'active' })).error).toBeNull();
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      source_id: SRC, indicator_code: 'bench_page', geo_fips: '49035', period: String(i), value: 1, vintage: '2024',
    }));
    expect((await svc.from('public_indicator').insert(rows)).error).toBeNull();
    const got = await fetchAll<{ id: string }>((from, to) =>
      svc.from('public_indicator').select('id').eq('source_id', SRC).eq('indicator_code', 'bench_page').order('id').range(from, to));
    expect(got).toHaveLength(1001);
    const capped = await svc.from('public_indicator').select('id').eq('source_id', SRC).eq('indicator_code', 'bench_page');
    expect(capped.data?.length).toBe(1000);
  });
});

import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { COUNTIES } from '../../lib/synthetic/generate';
import { assertLocalSupabase } from '../../lib/db/local-pg';
import { PublicIndicatorIngest } from '../../packages/ingest/public-indicator';
import { Sahie } from '../../packages/ingest/sahie';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}. Run pnpm test:db`);
  return v;
}

const API = need('SUPABASE_URL');
const SVC = need('SUPABASE_SERVICE_ROLE_KEY');
const DB = need('SUPABASE_DB_URL');
assertLocalSupabase(API, DB);
const CODES = ['uninsured_count', 'uninsured_rate'] as const;
const HDR = ['NAME', 'GEOID', 'NUI_PT', 'NUI_MOE', 'PCTUI_PT', 'PCTUI_MOE', 'YEAR', 'AGECAT', 'SEXCAT', 'RACECAT', 'IPRCAT', 'state', 'county'];

describe('integration: SAHIE load into local DB', () => {
  const client = createClient(API, SVC, { auth: { persistSession: false, autoRefreshToken: false } });
  const table = [
    HDR,
    ...COUNTIES.map((c) => {
      const na = c.fips === '49001';
      return [c.name, c.fips, na ? 'N/A' : '100', na ? 'N/A' : '1', na ? 'N/A' : '8.0', na ? 'N/A' : '0.1', '2023', '0', '0', '0', '0', '49', c.fips.slice(2)];
    }),
  ];
  const rows = Sahie.requireComplete(Sahie.parse(table));
  const runIds: string[] = [];

  afterAll(async () => {
    if (runIds.length) await client.from('public_indicator').delete().in('ingest_run_id', runIds);
    if (runIds.length) await client.from('ingest_run').delete().in('id', runIds);
  });

  it('registers census-sahie with commercial_ok=false (D-015, #107)', async () => {
    const { data, error } = await client.from('source_registry').select('commercial_ok').eq('name', Sahie.SOURCE_NAME).single();
    expect(error).toBeNull();
    expect(data?.commercial_ok).toBe(false);
  });

  it('loads all 29 counties with provenance and does not duplicate on re-run', async () => {
    const first = await PublicIndicatorIngest.load(client, Sahie.SOURCE_NAME, Sahie.checksum(rows), rows);
    const second = await PublicIndicatorIngest.load(client, Sahie.SOURCE_NAME, Sahie.checksum(rows), rows);
    runIds.push(first.ingestRunId, second.ingestRunId);
    const { data, error } = await client
      .from('public_indicator')
      .select('geo_fips,indicator_code,value,unit,vintage,source_id,ingest_run_id')
      .in('indicator_code', [...CODES]).eq('ingest_run_id', second.ingestRunId);
    expect(error).toBeNull();
    expect(data).toHaveLength(COUNTIES.length * 2);
    expect(new Set(data!.map((r) => r.geo_fips))).toEqual(new Set(COUNTIES.map((c) => c.fips)));
    expect(data!.every((r) => r.source_id === first.sourceId && r.vintage === '2023')).toBe(true);
    expect(data!.every((r) => r.ingest_run_id === second.ingestRunId)).toBe(true);
    expect(data!.filter((r) => r.geo_fips === '49001').every((r) => r.unit === Sahie.NOT_PUBLISHED)).toBe(true);
    expect(Number(data!.find((r) => r.geo_fips === '49035' && r.indicator_code === 'uninsured_count')?.value)).toBe(100);
  });
});

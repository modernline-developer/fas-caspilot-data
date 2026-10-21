import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fakePostgrest } from '@/tests/fixtures/postgrest-fake';
import { NeedMapQuery } from '../need-map/query';

const referral = readFileSync('supabase/migrations/20261021090000_case_referral_source.sql', 'utf8');
const current = readFileSync('supabase/migrations/20261021091000_public_indicator_current.sql', 'utf8');

describe('signed-in speed views', () => {
  it('referral sources are a security_invoker distinct of non-empty case.referral_source', () => {
    expect(referral).toContain('security_invoker = true');
    expect(referral).toContain('SELECT DISTINCT referral_source');
    expect(referral).toContain('btrim(referral_source) <> \'\'');
  });

  it('current indicators keep the newest vintage per code and stay security_invoker', () => {
    expect(current).toContain('security_invoker = true');
    expect(current).toContain('DISTINCT ON (indicator_code)');
    expect(current).toContain('public_indicator_code_vintage_idx');
    expect(current).toContain("geo_fips LIKE '49%'");
  });

  it('a county that lacks the newest vintage does not keep its older row', async () => {
    const data = await NeedMapQuery.load(fakePostgrest({
      public_indicator: [
        { id: '1', source_id: 's', indicator_code: 'poverty_rate', geo_fips: '49035', value: 1, moe: null, unit: 'percent', vintage: '2024' },
        { id: '2', source_id: 's', indicator_code: 'poverty_rate', geo_fips: '49001', value: 9, moe: null, unit: 'percent', vintage: '2020' },
      ],
      need_score_config: [], need_score: [], fas_service_county: [], source_registry: [],
    }));
    expect(data.counties.find((c) => c.fips === '49035')?.cells.poverty_rate).toBe('1%');
    expect(data.counties.find((c) => c.fips === '49001')?.cells.poverty_rate).toBe('Not available yet');
  });
});

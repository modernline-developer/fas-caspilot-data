import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Highlights } from './highlights';

const configs = [{ version: 'v3', created_at: '2026-10-18T00:00:00Z', approved_by: 'u1' }, { version: 'v4', created_at: '2026-10-20T00:00:00Z', approved_by: null }];
const scores = [{ version: 'v3', geo_fips: '49035', score: '61.2' }, { version: 'v3', geo_fips: '49037', score: 82.44 }, { version: 'v4', geo_fips: '49001', score: 99 }];
const ind = (code: string, fips: string, value: number | null, vintage: string, unit = 'percent') => ({ source_id: 's1', indicator_code: code, geo_fips: fips, value, moe: 1, unit, vintage });
const indicators = [ind('child_poverty_rate', '49035', 30, '2022'), ind('child_poverty_rate', '49049', 18, '2023'), ind('child_poverty_rate', '49037', 22, '2023'), ind('uninsured_rate', '49001', null, '2023')];
const counties = [{ fips: '49035', name: 'Salt Lake' }, { fips: '49037', name: 'San Juan' }, { fips: '49049', name: 'Utah' }];
const sources = [{ id: 's1', name: 'census-saipe', last_success_at: '2026-10-01T00:00:00Z' }];

describe('Highlights (issue #503)', () => {
  it('uses the approved need score only and names source and year', () => {
    const [need, pov, ...rest] = Highlights.build({ configs, scores, indicators, sources, counties });
    expect(need).toEqual({ id: 'need_score', label: 'Highest need score', value: '82.4', county: 'San Juan County', source: 'FAS need score v3 (public indicators)', year: '2026' });
    expect(pov).toMatchObject({ id: 'child_poverty_rate', value: '22%', county: 'San Juan County', source: 'Census SAIPE', year: '2023' });
    expect(rest).toEqual([]);
  });
  it('names counties from geo_county, falling back to the FIPS code', () => {
    expect(Highlights.build({ configs, scores, indicators: [], sources, counties: [] })[0].county).toBe('49037');
  });
  it('is empty with no approved config or rows', () => {
    expect(Highlights.build({ configs: [], scores, indicators: [], sources, counties })).toEqual([]);
  });
  it('load reads the stored tables and throws on a query error', async () => {
    const q = (data: unknown, error: unknown = null) => { const b: Record<string, unknown> = {}; for (const m of ['select', 'in', 'order', 'eq']) b[m] = vi.fn(() => b); b.range = vi.fn(async () => ({ data, error })); b.then = (r: (v: unknown) => void) => r({ data, error }); return b; };
    const tables: Record<string, unknown> = { need_score_config: configs, need_score: scores, public_indicator: indicators, source_registry: sources, geo_county: counties };
    const client = { from: (t: string) => q(tables[t]) } as unknown as SupabaseClient;
    expect((await Highlights.load(client)).map((h) => h.id)).toEqual(['need_score', 'child_poverty_rate']);
    const bad = { from: (t: string) => (t === 'need_score' ? q(null, { message: 'boom' }) : q(tables[t])) } as unknown as SupabaseClient;
    await expect(Highlights.load(bad)).rejects.toThrow('boom');
  });
});

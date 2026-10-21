import { describe, expect, it } from 'vitest';
import { MethodologyQuery, type MethodInput } from './query';

const SAHIE = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const ADMIN = '00000000-0000-4000-8000-000000000211';
const seed = (): MethodInput => ({
  configs: [
    { version: 'v1-poverty-uninsured', weights: { poverty_rate: 0.5, uninsured: 0.5 }, created_at: '2026-09-20', approved_by: null },
    { version: 'v2-synthetic', weights: { uninsured: 1 }, created_at: '2026-10-01', approved_by: ADMIN },
    { version: 'v3-draft', weights: { uninsured: 2 }, created_at: '2026-10-10', approved_by: null },
  ],
  scores: Array.from({ length: 26 }, (_, i) => ({ version: 'v2-synthetic', geo_fips: `490${String(i * 2 + 1).padStart(2, '0')}`, score: 0 })),
  indicators: ['2023', '2022'].map((vintage) => ({ source_id: SAHIE, indicator_code: 'uninsured', geo_fips: '49035', value: 0.1, moe: null, unit: 'rate', vintage })),
  sources: [{ id: SAHIE, name: 'census-sahie', last_success_at: '2026-10-05T00:00:00Z' }],
});

describe('F-210 methodology query', () => {
  it('labels synthetic only from the stored version, and returns null when nothing is approved', () => {
    const live = seed();
    expect(MethodologyQuery.build(live, 'preview')?.synthetic).toBe(true);
    expect(MethodologyQuery.build(live, 'preview')?.footer).toContain(' · Synthetic data');
    const none = seed();
    none.configs = [];
    none.scores = [];
    expect(MethodologyQuery.build(none, 'preview')).toBeNull();
    const realEmpty = seed();
    realEmpty.configs = [{ version: 'v9-approved', weights: { uninsured: 1 }, created_at: '2026-10-01', approved_by: ADMIN }];
    realEmpty.scores = [];
    realEmpty.indicators = [];
    const view = MethodologyQuery.build(realEmpty, undefined);
    expect([view?.synthetic, view?.scored, view?.footer.includes('Synthetic')]).toEqual([false, 0, false]);
  });
  it('builds the newest approved view from the seed shapes and names the newest later draft', () => {
    const view = MethodologyQuery.build(seed(), 'production');
    expect(view?.version).toBe('v2-synthetic');
    expect([view?.approvedLabel, view?.synthetic, view?.singleInput]).toEqual(['Oct 2026', true, true]);
    expect(view?.inputs).toEqual([{ key: 'uninsured', label: 'Uninsured rate', known: true, source: 'Census SAHIE', vintage: '2023', asOf: 'Oct 2026', status: 'current' }]);
    expect([view?.weights, view?.sum, view?.mismatch]).toEqual([[{ key: 'uninsured', label: 'Uninsured rate', known: true, weight: '1', share: '100%', points: 100 }], '1', null]);
    expect([view?.scored, view?.counties]).toEqual([26, 29]);
    expect(view?.notPublished).toBe('3 of 29 counties are Not published for this version.');
    expect(view?.footer).toBe('Public sources: Census SAHIE · Need score version v2-synthetic · as of Oct 2026 · Synthetic data');
    expect(view?.draft).toEqual({ version: 'v3-draft', createdLabel: 'Oct 2026' });
    expect(MethodologyQuery.draftFor(view!, 'board_viewer')).toBeNull();
    expect([MethodologyQuery.draftFor(view!, 'staff')?.version, MethodologyQuery.draftFor(view!, 'admin')?.version]).toEqual(['v3-draft', 'v3-draft']);
  });
  it('returns null with no approved config and no draft when none is newer', () => {
    const input = seed();
    input.configs = input.configs.filter((c) => c.version !== 'v3-draft');
    expect(MethodologyQuery.build(input, 'production')?.draft).toBeNull();
    input.configs = input.configs.filter((c) => c.approved_by === null);
    expect(MethodologyQuery.build(input, 'production')).toBeNull();
  });
  it('flags a weight sum that is not 1, labels unknown keys and counts Not published inputs', () => {
    const input = seed();
    input.configs[1] = { ...input.configs[1]!, version: 'v2-real', weights: { uninsured: 0.6, mystery: 0.2 } };
    input.scores = [];
    const view = MethodologyQuery.build(input, 'production');
    const preview = MethodologyQuery.build(input, 'preview');
    expect([view?.synthetic, preview?.synthetic, preview?.scored]).toEqual([false, false, 0]);
    expect(preview?.footer).toBe('Public sources: Census SAHIE · Need score version v2-real · as of Oct 2026');
    expect([view?.sum, view?.mismatch]).toEqual(['0.8', 'Weights in this version do not sum to 1 (sum = 0.8).']);
    expect(view?.weights.map((w) => [w.share, w.points])).toEqual([['75%', 75], ['25%', 25]]);
    expect(view?.inputs[1]).toMatchObject({ key: 'mystery', label: 'mystery', known: false, source: '—', vintage: '—', status: 'not_published' });
    expect(view?.notPublished).toBe('29 of 29 counties are Not published for this version.');
    expect(view?.footer).toBe('Public sources: Census SAHIE · Need score version v2-real · as of Oct 2026');
  });
  it('F-210c: carries the approved params, which inputs have a MOE, and each flagged county with its source row', () => {
    const input = seed();
    input.configs[1] = { ...input.configs[1]!, params: { z_cap: 3, cv_flag_pct: 30 } };
    input.indicators.push({ source_id: SAHIE, indicator_code: 'uninsured', geo_fips: '49003', value: 5, moe: 2, unit: 'rate', vintage: '2023' });
    input.scores[1] = { ...input.scores[1]!, components: { uninsured_rate: { value: 5, z: 3, z_raw: 4.1, weight: 1, vintage: '2023', source_id: SAHIE, ingest_run_id: 'run-u', cv: 41.2, low_reliability: true } } };
    const view = MethodologyQuery.build(input, 'production');
    expect(view?.params).toEqual({ z_cap: 3, cv_flag_pct: 30 });
    expect(view?.checked).toEqual([{ key: 'uninsured', label: 'Uninsured rate', checked: true }]);
    expect(view?.flagged).toEqual([{ fips: '49003', name: 'Box Elder County', flags: [expect.objectContaining({ code: 'uninsured_rate', cv: 41.2, label: 'Uninsured rate', source: 'Census SAHIE', ingest_run_id: 'run-u' })] }]);
    expect(view?.scored).toBe(26);
    const none = MethodologyQuery.build(seed(), 'production');
    expect([none?.params, none?.checked[0]?.checked, none?.flagged]).toEqual([{}, false, []]);
  });

  it('D-042 v3: the per-1,000 input names both stored rows; ACS is in the footer; the limits name juvenile-only, both vintages and no-HPSA = 0', () => {
    const weights = { uninsured_rate: 0.25, mental_distress_rate: 0.25, mh_hpsa_score_max: 0.2, court_filings_juvenile_per_1000: 0.2, child_poverty_rate: 0.1 };
    const rows: [string, string, string][] = [['sahie', 'uninsured_rate', '2023'], ['places', 'mental_distress_rate', '2023'], ['hrsa', 'mh_hpsa_score_max', '2026-10-18'],
      ['courts', 'court_filings_juvenile', 'FY2026'], ['acs', 'total_population', '2024'], ['saipe', 'child_poverty_rate', '2024']];
    const names: Record<string, string> = { sahie: 'census-sahie', places: 'cdc-places', hrsa: 'hrsa-hpsa-mh', courts: 'ut_courts', acs: 'census-acs', saipe: 'census-saipe' };
    const view = MethodologyQuery.build({
      configs: [{ version: 'v3-mental-health-draft', weights, params: { z_cap: 3, cv_flag_pct: 30 }, created_at: '2026-10-18', approved_by: ADMIN }], scores: [],
      indicators: rows.map(([source_id, indicator_code, vintage]) => ({ source_id, indicator_code, geo_fips: '49035', value: 5, moe: null, unit: 'count', vintage })),
      sources: Object.entries(names).map(([id, name]) => ({ id, name, last_success_at: '2026-10-18T00:00:00Z' })),
    }, 'production');
    expect(view?.inputs.find((r) => r.key === 'court_filings_juvenile_per_1000')).toEqual({ key: 'court_filings_juvenile_per_1000', label: 'Juvenile court filings per 1,000 residents', known: true,
      source: 'Utah State Courts', vintage: 'FY2026', asOf: 'Oct 2026', status: 'current', also: [{ label: 'Population', source: 'Census ACS 5-year', vintage: '2024', asOf: 'Oct 2026' }] });
    expect(view?.inputs.find((r) => r.key === 'uninsured_rate')).not.toHaveProperty('also');
    expect(view?.footer).toBe('Public sources: Census SAHIE, CDC PLACES, HRSA mental health shortage areas, Utah State Courts, Census ACS 5-year, Census SAIPE · Need score version v3-mental-health-draft · as of Oct 2026');
    expect(view?.limits).toEqual([
      ['Court filings are juvenile court only.', 'Justice court is left out (mostly traffic); district-court family cases (divorce, custody, protective orders) cannot be separated yet.'],
      ['Filings and population years can differ.', 'The per-1,000 rate divides Utah State Courts FY2026 filings by Census ACS 5-year 2024 population.'],
      ['A county with no published juvenile court filings gets a partial score.', 'It is scored on the other inputs, with their weights scaled up to sum to 1, and is labeled partial on the need map and below (D-042 amendment).'],
      ['A county with no designated mental health shortage area counts as a shortage score of 0.', 'No designation means less shortage, so the county is still scored from its other inputs (D-042).'],
    ]);
    expect(MethodologyQuery.build(seed(), 'production')?.limits).toEqual([]);
  });

  it('D-042 amendment: lists each county whose stored v3 score has no juvenile filings component as partial', () => {
    const weights = { uninsured_rate: 0.5, court_filings_juvenile_per_1000: 0.5 };
    const comp = { value: 1, z: 0, weight: 1, vintage: '2023', source_id: SAHIE, ingest_run_id: 'run-u' };
    const view = MethodologyQuery.build({ ...seed(), configs: [{ version: 'v3', weights, created_at: '2026-10-18', approved_by: ADMIN }], scores: [
      { version: 'v3', geo_fips: '49009', score: 0.2, components: { uninsured_rate: { ...comp, base_weight: 0.5 } } },
      { version: 'v3', geo_fips: '49035', score: 0.1, components: { uninsured_rate: { ...comp, weight: 0.5 }, court_filings_juvenile_per_1000: { ...comp, weight: 0.5 } } },
    ] }, 'production');
    expect(view?.partial).toEqual([{ fips: '49009', name: 'Daggett County', missing: ['Juvenile court filings per 1,000 residents'] }]);
    expect(view?.scored).toBe(2);
    expect(MethodologyQuery.build(seed(), 'production')?.partial).toEqual([]);
  });
});

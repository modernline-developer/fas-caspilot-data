import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AhrfSections } from '@/components/need-map/AhrfSections';
import { HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED } from '@/lib/trust/hrsa-citation';
import { AHRF_HIDDEN, AHRF_MISSING, CMHC_NOTE, ahrfAudience, ahrfPanel, per10k, type AhrfIndicator, type AhrfPanelModel, type ScoredCounty } from './ahrf-panel';
import { NeedMapQuery } from './query';

const ORDER = ['mental-health', 'workforce', 'family', 'context', 'staff'];
const SCORES: ScoredCounty[] = [{ fips: '49035', score: 2 }, { fips: '49001', score: 0 }, { fips: '49003', score: 1 }];
const at = (panel: AhrfPanelModel, code: string, kind?: string) => panel.sections.flatMap((s) => s.rows).find((r) => r.code === code && (!kind || r.kind === kind));
function ind(code: string, value: number | null, fips = '49035'): AhrfIndicator {
  const vintage = code === 'child_poverty_rate' ? '2023' : code === 'uninsured_rate' ? '2022' : code === 'mh_hpsa_designated' ? '2026-10-01' : 'AHRF 2024-25';
  return { indicator_code: code, geo_fips: fips, value, vintage, unit: value == null ? 'not_published' : 'count' };
}
const BASE: [string, number | null][] = [
  ['hpsa_mentl_hlth_25', 0], ['hpsa_prim_care_25', 1], ['np_npi_24', 22], ['pa_npi_24', 0], ['aprn_npi_24', 11], ['fedly_qualfd_hlth_ctr_24', 11], ['rural_hlth_clincs_24', 20],
  ['comn_mentl_hlth_ctr_24', 0], ['nhsc_mentl_hlth_sites_24', 11], ['nhsc_fte_mentl_hlth_provdr_24', 11], ['pers_povty_0_17_pct_23', 12.5], ['pers_povty_0_17_23', 11], ['child_povty_famls_5_17_pct_23', 8], ['child_povty_famls_5_17_23', 10],
  ['pers_noins_lt19_pct_22', 4], ['pers_noins_lt19_22', 11], ['births_3yr_avg_23', 100], ['lo_birth_wgt_3yr_avg_23', 10], ['disbld_civ_nonnstl_lt18_pct_23', 3], ['disbld_civ_nonnstl_lt18_23', 11], ['disbld_civ_nonnstl_18_64_pct_23', 0], ['disbld_civ_nonnstl_18_64_23', 0],
  ['food_stamp_recpnt_snap_est_22', 11], ['hhld_publc_assistnc_incom_23', 1], ['hhld_ssi_23', null], ['unemply_rate_ge16_24', 5], ['rural_urban_contnm_23', 1], ['popn_est_24', 11000], ['mh_hpsa_designated', 0], ['child_poverty_rate', 12.5], ['uninsured_rate', 4],
];
function rows(over: Record<string, number | null> = {}, extra: AhrfIndicator[] = []): AhrfIndicator[] {
  const map = new Map(BASE);
  for (const [k, v] of Object.entries(over)) map.set(k, v);
  return [...map].map(([code, value]) => ind(code, value)).concat(extra);
}
describe('ahrf county panel', () => {
  it('orders five staff sections and four public ones, each with the HRSA citation', () => {
    const staff = ahrfPanel(rows(), '49035', 'staff', SCORES), pub = ahrfPanel(rows(), '49035', 'public', SCORES);
    expect(staff.sections.map((s) => s.id)).toEqual(ORDER);
    expect(pub.sections.map((s) => s.title)).toEqual(['Mental health access', 'Workforce and clinics per 10,000', 'Family needs', 'Context']);
    const markup = renderToStaticMarkup(createElement(AhrfSections, { panel: staff }));
    expect(markup.match(/data-slot="hrsa-citation"/g)).toHaveLength(5);
    expect(markup).toContain(HRSA_AHRF_CITATION.split(HRSA_AHRF_URL)[0]);
    expect(markup).toContain(`href="${HRSA_AHRF_URL}"`);
    expect(markup).toContain(HRSA_NOT_ENDORSED);
    expect(markup).toContain('data-logo="omitted"');
    expect(markup).toContain('Original sources: HRSA Data Warehouse (2025); HRSA DNHSC (2024).');
    expect(markup).toContain('Census SAIPE (2023)');
  });
  it('keeps raw counts and both flags off the signed-out and board payload', () => {
    expect([null, 'board_viewer', 'staff', 'admin'].map(ahrfAudience)).toEqual(['public', 'public', 'staff', 'staff']);
    const pub = ahrfPanel(rows(), '49035', 'public', SCORES), raw = JSON.stringify(pub);
    expect(pub.sections.flatMap((s) => s.rows).some((r) => r.kind === 'count')).toBe(false);
    expect(raw).not.toContain('mismatch');
    expect(raw).not.toContain('validation');
    expect(raw).not.toContain('comn_mentl_hlth_ctr_24');
    expect(raw).not.toContain(CMHC_NOTE);
    expect(at(pub, 'hpsa_mentl_hlth_25')?.value).toBe('None');
    expect(at(pub, 'hpsa_prim_care_25')?.value).toBe('Whole');
    expect(at(pub, 'hpsa_crosscheck')?.value).toBe('Matches');
  });
  it('shows staff the raw counts and the v2 mismatch flag', () => {
    expect(at(ahrfPanel(rows({ child_poverty_rate: 20 }), '49035', 'staff', SCORES), 'mismatch')?.value).toBe('Yes');
    expect(at(ahrfPanel(rows(), '49035', 'staff', SCORES), 'np_npi_24', 'count')?.value).toBe('22');
    expect(at(ahrfPanel(rows(), '49035', 'staff', SCORES), 'mismatch')?.value).toBe('No');
    const vintage = rows().map((r) => r.indicator_code === 'child_poverty_rate' ? { ...r, vintage: '2024', value: 20 } : r);
    expect(at(ahrfPanel(vintage, '49035', 'staff', SCORES), 'mismatch')?.value).toBe('No');
  });
  it('suppresses 1–10 and derived rates, keeps 0, and uses Not published for a missing value', () => {
    expect(per10k(22, 11000)).toBe(20);
    const shown = ahrfPanel(rows(), '49035', 'staff', SCORES);
    expect(at(shown, 'np_npi_24', 'rate')?.value).toBe('20');
    expect([at(shown, 'pa_npi_24', 'rate')?.value, at(shown, 'pa_npi_24', 'count')?.value]).toEqual(['0', '0']);
    for (const n of [1, 10]) {
      const panel = ahrfPanel(rows({ np_npi_24: n }), '49035', 'staff', SCORES);
      expect([at(panel, 'np_npi_24', 'rate')?.value, at(panel, 'np_npi_24', 'count')?.value]).toEqual([AHRF_HIDDEN, AHRF_HIDDEN]);
    }
    expect(at(ahrfPanel(rows({ np_npi_24: 11 }), '49035', 'public', SCORES), 'np_npi_24', 'rate')?.value).toBe('10');
    expect(at(shown, 'child_povty_famls_5_17_pct_23')?.value).toBe(AHRF_HIDDEN);
    expect(at(shown, 'hhld_ssi_23', 'rate')?.value).toBe(AHRF_MISSING);
    expect(at(shown, 'lo_birth_wgt_3yr_avg_23')?.value).toBe(AHRF_HIDDEN);
    expect(at(shown, 'unemply_rate_ge16_24')?.value).toBe('5%');
    expect(at(ahrfPanel(rows({ popn_est_24: 20, unemply_rate_ge16_24: 50 }), '49035', 'public', SCORES), 'unemply_rate_ge16_24')?.value).toBe(AHRF_HIDDEN);
    const markup = renderToStaticMarkup(createElement(AhrfSections, { panel: shown }));
    expect(markup).toContain('<span class="sr-only">suppressed, fewer than 11</span>');
  });
  it('does not read a zero CMHC count as no CMHCs, and flags the workforce cross-check for staff only', () => {
    const staff = ahrfPanel(rows({ comn_mentl_hlth_ctr_24: 0 }), '49035', 'staff', SCORES);
    const markup = renderToStaticMarkup(createElement(AhrfSections, { panel: staff }));
    expect(at(staff, 'comn_mentl_hlth_ctr_24')?.value).toBe('0');
    expect(markup).toContain(CMHC_NOTE);
    expect(markup).not.toMatch(/no CMHCs/i);
    expect(renderToStaticMarkup(createElement(AhrfSections, { panel: ahrfPanel(rows(), '49035', 'public', SCORES) }))).not.toContain(CMHC_NOTE);
    const extra = ['np_npi_24', 'pa_npi_24', 'aprn_npi_24', 'popn_est_24', 'hpsa_mentl_hlth_25'].map((code) => ind(code, code === 'np_npi_24' ? 11 : code === 'hpsa_mentl_hlth_25' ? 1 : code === 'popn_est_24' ? 10000 : 0, '49001'));
    const tuned = { hpsa_mentl_hlth_25: 0, np_npi_24: 40, pa_npi_24: 0, aprn_npi_24: 0, popn_est_24: 10000 };
    expect(at(ahrfPanel(rows(tuned, extra), '49035', 'staff', SCORES), 'validation')?.value).toBe('Yes');
    expect(at(ahrfPanel(rows(tuned, extra), '49001', 'staff', SCORES), 'validation')?.value).toBe('Yes');
  });
  it('drops AHRF codes from the shared need-map columns', () => {
    const data = NeedMapQuery.build({ configs: [], scores: [], fas: [], sources: [], indicators: [
      { source_id: 's', indicator_code: 'np_npi_24', geo_fips: '49035', value: 20, moe: null, unit: 'count', vintage: 'AHRF 2024-25' },
      { source_id: 's', indicator_code: 'uninsured_rate', geo_fips: '49035', value: 9, moe: null, unit: 'percent', vintage: '2024' },
    ] });
    expect(data.columns.map((c) => c.code)).toEqual(['uninsured_rate']);
  });
});

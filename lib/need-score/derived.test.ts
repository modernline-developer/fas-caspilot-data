import { describe, expect, it } from 'vitest';
import { NeedScore, type NeedIndicator } from './compute';
import { DERIVED, deriveRows, storedCodes, zeroRows } from './derived';

const row = (indicator_code: string, geo_fips: string, value: number | null, vintage: string, source_id: string): NeedIndicator =>
  ({ indicator_code, geo_fips, value, vintage, source_id, ingest_run_id: `run-${source_id}-${vintage}` });
const PER = 'court_filings_juvenile_per_1000';

describe('F-210 v3: juvenile court filings per 1,000 residents', () => {
  it('is juvenile filings ÷ ACS total population × 1000 and reads only those two stored codes', () => {
    expect(DERIVED[PER]).toEqual({ numerator: 'court_filings_juvenile', denominator: 'total_population', per: 1000 });
    expect(storedCodes(PER)).toEqual(['court_filings_juvenile', 'total_population']);
    expect(storedCodes('uninsured_rate')).toEqual(['uninsured_rate']);
    expect(deriveRows('uninsured_rate', [row('uninsured_rate', '49001', 9, '2023', 'sahie')])).toEqual([]);
  });

  it('computes per county, carries both source rows, and skips counties without a usable population', () => {
    const latest = [
      row('court_filings_juvenile', '49001', 30, 'FY2026', 'courts'), row('total_population', '49001', 6000, '2024', 'acs'),
      row('court_filings_juvenile', '49003', 7, 'FY2026', 'courts'), row('total_population', '49003', 0, '2024', 'acs'),
      row('court_filings_juvenile', '49005', 5, 'FY2026', 'courts'), row('total_population', '49005', null, '2024', 'acs'),
      row('court_filings_juvenile', '49007', null, 'FY2026', 'courts'), row('total_population', '49007', 1000, '2024', 'acs'),
      row('court_filings_juvenile', '49009', 2, 'FY2026', 'courts'), row('total_population', '49009', 3000, '2024', 'acs'),
    ];
    expect(deriveRows(PER, latest)).toEqual([
      { indicator_code: PER, geo_fips: '49001', value: 5, vintage: 'FY2026', source_id: 'courts', ingest_run_id: 'run-courts-FY2026', inputs: [
        { code: 'court_filings_juvenile', value: 30, vintage: 'FY2026', source_id: 'courts', ingest_run_id: 'run-courts-FY2026' },
        { code: 'total_population', value: 6000, vintage: '2024', source_id: 'acs', ingest_run_id: 'run-acs-2024' },
      ] },
      expect.objectContaining({ geo_fips: '49009', value: 0.666667 }),
    ]);
  });

  it('NeedScore.compute uses the newest vintage of each input and stores the traced inputs in the component', () => {
    const rows = [
      row('court_filings_juvenile', '49001', 999, 'FY2025', 'courts'), row('court_filings_juvenile', '49001', 10, 'FY2026', 'courts'),
      row('court_filings_juvenile', '49003', 40, 'FY2026', 'courts'), row('total_population', '49001', 5000, '2019-2023', 'acs'),
      row('total_population', '49001', 10000, '2024', 'acs'), row('total_population', '49003', 10000, '2024', 'acs'),
      row('court_filings_juvenile', '49005', 40, 'FY2026', 'courts'),
    ];
    const scored = NeedScore.compute({ [PER]: 1 }, rows, ['49001', '49003', '49005']);
    // 49001 = 1 per 1,000, 49003 = 4 per 1,000: mean 2.5, sd 1.5. 49005 has no population, so no score.
    expect(scored.map((s) => [s.geo_fips, s.score])).toEqual([['49001', -1], ['49003', 1]]);
    expect(scored[0]?.components[PER]).toEqual({
      value: 1, z: -1, weight: 1, vintage: 'FY2026', source_id: 'courts', ingest_run_id: 'run-courts-FY2026',
      inputs: [
        { code: 'court_filings_juvenile', value: 10, vintage: 'FY2026', source_id: 'courts', ingest_run_id: 'run-courts-FY2026' },
        { code: 'total_population', value: 10000, vintage: '2024', source_id: 'acs', ingest_run_id: 'run-acs-2024' },
      ],
    });
  });

  it('a raw filings count is never mistaken for the rate: stored inputs keep no `inputs` field', () => {
    const rows = [row('court_filings_juvenile', '49001', 10, 'FY2026', 'courts'), row('court_filings_juvenile', '49003', 20, 'FY2026', 'courts')];
    const scored = NeedScore.compute({ court_filings_juvenile: 1 }, rows, ['49001', '49003']);
    expect(scored[0]?.components.court_filings_juvenile).not.toHaveProperty('inputs');
    expect(scored[0]?.components.court_filings_juvenile?.value).toBe(10);
  });
});

describe('D-042: a county with no designated MH HPSA counts as shortage score 0', () => {
  const hrsa = (fips: string, designated: number, score: number | null, vintage = '2026-10-18') =>
    [row('mh_hpsa_designated', fips, designated, vintage, 'hrsa'), row('mh_hpsa_score_max', fips, score, vintage, 'hrsa')];
  const flagTrace = { code: 'mh_hpsa_designated', value: 0, vintage: '2026-10-18', source_id: 'hrsa', ingest_run_id: 'run-hrsa-2026-10-18' };

  it('reads the flag with the score and fills 0 only from a same-vintage flag of 0', () => {
    expect(storedCodes('mh_hpsa_score_max')).toEqual(['mh_hpsa_score_max', 'mh_hpsa_designated']);
    const latest = [...hrsa('49001', 1, 18), ...hrsa('49003', 0, null), row('mh_hpsa_designated', '49005', 0, '2026-10-17', 'hrsa'), row('mh_hpsa_score_max', '49005', null, '2026-10-18', 'hrsa')];
    expect(zeroRows('mh_hpsa_score_max', latest)).toEqual([{ indicator_code: 'mh_hpsa_score_max', geo_fips: '49003', value: 0, vintage: '2026-10-18', source_id: 'hrsa', ingest_run_id: 'run-hrsa-2026-10-18', inputs: [flagTrace] }]);
    expect(zeroRows('uninsured_rate', latest)).toEqual([]);
  });

  it('scores a no-HPSA county with shortage 0 traced to the HRSA row; a county with no HRSA data at all gets no score', () => {
    const rows = [...hrsa('49001', 1, 20), ...hrsa('49003', 1, 10), ...hrsa('49005', 0, null)];
    for (const f of ['49001', '49003', '49005', '49007']) rows.push(row('uninsured_rate', f, 10, '2023', 'sahie'));
    const scored = NeedScore.compute({ uninsured_rate: 0.5, mh_hpsa_score_max: 0.5 }, rows, ['49001', '49003', '49005', '49007']);
    expect(scored.map((s) => s.geo_fips)).toEqual(['49001', '49003', '49005']);
    // Scores 20, 10, 0: mean 10, sd 8.164966; uninsured is flat (z 0).
    expect(scored[2]?.components.mh_hpsa_score_max).toEqual({ value: 0, z: -1.224745, weight: 0.5, vintage: '2026-10-18', source_id: 'hrsa', ingest_run_id: 'run-hrsa-2026-10-18', inputs: [flagTrace] });
    expect(scored[0]?.components.mh_hpsa_score_max).not.toHaveProperty('inputs');
  });
});

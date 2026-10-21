import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED } from '../trust/hrsa-citation';
import { assertPacket } from '../packets/assert';
import { packetToCsv } from '../packets/csv';
import { docxText } from '../packets/docx';
import { buildPacket } from '../packets/model';
import { AhrfHttp, CMHC_NOTE, SUPPRESSED, SUPPRESSED_SR, ahrfCsv, ahrfMetrics, crosscheck, type AhrfPoint, type V2Input } from './share';

const V2_SQL = 'supabase/migrations/20261013200000_f210_need_score_v2_draft_config.sql';
const V2_WEIGHTS = '{"poverty_rate": 0.3, "child_poverty_rate": 0.2, "uninsured_rate": 0.3, "single_parent_pct": 0.1, "no_vehicle_pct": 0.1}';
const point = (code: string, value: number | null, fips = '49035'): AhrfPoint => ({ fips, code, value });
const RAW = [
  point('popn_est_24', 20000), point('np_npi_24', 40), point('pa_npi_24', 0), point('hpsa_mentl_hlth_25', 1), point('hpsa_prim_care_25', 0),
  point('pers_povty_0_17_pct_23', 12.4), point('pers_povty_0_17_23', 500), point('comn_mentl_hlth_ctr_24', 0),
  point('popn_est_24', 20000, '49003'), point('np_npi_24', 4, '49003'),
  point('popn_est_24', 80, '49005'), point('unemply_rate_ge16_24', 10, '49005'),
  point('dent_npi_24', 77), point('hpsa_dent_25', 1), point('AHRF2025.csv', 999999),
];
const values = (csv: string, fips: string) => csv.split('\n').filter((l) => l.startsWith(fips)).map((l) => l.split(',')[2]);

describe('AHRF exports', () => {
  it('shared csv cites HRSA, keeps derived metrics, suppresses 1–10, and drops the raw file and banned fields', () => {
    const csv = ahrfCsv(RAW, 'shared');
    for (const bit of [HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED, 'Census SAIPE (2023)', 'Census SAHIE (2022)', 'HRSA Data Warehouse (2025)', SUPPRESSED_SR]) expect(csv).toContain(bit);
    expect(values(csv, '49035')).toEqual(expect.arrayContaining(['20', '0', 'whole', 'none', '12.4']));
    expect(values(csv, '49003')).toContain(SUPPRESSED);
    expect(values(csv, '49005')).toContain(SUPPRESSED);
    const shown = ahrfMetrics(RAW, 'shared').map((m) => m.value);
    for (const secret of ['40', '4', '77', '999999', '80']) expect(shown, secret).not.toContain(secret);
    for (const secret of ['np_npi_24', 'popn_est_24', 'comn_mentl_hlth_ctr_24', 'dent_npi_24', 'hpsa_dent_25', 'AHRF2025', 'no CMHCs']) {
      expect(csv, secret).not.toContain(secret);
    }
    expect(ahrfMetrics(RAW, 'shared').find((m) => m.value === SUPPRESSED)?.screenReader).toBe(SUPPRESSED_SR);
  });

  it('staff csv keeps a zero CMHC as 0 with the Medicare note and still suppresses a count of 4', () => {
    const csv = ahrfCsv(RAW, 'staff');
    const rows = csv.split('\n');
    expect(csv).toContain(`${CMHC_NOTE}\n`);
    expect(csv).toContain(HRSA_AHRF_CITATION);
    expect(rows.filter((l) => l.startsWith('49035,count_') || l.startsWith('49003,count_np,'))).toEqual(expect.arrayContaining([
      '49035,count_cmhc,0,0', '49035,count_np,40,40', `49003,count_np,${SUPPRESSED},"${SUPPRESSED_SR}"`,
    ]));
    expect(csv).not.toMatch(/no CMHCs|dent_npi_24|999999/);
  });

  it('a grant packet and its csv and docx text carry the same footer and no raw count', () => {
    const packet = buildPacket({
      variant: 'grant', scope: { county: '49035' }, now: new Date('2026-01-15T00:00:00Z'), period: '2026-Q1', asOf: 'Jan 2026',
      metrics: null, need: null, method: null, serviceCounties: [], ahrf: RAW,
    });
    const text = [packet.footer, ...docxText(packet), packetToCsv(packet)].join('\n');
    for (const bit of [HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED, 'Original sources:', SUPPRESSED_SR]) expect(text).toContain(bit);
    expect(packet.sections[3]?.figures.map((f) => f.value)).toContain('20');
    expect(text).not.toContain('np_npi_24');
    expect(text).not.toContain('dent_npi_24');
    expect(text).not.toContain('999999');
    expect(assertPacket(packet)).toEqual([]);
    expect(buildPacket({ variant: 'grant', scope: {}, now: new Date('2026-01-15T00:00:00Z'), period: '2026-Q1', asOf: 'Jan 2026', metrics: null, need: null, method: null, serviceCounties: [] }).footer).not.toContain(HRSA_AHRF_URL);
  });
});

describe('need score v2 cross-check', () => {
  const ahrf = [
    point('pers_povty_0_17_pct_23', 12.4), point('pers_povty_0_17_pct_23', 12.44, '49003'),
    point('pers_povty_0_17_pct_23', 30, '49005'), point('pers_povty_0_17_pct_23', 10, '49007'),
    point('child_povty_famls_5_17_pct_23', 9, '49005'), point('pers_noins_lt19_pct_22', 8.1, '49005'),
  ];
  const inputs: V2Input[] = [
    { fips: '49035', code: 'child_poverty_rate', value: 12.4, vintage: '2023' },
    { fips: '49003', code: 'child_poverty_rate', value: 12.4, vintage: '2023' },
    { fips: '49005', code: 'child_poverty_rate', value: 12.4, vintage: '2023' },
    { fips: '49007', code: 'child_poverty_rate', value: 40, vintage: '2024' },
    { fips: '49005', code: 'uninsured_rate', value: 8.1, vintage: '2022' },
    { fips: '49005', code: 'child_poverty_rate', value: 99, vintage: '2020' },
  ];

  it('matches exactly, ignores a tenth of rounding and a different vintage, and flags a real gap', () => {
    const rows = crosscheck(ahrf, inputs).filter((r) => r.ahrf === 'pers_povty_0_17_pct_23');
    expect(rows.find((r) => r.fips === '49035')).toMatchObject({ status: 'match', flagged: false });
    expect(rows.find((r) => r.fips === '49003')).toMatchObject({ status: 'rounding', flagged: false });
    expect(rows.find((r) => r.fips === '49005')).toMatchObject({ status: 'mismatch', flagged: true, inputValue: 12.4 });
    expect(rows.find((r) => r.fips === '49007')).toMatchObject({ status: 'vintage', flagged: false });
    expect(crosscheck(ahrf, inputs).find((r) => r.ahrf === 'pers_noins_lt19_pct_22' && r.fips === '49005')).toMatchObject({ status: 'match', flagged: false });
  });

  it('gives the comparison to staff and admin and nothing to a board viewer or a signed-out caller', async () => {
    const staff = await AhrfHttp.crosscheck('staff', ahrf, inputs).json();
    expect(staff.weightsChanged).toBe(false);
    expect(staff.rows).toEqual((await AhrfHttp.crosscheck('admin', ahrf, inputs).json()).rows);
    for (const role of ['board_viewer', 'signed-out-role', null, ''] as const) {
      const res = AhrfHttp.crosscheck(role, ahrf, inputs);
      expect([res.status, /12\.44|mismatch/.test(await res.text())], String(role)).toEqual([role == null || role === '' ? 401 : 403, false]);
    }
    expect([AhrfHttp.export('board_viewer', 'staff', RAW).status, (await AhrfHttp.export('board_viewer', 'staff', RAW).text()).includes('count_np')]).toEqual([403, false]);
    expect(await AhrfHttp.export('board_viewer', null, RAW).text()).toContain(HRSA_AHRF_CITATION);
    expect(await AhrfHttp.export(null, 'shared', RAW).text()).not.toContain('12.4');
  });

  it('leaves the v2 weight config bytes unchanged', () => {
    expect(readFileSync(V2_SQL, 'utf8')).toContain(V2_WEIGHTS);
    const golden = JSON.parse(readFileSync('tests/golden/need-score-ranking.json', 'utf8')) as { versions: Record<string, { weights: Record<string, number> }> };
    expect(golden.versions['v2-draft-five-input']?.weights).toEqual(JSON.parse(V2_WEIGHTS));
  });
});

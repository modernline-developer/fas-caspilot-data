import { describe, expect, it } from 'vitest';
import { fakePostgrest, rowCapTables } from '@/tests/fixtures/postgrest-fake';
import { DashboardQuery } from '../dashboard/query';
import { FreshnessPage } from '../freshness/query';
import { MethodologyQuery } from '../methodology/query';
import { NeedMapQuery } from '../need-map/query';
import { indicatorFacts, loadServiceIndicators } from '../strategy/snapshot';
import { COUNTIES } from '../synthetic/generate';
import { fetchAll } from './fetch-all';

const NOW = new Date('2026-10-18T12:00:00Z');
const SALT_LAKE = '49035';

describe('fetchAll', () => {
  const rows = Array.from({ length: 2501 }, (_, i) => ({ id: `r${String(i).padStart(4, '0')}` }));
  const read = (cap: number, n = rows.length) => {
    let calls = 0;
    const all = fetchAll<{ id: string }>((a, b) => (calls++, fakePostgrest({ t: rows.slice(0, n) }, cap).from('t').select('id').order('id').range(a, b) as never), cap);
    return all.then((got) => ({ got, calls }));
  };

  it('reads every row past the 1000-row cap (any cap, with the page size set to it) and stops on a short page', async () => {
    expect(await read(1000)).toEqual({ got: rows, calls: 3 });
    expect((await read(7)).got).toEqual(rows);
    expect(await read(1000, 999)).toEqual({ got: rows.slice(0, 999), calls: 1 });
    expect(await read(1000, 2000)).toEqual({ got: rows.slice(0, 2000), calls: 3 });
  });

  it('throws on a query error', async () => {
    await expect(fetchAll(async () => ({ data: null, error: { message: 'denied' } }))).rejects.toThrow('denied');
  });
});

describe('public_indicator reads do not depend on the 1000-row cap (QA audit 2026-10-18)', () => {
  it('F-209: the freshness page shows each source’s own latest vintage, not "—" behind the FY rows', async () => {
    const view = await FreshnessPage.load(fakePostgrest(rowCapTables()), NOW, 'admin');
    expect(Object.fromEntries(view.rows.map((r) => [r.name, r.latestVintage]))).toEqual({ ut_courts: 'FY2026', 'census-acs': '2024', 'census-sahie': '2023' });
    const chipOnly = await FreshnessPage.load(fakePostgrest({ ...rowCapTables(), public_indicator_latest_vintage: [] }), NOW, 'admin', { vintages: false });
    expect([chipOnly.chip, chipOnly.rows.every((r) => r.latestVintage === '—')]).toEqual([view.chip, true]);
  });

  it('F-209: the dashboard freshness widget shows the same latest vintages', async () => {
    const tables = { ...rowCapTables(), geo_county: [], case: [], pipeline_status: [], ingest_run: [] };
    const data = await DashboardQuery.load(fakePostgrest(tables), NOW);
    expect(Object.fromEntries(data.freshness.rows.map((r) => [r.name, r.latestVintage]))).toEqual({ ut_courts: 'FY2026', 'census-acs': '2024', 'census-sahie': '2023' });
  });

  it('F-211: the county map reads every row, so FY2026 court filings and the Census columns show for every county', async () => {
    const data = await NeedMapQuery.load(fakePostgrest({ ...rowCapTables(), need_score_config: [], need_score: [], fas_service_county: [] }));
    expect(data.columns.map((c) => c.note)).toEqual([
      'Utah State Courts FY2026', 'Utah State Courts FY2026', 'Utah State Courts FY2026', 'Utah State Courts FY2026', 'Census ACS 5-year 2024', 'Census SAHIE 2023',
    ]);
    const saltLake = data.counties.find((c) => c.fips === SALT_LAKE);
    expect(saltLake?.cells).toMatchObject({ court_filings_total: '18 filings', court_filings_juvenile: '18 filings', uninsured_rate: '18%', single_parent_pct: '18%' });
    expect(data.counties.every((c) => Object.values(c.cells).every((v) => v !== 'Not available yet'))).toBe(true);
  });

  it('D-043: strategy drafts read every service-county indicator row once all 29 Utah counties are served', async () => {
    const tables = rowCapTables(), rows = await loadServiceIndicators(fakePostgrest({ ...tables, fas_service_county: COUNTIES.map((c) => ({ fips: c.fips })) }));
    expect(rows).toHaveLength(tables.public_indicator!.length);
    const facts = indicatorFacts(rows), saltLake = facts.filter((f) => f.label.includes(`FIPS ${SALT_LAKE}`)).map((f) => f.label.split(',')[0]);
    expect([facts.length, saltLake]).toEqual([29 * 6, ['Court filings (all courts)', 'Court filings (district)', 'Court filings (justice)', 'Court filings (juvenile)', 'Single-parent households', 'Uninsured rate']]);
  });

  it('F-210: methodology finds the stored input rows wherever they sit in the table', async () => {
    const config = { version: 'v1', weights: { uninsured_rate: 1 }, params: null, created_at: '2026-10-01T00:00:00Z', approved_by: 'u1' };
    const view = await MethodologyQuery.load(fakePostgrest({ ...rowCapTables(), need_score_config: [config], need_score: [] }));
    expect(view?.inputs[0]).toMatchObject({ key: 'uninsured_rate', vintage: '2023', status: 'current', source: 'Census SAHIE' });
  });
});

describe('NeedMapQuery.latest', () => {
  it('compares vintages by year, so a plain year beats an older fiscal year for the same indicator', () => {
    const rows = [{ indicator_code: 'x', vintage: 'FY2023' }, { indicator_code: 'x', vintage: '2024' }, { indicator_code: 'x', vintage: '2019-2023' }];
    expect(NeedMapQuery.latest(rows)).toEqual([{ indicator_code: 'x', vintage: '2024' }]);
  });
});

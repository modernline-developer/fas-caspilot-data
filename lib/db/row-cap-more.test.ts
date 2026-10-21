import { describe, expect, it } from 'vitest';
import { fakePostgrest, MAX_ROWS, rowCapTables } from '@/tests/fixtures/postgrest-fake';
import { DashboardQuery } from '../dashboard/query';
import { MetricsQuery } from '../dashboard/metrics-query';
import { DigestHttp } from '../grants/digest-http';
import { MatchQuery } from '../grants/match-query';
import { CrossScope } from '../packets/cross-scope';
import { PacketQuery } from '../packets/query';
import { Todo } from '../staff/todo';
import { loadServiceIndicators } from '../strategy/snapshot';
import { COUNTIES } from '../synthetic/generate';

const N = 2 * MAX_ROWS + 1, pad = (i: number) => String(i).padStart(5, '0');
const SALT_LAKE = '49035', PERIOD = '2026-Q3';
/** N closed episodes in Q3 2026, ids in a different order from the table order, so an unordered or unpaged read loses rows. */
const episodes = Array.from({ length: N }, (_, i) => ({
  episode_id: `e-${pad(N - i)}`, case_id: `c-${pad(i)}`, county_fips: SALT_LAKE, discharge_status: i % 2 ? 'completed' : 'dropped', anchor_date: '2026-08-01',
  dollars_paid: 100, income_band: 'low', provider_affiliated: false, rate: null, units: null,
}));

describe('reads past the 1000-row cap (F-210 follow-up to #349)', () => {
  it('strategy snapshot: loadServiceIndicators returns every public_indicator row for the service counties', async () => {
    const tables = rowCapTables(), want = tables.public_indicator?.length;
    const got = await loadServiceIndicators(fakePostgrest({ ...tables, fas_service_county: COUNTIES.map((c) => ({ fips: c.fips })) }));
    expect([want > MAX_ROWS, got.length, new Set(got.map((r) => r.id)).size]).toEqual([true, want, want]);
  });

  it('county packet (F-306): CrossScope.load returns every episode in the M4 window', async () => {
    const got = await CrossScope.load(fakePostgrest({ m4_m5_m6_episodes: episodes }), PERIOD);
    expect(got).toHaveLength(N);
  });

  it('dashboard metrics: M4 counts every closed episode, not the first 1000', async () => {
    const tables = { m4_m5_m6_episodes: episodes, m1_court_to_first_session: [], m2_application_to_decision: [], m3_never_started: [], outcome_measure: [] };
    const m = await MetricsQuery.load(fakePostgrest(tables), { period: PERIOD, county: 'all', referral: 'all' } as never);
    expect('error' in m.m4 ? null : m.m4.total?.closed).toBe(N);
  });

  it('dashboard: the referral filter lists a source whose cases sit past row 1000', async () => {
    const cases = Array.from({ length: N }, (_, i) => ({ id: `c-${pad(i)}`, referral_source: i < N - 1 ? 'court' : 'school' }));
    const data = await DashboardQuery.load(fakePostgrest({ ...rowCapTables(), geo_county: [], case: cases, pipeline_status: [], ingest_run: [] }), new Date('2026-10-18T12:00:00Z'));
    expect(data.referrals).toEqual(['court', 'school']);
  });

  it('board packet: service counties come from fas_service_county (D-043), not from case rows, however many there are', async () => {
    const cases = Array.from({ length: N }, (_, i) => ({ id: `c-${pad(i)}`, county_fips: i < N - 1 ? SALT_LAKE : '49053' }));
    const served = COUNTIES.map((c) => ({ fips: c.fips }));
    const packet = await PacketQuery.load(fakePostgrest({ ...rowCapTables(), case: cases, fas_service_county: served }), 'board', {}, new Date('2026-10-18T12:00:00Z'));
    expect(packet.sections.find((x) => x.id === 'need-profile')?.paragraphs).toContain(`FAS serves all ${COUNTIES.length} Utah counties (statewide).`);
  });

  it('grant matches: the list shows every stored match_result row', async () => {
    const config = { id: 'cfg', weights: {}, params: {}, created_at: '2026-10-01T00:00:00Z', approved_by: 'u1' };
    const results = Array.from({ length: N }, (_, i) => ({ id: `m-${pad(i)}`, org_id: 'o', config_id: 'cfg', opportunity_id: `op-${i}`, score: 1, components: [], flags: null,
      computed_at: '2026-10-01T00:00:00Z', opportunity: { title: `T${i}`, funder: null, close_date: null, award_floor: null, award_ceiling: null, assistance_listing: null } }));
    const list = await MatchQuery.list(fakePostgrest({ match_config: [config], match_result: results, pipeline_status: [] }), 'o', new Date('2026-10-18T12:00:00Z'));
    expect(list.rows).toHaveLength(N);
  });

  it('grant award lines: awardLines counts every award_history row on a listing, not the first 1000', async () => {
    const awards = Array.from({ length: N }, (_, i) => ({ id: `a-${pad(N - i)}`, source: 'usaspending', funder: 'HHS', recipient: `R${i}`, recipient_state: 'UT', recipient_type: null,
      amount: i < MAX_ROWS ? 100 : 900, fiscal_year: 2025, assistance_listing: '93.590', description: null }));
    const lines = await MatchQuery.awardLines(fakePostgrest({ award_history: awards }), ['93.590', null]);
    expect(lines.get('93.590')).toEqual({ count: N, median: 900 });
  });

  it('grant digest: DigestHttp.rows returns every stored match_result row for the org and config', async () => {
    const results = Array.from({ length: N }, (_, i) => ({ id: `m-${pad(N - i)}`, org_id: 'o', config_id: 'cfg', opportunity_id: `op-${i}`, score: 70, flags: null,
      computed_at: '2026-10-01T00:00:00Z', opportunity: { title: `T${i}`, funder: null, close_date: null, posted_date: null } }));
    const rows = await DigestHttp.rows(fakePostgrest({ match_result: results }), 'o', 'cfg');
    expect([rows.length, new Set(rows.map((r) => r.id)).size]).toEqual([N, N]);
  });

  it('staff home: the never-started count includes applications past row 1000', async () => {
    const apps = Array.from({ length: N }, (_, i) => ({ application_id: `ap-${pad(N - i)}`, decision_date: '2026-01-15', started_within_window: false, non_start_reason: null }));
    const view = await Todo.load(fakePostgrest({ upload_batch: [], m3_never_started: apps }), new Date('2026-10-18T12:00:00Z'), null);
    expect(view.items.find((x) => x.kind === 'reason')?.title).toBe(`${N} families never started therapy and have no reason recorded`);
  });
});

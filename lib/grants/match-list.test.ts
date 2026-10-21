import { describe, expect, it } from 'vitest';
import { fakePostgrest } from '@/tests/fixtures/postgrest-fake';
import { MatchQuery } from './match-query';

const NOW = new Date('2026-10-18T12:00:00Z');
const config = { id: 'cfg', weights: {}, params: {}, created_at: '2026-10-01T00:00:00Z', approved_by: 'u1' };

describe('MatchQuery.list payload', () => {
  it('reads mental_health from stored flags and summarises awards from amount only', async () => {
    const results = [{
      id: 'm1', org_id: 'o', config_id: 'cfg', opportunity_id: 'op', score: 10, components: [],
      flags: { eligible: true, flags: [], mental_health: true },
      computed_at: '2026-10-01T00:00:00Z',
      opportunity: { title: 'Community fund', funder: 'Funder', close_date: null, award_floor: null, award_ceiling: null, assistance_listing: '93.590' },
    }];
    const awards = [
      { id: 'a1', assistance_listing: '93.590', amount: 10 },
      { id: 'a2', assistance_listing: '93.590', amount: 30 },
    ];
    const list = await MatchQuery.list(fakePostgrest({ match_config: [config], match_result: results, pipeline_status: [], award_history: awards }), 'o', NOW);
    expect(list.rows[0]).toMatchObject({ mentalHealth: true, title: 'Community fund', awards: { count: 2, median: 20 } });
  });

  it('hides the mental-health badge on rows scored before the flag was stored', async () => {
    const results = [{
      id: 'm1', org_id: 'o', config_id: 'cfg', opportunity_id: 'op', score: 1, components: [],
      flags: { eligible: true, flags: [] },
      computed_at: '2026-10-01T00:00:00Z',
      opportunity: { title: 'Family Therapy Access', funder: null, close_date: null, award_floor: null, award_ceiling: null, assistance_listing: null },
    }];
    const list = await MatchQuery.list(fakePostgrest({ match_config: [config], match_result: results, pipeline_status: [] }), 'o', NOW);
    expect(list.rows[0]?.mentalHealth).toBe(false);
  });
});

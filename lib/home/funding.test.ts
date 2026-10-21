import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Funding, type Opp } from './funding';

const now = new Date('2026-10-21T18:00:00Z');
const o = (id: string, extra: Partial<Opp> = {}): Opp =>
  ({ id, source: 'grants_gov', title: `Grant ${id}`, funder: 'HHS', posted_date: '2026-05-01', close_date: '2026-12-01', description: null, ...extra });
const opps = [
  o('g1', { title: 'Youth mental health services', posted_date: '2026-10-10' }), o('g2', { close_date: '2026-01-01' }),
  o('g3', { funder: null, close_date: null }), o('g4'), o('f1', { source: 'foundation_csv', title: 'Family therapy fund' }),
];
// Status values as the DB allows them: application_draft ('DRAFT','approved','archived'), strategy_draft ('DRAFT','approved','rejected','failed').
const input = {
  opps,
  pipeline: [{ opportunity_id: 'g3', status: 'Reviewing' }, { opportunity_id: 'g1', status: 'new' }],
  applications: [{ opportunity_id: 'g2', status: 'DRAFT' }, { opportunity_id: 'g1', status: 'approved' }],
  strategies: [{ opportunity_id: 'g4', status: 'DRAFT' }, { opportunity_id: 'g3', status: 'failed' }, { opportunity_id: 'f1', status: 'DRAFT' }],
};

describe('Government grants home card (issue #503)', () => {
  it('fills the four lists from stored Grants.gov rows only', () => {
    const { lists } = Funding.build(input, now);
    expect(lists.interesting.map((i) => i.id)).toEqual(['g1']);
    expect(lists.new.map((i) => i.id)).toEqual(['g1']);
    expect(lists.saved).toEqual([{ id: 'g3', title: 'Grant g3', funder: 'Funder not recorded', closes: 'no close date' }]);
    expect(lists.started.map((i) => [i.id, i.note])).toEqual([['g2', 'Application draft'], ['g4', 'Strategy waiting for approval']]);
  });
  it('ignores lowercase draft, which the DB does not allow', () => {
    const lower = { ...input, applications: [{ opportunity_id: 'g2', status: 'draft' }], strategies: [{ opportunity_id: 'g4', status: 'draft' }] };
    expect(Funding.build(lower, now).lists.started).toEqual([]);
  });
  it('load reads opportunity, pipeline_status, application_draft and strategy_draft, and throws on an error', async () => {
    const q = (data: unknown, error: unknown = null) => {
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'or', 'order', 'in']) b[m] = vi.fn(() => b);
      b.range = vi.fn(async () => ({ data, error }));
      b.then = (r: (v: unknown) => void) => r({ data, error });
      return b;
    };
    const tables: Record<string, unknown> = { opportunity: opps, pipeline_status: input.pipeline, application_draft: input.applications, strategy_draft: input.strategies };
    const card = await Funding.load({ from: (t: string) => q(tables[t]) } as unknown as SupabaseClient, now);
    expect(card.lists.started).toHaveLength(2);
    const bad = { from: (t: string) => q(tables[t], t === 'strategy_draft' ? { message: 'denied' } : null) } as unknown as SupabaseClient;
    await expect(Funding.load(bad, now)).rejects.toThrow('denied');
  });
});

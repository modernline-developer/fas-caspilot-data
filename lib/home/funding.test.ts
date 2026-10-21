import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Funding, type Opp } from './funding';

const now = new Date('2026-10-21T18:00:00Z');
const o = (id: string, source: string, extra: Partial<Opp> = {}): Opp => ({ id, source, title: `Grant ${id}`, funder: 'HHS', posted_date: '2026-05-01', close_date: '2026-12-01', description: null, ...extra });
const opps = [
  o('g1', 'grants_gov', { title: 'Youth mental health services', posted_date: '2026-10-10' }), o('g2', 'grants_gov', { close_date: '2026-01-01' }),
  o('g3', 'grants_gov', { funder: null, close_date: null }), o('f1', 'foundation_csv', { title: 'Family therapy fund', funder: 'Eccles Foundation' }),
];
const input = { opps, pipeline: [{ opportunity_id: 'g3', status: 'Reviewing' }, { opportunity_id: 'g1', status: 'new' }], applications: [{ opportunity_id: 'g2', status: 'DRAFT' }, { opportunity_id: 'f1', status: 'approved' }], strategies: [{ opportunity_id: 'f1', status: 'draft' }] };

describe('Funding home cards (issue #503)', () => {
  it('splits government and foundation and fills the four lists from stored rows', () => {
    const g = Funding.build(input, 'government', now);
    expect(g.state).toBe('items');
    expect(g.lists.interesting.map((i) => i.id)).toEqual(['g1']);
    expect(g.lists.new.map((i) => i.id)).toEqual(['g1']);
    expect(g.lists.saved).toEqual([{ id: 'g3', title: 'Grant g3', funder: 'Funder not recorded', closes: 'no close date' }]);
    expect(g.lists.started).toEqual([{ id: 'g2', title: 'Grant g2', funder: 'HHS', closes: 'closes Jan 1, 2026', note: 'Application draft' }]);
    const f = Funding.build(input, 'foundation', now);
    expect(f.lists.interesting.map((i) => i.funder)).toEqual(['Eccles Foundation']);
    expect(f.lists.started.map((i) => i.note)).toEqual(['Strategy waiting for approval']);
  });
  it('shows the foundation card as not connected when no foundation rows are stored', () => {
    expect(Funding.build({ ...input, opps: opps.filter((x) => x.source === 'grants_gov') }, 'foundation', now).state).toBe('not-connected');
    expect(Funding.build({ opps: [], pipeline: [], applications: [], strategies: [] }, 'government', now).state).toBe('items');
  });
  it('load reads opportunity, pipeline_status, application_draft and strategy_draft, and throws on an error', async () => {
    const q = (data: unknown, error: unknown = null) => { const b: Record<string, unknown> = {}; for (const m of ['select', 'or', 'order', 'like', 'limit', 'in']) b[m] = vi.fn(() => b); b.range = vi.fn(async () => ({ data, error })); b.then = (r: (v: unknown) => void) => r({ data, error }); return b; };
    const tables: Record<string, unknown> = { opportunity: opps, pipeline_status: input.pipeline, application_draft: input.applications, strategy_draft: input.strategies };
    const [g, f] = await Funding.load({ from: (t: string) => q(tables[t]) } as unknown as SupabaseClient, now);
    expect([g.kind, f.kind, f.state]).toEqual(['government', 'foundation', 'items']);
    await expect(Funding.load({ from: (t: string) => q(tables[t], t === 'strategy_draft' ? { message: 'denied' } : null) } as unknown as SupabaseClient, now)).rejects.toThrow('denied');
  });
});

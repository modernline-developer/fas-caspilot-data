import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { findBySlug, loadDetail, loadGeneralStrategy, toSections } from './detail';

// Synthetic only.
const funder = { id: 'f1', slug: 'test-fund-1a2b3c4d', name: 'Test Fund', type: 'foundation', contact: null, status: 'asked', last_gift_amount: null, last_gift_date: null, notes: null, website_url: null, rss_url: null, updated_at: '2026-10-21' };
const mock = (tables: Record<string, unknown>) => {
  const calls: [string, string, unknown][] = [];
  const q = (t: string) => { const b: Record<string, unknown> = {}; for (const m of ['select', 'order', 'limit']) b[m] = vi.fn(() => b);
    for (const m of ['eq', 'is']) b[m] = vi.fn((k: string, v: unknown) => { calls.push([t, k, v]); return b; });
    b.maybeSingle = vi.fn(async () => ({ data: tables[t] ?? null, error: null })); b.then = (r: (v: unknown) => void) => r({ data: tables[t] ?? [], error: null }); return b; };
  return { calls, client: { from: q } as unknown as SupabaseClient };
};

describe('funder slug lookup (issue #503)', () => {
  it('looks a funder up by slug and refuses malformed slugs without a query', async () => {
    const m = mock({ funder });
    expect(await findBySlug(m.client, 'test-fund-1a2b3c4d')).toEqual(funder);
    expect(m.calls).toEqual([['funder', 'slug', 'test-fund-1a2b3c4d']]);
    for (const bad of ['', 'Test Fund', '../x', 'a'.repeat(101), "x'or'1"]) expect(await findBySlug(m.client, bad)).toBeNull();
    expect(m.calls).toHaveLength(1);
    expect(await findBySlug(mock({}).client, 'nobody-00000000')).toBeNull();
  });
  it('loads detail with updates and a cleaned strategy; general strategy reads funder_id null', async () => {
    const strategy = { summary: 'S', sections: [{ heading: 'H', body_markdown: 'b' }, { heading: 1 }, null], source_doc: 'doc.docx', updated_at: '2026-10-20' };
    const updates = [{ funder_id: 'f1', checked_at: '2026-10-21T13:00:00Z', items: [{ title: 'New round', link: 'https://a.test/1', date: null }] }];
    const d = await loadDetail(mock({ funder, funder_updates: updates, funder_strategies: strategy }).client, funder.slug);
    expect(d?.strategy?.sections).toEqual([{ heading: 'H', body_markdown: 'b' }]);
    expect(d?.updates.map((u) => u.title)).toEqual(['New round']);
    const g = mock({ funder_strategies: strategy });
    await loadGeneralStrategy(g.client);
    expect(g.calls).toEqual([['funder_strategies', 'funder_id', null]]);
    expect(toSections('nope')).toEqual([]);
  });
});

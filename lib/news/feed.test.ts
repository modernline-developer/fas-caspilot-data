import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { feedUrl, loadNews, merge, query, READ_ROWS, TOPICS } from './feed';

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => { throw new Error('no request context'); } }));

const courts = TOPICS[0];

describe('GDELT query building (issue #503)', () => {
  it('groups the OR terms before the qualifier for every topic', () => {
    expect(query(courts)).toBe('("family court" OR "juvenile court" OR custody) Utah sourcelang:english');
    for (const t of TOPICS) expect(query(t)).toMatch(/^\([^()]+( OR [^()]+)+\)( \S+)? sourcelang:english$/);
  });
  it('builds a keyless DOC 2.0 artlist URL', () => {
    const u = new URL(feedUrl(courts));
    expect(u.origin + u.pathname).toBe('https://api.gdeltproject.org/api/v2/doc/doc');
    expect([u.searchParams.get('mode'), u.searchParams.get('format'), u.searchParams.get('query')]).toEqual(['artlist', 'json', query(courts)]);
  });
});

describe('merge', () => {
  it('takes topics in turn without duplicate links or headlines', () => {
    const a = { title: 'A', url: 'u1', source: 's', date: '2026-10-01T00:00:00Z', topic: 't' };
    expect(merge([[a, { ...a, title: 'B', date: '2026-10-02T00:00:00Z' }], [{ ...a, url: 'u2', title: 'b' }, { ...a, url: 'u3', title: 'C' }]], 5).map((i) => i.title)).toEqual(['B', 'C']);
  });
});

/** A mocked Supabase client recording the query; synthetic rows only. */
const db = (rows: object[] | null, error: { message: string } | null = null) => {
  const calls: unknown[][] = [], q = { select: (...a: unknown[]) => (calls.push(['select', ...a]), q), order: (...a: unknown[]) => (calls.push(['order', ...a]), q),
    limit: async (...a: unknown[]) => (calls.push(['limit', ...a]), { data: rows, error }) };
  return { client: { from: (t: string) => (calls.push(['from', t]), q) } as unknown as SupabaseClient, calls };
};
const row = (topic: string, n: number, day: number) => ({ title: `${topic} story ${n}`, url: `https://news.example.test/${encodeURIComponent(topic)}/${n}`, source: 'news.example.test', topic, published_at: `2026-10-${day}T12:00:00+00:00` });

describe('loadNews reads news_item (no GDELT request on the page path)', () => {
  afterEach(() => vi.restoreAllMocks());
  it('queries the newest rows and never calls fetch', async () => {
    const f = vi.spyOn(globalThis, 'fetch'), { client, calls } = db([]);
    await loadNews(client);
    expect(calls).toEqual([['from', 'news_item'], ['select', 'title,url,source,topic,published_at'], ['order', 'published_at', { ascending: false }], ['limit', READ_ROWS]]);
    expect(f).not.toHaveBeenCalled();
  });
  it('shows the latest per topic, newest first, topics in turn', async () => {
    const [courts, custody] = [TOPICS[0]!.topic, TOPICS[1]!.topic];
    const { client } = db([row(courts, 1, 20), row(courts, 2, 19), row(courts, 3, 18), row(custody, 1, 17), row('Retired topic', 1, 21)]);
    const view = await loadNews(client, 3);
    expect(view.state).toBe('items');
    expect(view.items.map((i) => i.title)).toEqual([`${courts} story 1`, `${custody} story 1`, `${courts} story 2`]);
    expect(view.items[0]).toEqual({ title: `${courts} story 1`, url: row(courts, 1, 20).url, source: 'news.example.test', date: '2026-10-20T12:00:00+00:00', topic: courts });
  });
  it('is the empty card with no rows, a query error, or no client', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await loadNews(db([]).client)).toEqual({ state: 'empty', items: [] });
    expect(await loadNews(db(null, { message: 'permission denied' }).client)).toEqual({ state: 'empty', items: [] });
    expect(await loadNews()).toEqual({ state: 'empty', items: [] });
  });
});

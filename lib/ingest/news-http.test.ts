import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FoundationHistoryIngest } from './propublica-http';
import { MAX_BODY_BYTES, MAX_ITEMS, NewsHttp } from './news-http';

const env = { INGEST_TOKEN: 's' }, now = new Date('2026-10-21T13:00:00Z');
const req = (body: unknown, token: string | null = 's'): Request => new Request('http://127.0.0.1/api/ingest/news', {
  method: 'POST', headers: token === null ? {} : { authorization: `Bearer ${token}` }, body: typeof body === 'string' ? body : JSON.stringify(body),
});
const item = (n: number, over: Record<string, unknown> = {}) => ({ url: `https://news.example.test/a/${n}`, title: `Synthetic story ${n}`, source: 'news.example.test', topic: 'Family courts', published_at: '2026-10-20T08:15:00Z', ...over });
const P = '2026-10-20T08:15:00.000Z';
const ok = () => vi.fn().mockResolvedValue({ ingestRunId: 'run-1', rowsLoaded: 1, sourceId: 'src-1' });

afterEach(() => vi.restoreAllMocks());

describe('NewsHttp', () => {
  it('rejects a missing, wrong or unconfigured token before reading the body', async () => {
    const load = ok();
    for (const [t, e] of [[null, env], ['x', env], ['s', {}]] as const) expect((await NewsHttp.handle(req({ items: [] }, t), { env: e, load })).status).toBe(401);
    expect(load).not.toHaveBeenCalled();
  });

  it('upserts normalized rows on url with one ingest run against gdelt-news', async () => {
    const load = ok(), client = {} as SupabaseClient;
    const items = [item(1, { url: 'HTTPS://News.Example.test/a/1', published_at: '2026-10-20T02:15:00-06:00' }), item(2, { title: '  Spaced  ' }), item(1, { title: 'Later copy' })];
    const res = await NewsHttp.handle(req({ items }), { env, client, now, load });
    expect([res.status, await res.json()]).toEqual([200, { ok: true, ingestRunId: 'run-1', rowsLoaded: 1 }]);
    const [c, source, sum, rows, target] = load.mock.calls[0]!;
    expect([c, source, target]).toEqual([client, 'gdelt-news', { table: 'news_item', onConflict: 'url' }]);
    expect(sum).toMatch(/^[0-9a-f]{64}$/);
    expect(rows).toEqual([
      { ...item(1), title: 'Later copy', url: 'https://news.example.test/a/1', published_at: P, fetched_at: now.toISOString() },
      { ...item(2), title: 'Spaced', published_at: P, fetched_at: now.toISOString() },
    ]);
  });

  it.each([
    ['not JSON', '{'],
    ['no items', {}],
    ['extra keys', { items: [], extra: 1 }],
    ['javascript URL', { items: [item(1, { url: 'javascript:alert(1)' })] }],
    ['ftp URL', { items: [item(1, { url: 'ftp://news.example.test/a' })] }],
    ['relative URL', { items: [item(1, { url: '/a/1' })] }],
    ['long URL', { items: [item(1, { url: `https://news.example.test/${'a'.repeat(2048)}` })] }],
    ['blank title', { items: [item(1, { title: '   ' })] }],
    ['long title', { items: [item(1, { title: 't'.repeat(501) })] }],
    ['unknown topic', { items: [item(1, { topic: 'Sports' })] }],
    ['bad date', { items: [item(1, { published_at: '20261020T081500Z' })] }],
    ['too many items', { items: Array.from({ length: MAX_ITEMS + 1 }, (_, n) => item(n)) }],
  ])('answers 400 for %s without loading', async (_, body) => {
    const load = ok();
    expect((await NewsHttp.handle(req(body), { env, now, load })).status).toBe(400);
    expect(load).not.toHaveBeenCalled();
  });

  it('accepts an empty day (a run with no rows) and the item cap', async () => {
    const load = ok();
    expect((await NewsHttp.handle(req({ items: [] }), { env, client: {} as SupabaseClient, now, load })).status).toBe(200);
    expect((await NewsHttp.handle(req({ items: Array.from({ length: MAX_ITEMS }, (_, n) => item(n)) }), { env, client: {} as SupabaseClient, now, load })).status).toBe(200);
    expect(load.mock.calls[1]![3]).toHaveLength(MAX_ITEMS);
  });

  it('logs and alerts a redacted failure, then answers 500 without the cause', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const alertFetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    const e2 = { INGEST_TOKEN: 'not-a-secret', INGEST_ALERT_WEBHOOK_URL: 'https://n8n.example.test/hook' };
    const load = vi.fn().mockRejectedValue(new Error('upsert failed not-a-secret'));
    const res = await NewsHttp.handle(req({ items: [item(1)] }, 'not-a-secret'), { env: e2, client: {} as SupabaseClient, now, load, alertFetch });
    expect([res.status, await res.json()]).toEqual([500, { error: 'ingest failed' }]);
    expect(JSON.stringify(log.mock.calls)).toContain('upsert failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('not-a-secret');
    expect(String(alertFetch.mock.calls[0]?.[1]?.body)).toContain('"source":"gdelt-news"');
  });

  it('records the run, upserts and bumps source freshness through the shared loader', async () => {
    const calls: string[] = [];
    const chain = (table: string): Record<string, unknown> => {
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'insert', 'update', 'upsert']) q[m] = (...a: unknown[]) => { calls.push(`${table}.${m}${m === 'upsert' ? JSON.stringify(a[1]) : ''}`); return q; };
      q.single = async () => ({ data: { id: `${table}-id` }, error: null });
      q.then = (r: (v: unknown) => void) => r({ data: null, error: null });
      return q;
    };
    const client = { from: chain } as unknown as SupabaseClient;
    const res = await NewsHttp.handle(req({ items: [item(1)] }), { env, client, now, load: FoundationHistoryIngest.load.bind(FoundationHistoryIngest) });
    expect(res.status).toBe(200);
    expect(calls).toEqual(expect.arrayContaining(['ingest_run.insert', 'news_item.upsert{"onConflict":"url"}', 'ingest_run.update', 'source_registry.update']));
  });

  describe('body size limit (512 KB)', () => {
    const big = JSON.stringify({ items: [item(1, { title: 'x'.repeat(MAX_BODY_BYTES) })] });
    const stream = (text: string) => new ReadableStream<Uint8Array>({ start(c) { const b = new TextEncoder().encode(text); for (let i = 0; i < b.length; i += 65536) c.enqueue(b.slice(i, i + 65536)); c.close(); } });
    const raw = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://127.0.0.1/api/ingest/news', { method: 'POST', headers: { authorization: 'Bearer s', ...headers }, body, duplex: 'half' } as RequestInit);
    it('413 when Content-Length is over the limit, before reading', async () => {
      const load = ok();
      const res = await NewsHttp.handle(raw('{"items":[]}', { 'content-length': String(MAX_BODY_BYTES + 1) }), { env, now, load });
      expect([res.status, await res.json()]).toEqual([413, { error: 'payload too large' }]);
      expect(load).not.toHaveBeenCalled();
    });
    it('413 when a streamed body without Content-Length passes the limit', async () => {
      const load = ok(), r = raw(stream(big));
      expect(r.headers.get('content-length')).toBeNull();
      expect((await NewsHttp.handle(r, { env, now, load })).status).toBe(413);
      expect(load).not.toHaveBeenCalled();
    });
    it('413 when Content-Length lies (claims small, sends more)', async () => {
      const load = ok();
      expect((await NewsHttp.handle(raw(stream(big), { 'content-length': '20' }), { env, now, load })).status).toBe(413);
      expect(load).not.toHaveBeenCalled();
    });
    it('accepts a streamed body under the limit and still checks the token first', async () => {
      const load = ok();
      expect((await NewsHttp.handle(raw(stream(JSON.stringify({ items: [item(1)] }))), { env, client: {} as SupabaseClient, now, load })).status).toBe(200);
      expect((await NewsHttp.handle(new Request('http://127.0.0.1/api/ingest/news', { method: 'POST', headers: { 'content-length': String(MAX_BODY_BYTES + 1) } }), { env, load })).status).toBe(401);
    });
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { latestUpdates } from './funder';
import { contentHash, isFeed, parseFeed, parsePage, robotsAllows, runWatch, USER_AGENT } from './watch';
import { handleFunderWatch } from './watch-http';

// Mocks only: no request reaches a real donor site. Hosts are .test.
const RSS = '<?xml version="1.0"?><rss><channel><item><title>Grant round &amp; dates</title><link>https://a.test/p/1</link><pubDate>Tue, 20 Oct 2026 15:00:00 GMT</pubDate></item><item><title>Bad</title><link>javascript:x</link></item></channel></rss>';
const ATOM = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title><![CDATA[Annual report]]></title><link href="/news/2"/><updated>2026-10-01T00:00:00Z</updated></entry></feed>';
const HTML = '<html><head><title>Home | Test Fund</title><script>var h="<h2><a href=/x>no</a></h2>"</script></head><body><h2><a href="/news/a">Spring <b>grants</b> open</a></h2><h3>Plain</h3></body></html>';

describe('watch parsing (issue #503)', () => {
  it('reads RSS and Atom items with absolute http(s) links and dates', () => {
    expect(parseFeed(RSS, 'https://a.test/feed')).toEqual([{ title: 'Grant round & dates', link: 'https://a.test/p/1', date: '2026-10-20T15:00:00.000Z' }]);
    expect(parseFeed(ATOM, 'https://b.test/atom')).toEqual([{ title: 'Annual report', link: 'https://b.test/news/2', date: '2026-10-01T00:00:00.000Z' }]);
  });
  it('reads linked headings from a page, ignoring scripts, else the page title', () => {
    expect(parsePage(HTML, 'https://c.test/')).toEqual([{ title: 'Spring grants open', link: 'https://c.test/news/a', date: null }]);
    expect(parsePage('<title>Only title</title>', 'https://c.test/')).toEqual([{ title: 'Only title', link: 'https://c.test/', date: null }]);
    expect([isFeed('application/rss+xml', ''), isFeed('text/html', RSS), isFeed('text/html', HTML)]).toEqual([true, true, false]);
  });
  it('hashes titles and links only, so markup churn is not a change', () => {
    expect(contentHash(parsePage(HTML, 'https://c.test/'))).toBe(contentHash(parsePage(HTML.replace('<b>', '<i>').replace('</b>', '</i>'), 'https://c.test/')));
    expect(contentHash([{ title: 'a', link: 'https://x', date: null }])).not.toBe(contentHash([{ title: 'b', link: 'https://x', date: null }]));
  });
});

describe('robots.txt', () => {
  const R = 'User-agent: *\nDisallow: /private\nAllow: /private/news\n\nUser-agent: BadBot\nDisallow: /\n';
  it('applies the * group with longest-match and Allow on ties', () => {
    expect([robotsAllows(R, '/'), robotsAllows(R, '/private/x'), robotsAllows(R, '/private/news/1')]).toEqual([true, false, true]);
    expect(robotsAllows('', '/anything')).toBe(true);
  });
  it('prefers a group naming our agent, and supports * and $ patterns', () => {
    expect(robotsAllows('User-agent: *\nAllow: /\nUser-agent: FAS Evidence\nDisallow: /\n', '/')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$\n', '/a/report.pdf')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf$\n', '/a/report.pdf?x=1')).toBe(true);
  });
});

const PUB = async () => ['93.184.216.34'];

describe('runWatch', () => {
  const funders = [
    { id: 'f1', org_id: 'o1', website_url: 'https://a.test/', rss_url: 'https://a.test/feed' },
    { id: 'f2', org_id: 'o1', website_url: 'https://a.test/other', rss_url: null },
    { id: 'f3', org_id: 'o1', website_url: 'https://c.test/private/page', rss_url: null },
  ];
  const db = (inserted: unknown[], dup = false) => ({
    from: (t: string) => t === 'funder'
      ? { select: () => ({ or: async () => ({ data: funders, error: null }) }) }
      : { upsert: (row: unknown) => { inserted.push(row); return { select: async () => ({ data: dup ? [] : [{ id: 'u1' }], error: null }) }; } },
  }) as unknown as SupabaseClient;
  const site = vi.fn(async (url: string, init?: RequestInit) => {
    expect((init?.headers as Record<string, string>)['user-agent']).toBe(USER_AGENT);
    expect(init?.signal).toBeDefined();
    if (url.endsWith('/robots.txt')) return new Response(url.includes('c.test') ? 'User-agent: *\nDisallow: /private' : '', { status: 200 });
    return new Response(RSS, { status: 200, headers: { 'content-type': 'application/rss+xml' } });
  });
  it('fetches each host at most once, honours robots, prefers the feed and stores a change', async () => {
    const inserted: unknown[] = [];
    const r = await runWatch(db(inserted), site, new Date('2026-10-21T13:00:00Z'), PUB);
    expect(site.mock.calls.map((c) => c[0])).toEqual(['https://a.test/robots.txt', 'https://a.test/feed', 'https://c.test/robots.txt']);
    expect(r).toEqual({ checked: 1, changed: 1, skipped: [{ funder_id: 'f2', reason: 'host already fetched this run' }, { funder_id: 'f3', reason: 'disallowed by robots.txt' }] });
    expect(inserted[0]).toMatchObject({ funder_id: 'f1', org_id: 'o1', kind: 'feed', source_url: 'https://a.test/feed', items: [{ title: 'Grant round & dates' }] });
  });
  it('an unchanged hash is not a change; a failing site is skipped, not fatal', async () => {
    expect((await runWatch(db([], true), site, undefined, PUB)).changed).toBe(0);
    const down = vi.fn(async (u: string) => (u.endsWith('robots.txt') ? new Response('', { status: 404 }) : new Response('x', { status: 503 })));
    expect((await runWatch(db([]), down, undefined, PUB)).skipped.map((s) => s.reason)).toContain('HTTP 503');
  });
  it('robots.txt 5xx or a network error means disallow all; 4xx means allow (RFC 9309)', async () => {
    const one = [{ id: 'f1', org_id: 'o1', website_url: 'https://a.test/', rss_url: null }];
    const oneDb = { from: (t: string) => t === 'funder' ? { select: () => ({ or: async () => ({ data: one, error: null }) }) }
      : { upsert: () => ({ select: async () => ({ data: [{ id: 'u1' }], error: null }) }) } } as unknown as SupabaseClient;
    const with_ = (robots: () => Promise<Response>) => vi.fn(async (u: string) => (u.endsWith('robots.txt') ? robots() : new Response(RSS, { status: 200 })));
    for (const status of [500, 503]) {
      const f = with_(async () => new Response('', { status }));
      expect((await runWatch(oneDb, f, undefined, PUB)).skipped).toEqual([{ funder_id: 'f1', reason: 'disallowed by robots.txt' }]);
      expect(f).toHaveBeenCalledTimes(1);
    }
    const net = with_(async () => { throw new TypeError('fetch failed'); });
    expect((await runWatch(oneDb, net, undefined, PUB)).skipped).toEqual([{ funder_id: 'f1', reason: 'disallowed by robots.txt' }]);
    for (const status of [401, 403, 404]) expect((await runWatch(oneDb, with_(async () => new Response('', { status })), undefined, PUB)).checked).toBe(1);
  });
  it('the ingest route needs the bearer token', async () => {
    const env = { INGEST_TOKEN: 'not-a-secret' };
    expect((await handleFunderWatch(new Request('http://x', { method: 'POST' }), { env })).status).toBe(401);
    const ok = await handleFunderWatch(new Request('http://x', { method: 'POST', headers: { authorization: 'Bearer not-a-secret' } }), { env, client: db([]), fetcher: site as typeof fetch, lookup: PUB });
    expect(ok.status).toBe(200);
  });
});

describe('latestUpdates', () => {
  it('lists newest items with funder name, link and date, dropping non-http links', () => {
    const rows = [{ funder_id: 'f1', checked_at: '2026-10-21T13:00:00Z', items: [{ title: 'A', link: 'https://a.test/1', date: null }, { title: 'B', link: 'javascript:x', date: null }] },
      { funder_id: 'f2', checked_at: '2026-10-20T13:00:00Z', items: [{ title: 'C', link: 'https://b.test/2', date: '2026-10-19T00:00:00Z' }] }];
    expect(latestUpdates(rows, [{ id: 'f1', name: 'Test Fund' }, { id: 'f2', name: 'Other' }])).toEqual([
      { funder: 'Test Fund', title: 'A', link: 'https://a.test/1', date: '2026-10-21' }, { funder: 'Other', title: 'C', link: 'https://b.test/2', date: '2026-10-19' }]);
  });
});

describe('runWatch limits', () => {
  const PUB = async () => ['93.184.216.34'];
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, org_id: 'o1', website_url: `https://h${i}.test/`, rss_url: null }));
  const db = (data: unknown[]) => ({ from: (t: string) => (t === 'funder' ? { select: () => ({ or: async () => ({ data, error: null }) }) }
    : { upsert: () => ({ select: async () => ({ data: [], error: null }) }) }) }) as unknown as SupabaseClient;
  it('reports Retry-After on 429 and skips a funder whose URL is private', async () => {
    const f = async (u: string) => (u.endsWith('robots.txt') ? new Response('') : new Response('', { status: 429, headers: { 'retry-after': '120' } }));
    const r = await runWatch(db([...rows(1), { id: 'bad', org_id: 'o1', website_url: 'http://169.254.169.254/', rss_url: null }]), f, new Date(), PUB);
    expect(r.skipped).toEqual([{ funder_id: 'f0', reason: 'HTTP 429, retry after 120s' }, { funder_id: 'bad', reason: 'blocked private address' }]);
  });
  it('caps hosts per run so the route stays under its 300 s limit', async () => {
    const r = await runWatch(db(rows(45)), async () => new Response('<title>t</title>'), new Date(), PUB);
    expect(r.checked).toBe(40);
    expect(r.skipped.filter((s) => s.reason.startsWith('run limit')).length).toBe(5);
  });
});

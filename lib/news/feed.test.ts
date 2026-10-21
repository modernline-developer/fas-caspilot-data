import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_TTL_MS, feedUrl, GAP_MS, loadNews, merge, parseGdelt, query, REVALIDATE_SECONDS, resetNewsCache, TOPICS } from './feed';

const courts = TOPICS[0];
const art = (title: string, url: string, seendate = '20261020T150000Z', domain = 'ksl.com') => ({ title, url, seendate, domain });
const body = (...a: object[]) => JSON.stringify({ articles: a });
const ok = (b: string) => ({ ok: true, status: 200, text: async () => b }) as Response;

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

describe('GDELT parsing and title filter', () => {
  it('reads title, url, domain and seendate; drops bad rows and off-topic headlines', () => {
    const items = parseGdelt(body(art('Utah judge rules on custody', 'https://ksl.com/a'), art('Utah Jazz win again', 'https://ksl.com/b'), art('Court date', 'javascript:x'), art('Court news', 'https://x.test/c', 'bad')), courts);
    expect(items).toEqual([{ title: 'Utah judge rules on custody', url: 'https://ksl.com/a', source: 'ksl.com', date: '2026-10-20T15:00:00.000Z', topic: 'Family courts' }]);
  });
  it('throws on GDELT rate-limit text and returns [] with no articles', () => {
    expect(() => parseGdelt('Please limit requests to one every 5 seconds', courts)).toThrow();
    expect(parseGdelt('{}', courts)).toEqual([]);
  });
  it('takes topics in turn without duplicate links or headlines', () => {
    const a = { title: 'A', url: 'u1', source: 's', date: '2026-10-01T00:00:00Z', topic: 't' };
    expect(merge([[a, { ...a, title: 'B', date: '2026-10-02T00:00:00Z' }], [{ ...a, url: 'u2', title: 'b' }, { ...a, url: 'u3', title: 'C' }]], 5).map((i) => i.title)).toEqual(['B', 'C']);
  });
});

describe('loadNews: sequential, cached, never throws', () => {
  beforeEach(() => { resetNewsCache(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  it('runs topics one after another with a 5 s+ gap and a revalidate of a few hours', async () => {
    const log: string[] = [], wait = vi.fn(async (ms: number) => { log.push(`wait ${ms}`); });
    const f = vi.fn(async (u: string) => { log.push('fetch'); return ok(u.includes('Utah') ? body(art('Custody ruling in Utah court', 'https://n.test/1')) : '{}'); });
    const v = await loadNews(f, 8, wait);
    expect(log).toEqual(['fetch', ...TOPICS.slice(1).flatMap(() => [`wait ${GAP_MS}`, 'fetch'])]);
    expect(GAP_MS).toBeGreaterThanOrEqual(5000);
    expect((f.mock.calls[0] as unknown[])[1]).toMatchObject({ next: { revalidate: REVALIDATE_SECONDS } });
    expect(v).toMatchObject({ state: 'items', items: [{ source: 'ksl.com' }] });
  });
  it('is empty when every query fails, then stale after a good run', async () => {
    const none = async () => {};
    const down = vi.fn(async () => { throw new Error('offline'); });
    expect(await loadNews(down, 8, none)).toEqual({ state: 'empty', items: [] });
    expect(await loadNews(down, 8, none)).toEqual({ state: 'empty', items: [] }); // empty result cached: no new queries
    expect(down).toHaveBeenCalledTimes(TOPICS.length);
    const t = Date.now() + EMPTY_TTL_MS + 1;
    vi.spyOn(Date, 'now').mockReturnValue(t);
    await loadNews(vi.fn(async () => ok(body(art('Utah custody court case', 'https://n.test/k')))), 8, none);
    const again = vi.fn(async () => ok('Please limit requests'));
    expect((await loadNews(again, 8, none)).state).toBe('items');
    expect(again).not.toHaveBeenCalled();
    vi.spyOn(Date, 'now').mockReturnValue(t + REVALIDATE_SECONDS * 1000 + 1);
    const v = await loadNews(again, 8, none);
    expect([v.state, v.items[0]?.url]).toEqual(['stale', 'https://n.test/k']);
    vi.restoreAllMocks();
  });
  it('a cold cache waits only briefly, then shows empty while the run finishes in the background', async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const f = vi.fn(async () => ok(body(art('Utah custody court case', 'https://n.test/slow'))));
    const t0 = Date.now();
    expect(await loadNews(f, 8, () => gate, 20)).toEqual({ state: 'empty', items: [] });
    expect(Date.now() - t0).toBeLessThan(1000);
    release();
    await vi.waitFor(async () => expect((await loadNews(f, 8, async () => {}, 20)).state).toBe('items'));
  });
});

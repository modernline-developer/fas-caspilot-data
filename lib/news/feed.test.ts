import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decode, feedUrl, loadNews, merge, parseRss, REVALIDATE_SECONDS, resetNewsCache, TOPICS } from './feed';

const item = (title: string, link: string, date: string, source = 'Deseret News') =>
  `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>${date}</pubDate><source url="https://x.test">${source}</source></item>`;
const rss = (...items: string[]) => `<?xml version="1.0"?><rss><channel><title>t</title>${items.join('')}</channel></rss>`;
const ok = (body: string) => ({ ok: true, status: 200, text: async () => body }) as Response;

describe('news parsing (issue #503)', () => {
  it('reads title, link, source and date and strips the " - Source" suffix', () => {
    const xml = rss(item('Judge &amp; custody &#8217;reform&#x27;', 'https://news.example/a', 'Tue, 20 Oct 2026 15:00:00 GMT'), item('No date', 'https://news.example/b', 'garbage'), item('Bad link', 'javascript:alert(1)', 'Tue, 20 Oct 2026 15:00:00 GMT'));
    expect(parseRss(xml, 'Family courts')).toEqual([{ title: 'Judge & custody \u2019reform\'', url: 'https://news.example/a', source: 'Deseret News', date: '2026-10-20T15:00:00.000Z', topic: 'Family courts' }]);
  });
  it('decodes CDATA and falls back to the title suffix for the source', () => {
    expect(decode('<![CDATA[A &lt;b&gt;]]>')).toBe('A <b>');
    expect(parseRss('<item><title>Story - KSL</title><link>https://k.test/1</link><pubDate>Mon, 19 Oct 2026 00:00:00 GMT</pubDate></item>', 't')[0].source).toBe('KSL');
  });
  it('takes topics in turn, newest first, without duplicate links or headlines', () => {
    const a = { title: 'A', url: 'u1', source: 's', date: '2026-10-01T00:00:00Z', topic: 't' };
    expect(merge([[a, { ...a, title: 'B', date: '2026-10-02T00:00:00Z' }], [{ ...a, url: 'u2', title: 'b' }, { ...a, url: 'u3', title: 'C' }]], 5).map((i) => i.title)).toEqual(['B', 'C'])
    const t = (topic: string, n: number) => Array.from({ length: n }, (_, i) => ({ ...a, url: `${topic}${i}`, title: `${topic}${i}`, topic }));
    expect(merge([t('x', 5), t('y', 1)], 3).map((i) => i.topic)).toEqual(['x', 'y', 'x']);
  });
  it('builds a keyless Google News search URL', () => {
    expect(feedUrl('"family court"')).toBe('https://news.google.com/rss/search?q=%22family%20court%22%20when%3A30d&hl=en-US&gl=US&ceid=US:en');
  });
});

describe('loadNews cache fallback', () => {
  beforeEach(() => { resetNewsCache(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  it('fetches every topic server-side with a revalidate of a few hours', async () => {
    const f = vi.fn(async () => ok(rss(item('Story', 'https://n.test/1', 'Tue, 20 Oct 2026 15:00:00 GMT'))));
    const v = await loadNews(f);
    expect(f).toHaveBeenCalledTimes(TOPICS.length);
    expect((f.mock.calls[0] as unknown[])[1]).toMatchObject({ next: { revalidate: REVALIDATE_SECONDS } });
    expect(REVALIDATE_SECONDS).toBe(10800);
    expect(v).toMatchObject({ state: 'items', items: [{ title: 'Story' }] });
  });
  it('is empty, not a crash, when every feed fails and nothing was cached', async () => {
    expect(await loadNews(vi.fn(async () => { throw new Error('offline'); }))).toEqual({ state: 'empty', items: [] });
    expect(await loadNews(vi.fn(async () => ({ ok: false, status: 503, text: async () => '' }) as Response))).toEqual({ state: 'empty', items: [] });
  });
  it('serves the last good items as stale when the feeds later fail', async () => {
    await loadNews(vi.fn(async () => ok(rss(item('Kept', 'https://n.test/k', 'Tue, 20 Oct 2026 15:00:00 GMT')))));
    const v = await loadNews(vi.fn(async () => ok('<html>not rss</html>')));
    expect(v.state).toBe('stale');
    expect(v.items.map((i) => i.title)).toEqual(['Kept']);
  });
});

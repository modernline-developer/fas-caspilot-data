/** Home dashboard news card (issue #503): free, keyless Google News RSS search feeds, fetched server-side with Next revalidate. Pure parsing;
 * `loadNews` fetches. A failed fetch falls back to the last good items in this server instance, else an empty list; it never throws. */
export type NewsItem = { title: string; url: string; source: string; date: string; topic: string };
export type NewsView = { state: 'items' | 'stale' | 'empty'; items: NewsItem[] };
export const REVALIDATE_SECONDS = 3 * 60 * 60;
/** One keyless feed per topic; `when:30d` keeps results recent. */
export const TOPICS: { topic: string; q: string }[] = [
  { topic: 'Family courts', q: '"family court" Utah OR "juvenile court" Utah OR "Utah custody"' },
  { topic: 'High-conflict custody', q: '"high-conflict custody" OR "high conflict divorce" OR "parenting coordinator"' },
  { topic: 'Court-referred therapy', q: '"court-ordered therapy" OR "court-ordered counseling" OR "reunification therapy"' },
  { topic: 'Family advocacy', q: '"family advocacy" OR "family advocate" nonprofit' },
  { topic: 'Mental health', q: '"children\'s mental health" OR "family therapy" OR "youth mental health"' },
];
export const feedUrl = (q: string): string => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:30d`)}&hl=en-US&gl=US&ceid=US:en`;
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = (s: string): string => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m)).trim();
const tag = (xml: string, name: string): string | null => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : null; };

/** RSS 2.0 `<item>`s to news items; items without a title, an http(s) link or a valid date are dropped. Google appends " - Source" to titles. */
export function parseRss(xml: string, topic: string): NewsItem[] {
  const out: NewsItem[] = [];
  for (const [, body] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = tag(body, 'title'), url = tag(body, 'link'), pub = tag(body, 'pubDate'), time = pub ? Date.parse(pub) : NaN;
    if (!title || !url || !/^https?:\/\//.test(url) || Number.isNaN(time)) continue;
    const source = tag(body, 'source') ?? title.match(/ - ([^-]+)$/)?.[1]?.trim() ?? 'Unknown source';
    out.push({ title: title.endsWith(` - ${source}`) ? title.slice(0, -(source.length + 3)) : title, url, source, date: new Date(time).toISOString(), topic });
  }
  return out;
}
/** Round-robin across topics (each newest first) so one busy topic can't fill the card; one item per URL and per headline, at most `limit`. */
export function merge(lists: NewsItem[][], limit = 8): NewsItem[] {
  const seen = new Set<string>(), queues = lists.map((l) => [...l].sort((a, b) => b.date.localeCompare(a.date))), out: NewsItem[] = [];
  while (out.length < limit && queues.some((q) => q.length)) for (const q of queues) {
    const i = q.shift(); if (!i || out.length >= limit) continue;
    const k = i.title.toLowerCase(); if (seen.has(i.url) || seen.has(k)) continue;
    seen.add(i.url); seen.add(k); out.push(i);
  }
  return out;
}
let lastGood: NewsItem[] = [];
/** Test hook: forget the in-memory fallback. */ export const resetNewsCache = () => { lastGood = []; };
type Fetch = (url: string, init?: RequestInit & { next?: { revalidate: number } }) => Promise<Response>;

export async function loadNews(fetcher: Fetch = fetch, limit = 8): Promise<NewsView> {
  const lists = await Promise.all(TOPICS.map(async ({ topic, q }) => {
    try {
      const res = await fetcher(feedUrl(q), { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseRss(await res.text(), topic);
    } catch (e) {
      console.error('[news] feed failed', { topic, message: e instanceof Error ? e.message : 'unknown' });
      return null;
    }
  }));
  const items = merge(lists.filter((l): l is NewsItem[] => l !== null), limit);
  if (items.length) { lastGood = items; return { state: 'items', items }; }
  return lastGood.length ? { state: 'stale', items: lastGood } : { state: 'empty', items: [] };
}

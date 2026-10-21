/** Home dashboard news card (issue #503): the free, keyless GDELT DOC 2.0 API (terms allow commercial and nonprofit use with credit).
 * GDELT asks for at most one request every 5 seconds, so topics are fetched one after another, never in parallel. Results are cached
 * server-side (Next `revalidate` plus an in-memory last-good copy). Pure parsing and filtering; `loadNews` fetches and never throws. */
export type NewsItem = { title: string; url: string; source: string; date: string; topic: string };
export type NewsView = { state: 'items' | 'stale' | 'empty'; items: NewsItem[] };
export const REVALIDATE_SECONDS = 3 * 60 * 60, GAP_MS = 5_500;
/** Empty or failed runs are cached briefly so visitors do not re-pay the paced queries; a render waits at most FIRST_WAIT_MS. */
export const EMPTY_TTL_MS = 20 * 60 * 1000, FIRST_WAIT_MS = 2_500, QUERY_TIMEOUT_MS = 6_000;
/** Grouped OR terms, then the qualifier: GDELT reads `(a OR b) c` as "a or b, and c". `title` is the light headline filter. */
export type Topic = { topic: string; terms: string[]; and?: string; title: RegExp };
export const TOPICS: Topic[] = [
  { topic: 'Family courts', terms: ['"family court"', '"juvenile court"', 'custody'], and: 'Utah', title: /court|custody|judge|juvenile/i },
  { topic: 'High-conflict custody', terms: ['"high-conflict custody"', '"high conflict divorce"', '"parenting coordinator"', '"custody battle"'], title: /custody|divorce|parent/i },
  { topic: 'Court-referred therapy', terms: ['"court-ordered therapy"', '"court-ordered counseling"', '"reunification therapy"'], title: /therap|counsel|court/i },
  { topic: 'Family advocacy', terms: ['"family advocacy"', '"family advocate"', '"child advocacy"'], title: /advoca|famil|child/i },
  { topic: 'Mental health', terms: ['"children\'s mental health"', '"youth mental health"', '"family therapy"'], and: 'sourcecountry:US', title: /mental|therap|youth|child/i },
];
export const query = (t: Topic): string => `(${t.terms.join(' OR ')})${t.and ? ` ${t.and}` : ''} sourcelang:english`;
export const feedUrl = (t: Topic): string =>
  `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query(t))}&mode=artlist&format=json&maxrecords=25&timespan=30d&sort=datedesc`;
/** GDELT `seendate` is `YYYYMMDDTHHMMSSZ`. */
const isoOf = (s: string): string | null => { const m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z` : null; };

/** GDELT `artlist` JSON to items; drops rows without a title, an http(s) URL or a valid date, and headlines that miss the topic filter. */
export function parseGdelt(body: string, t: Topic): NewsItem[] {
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new Error('not JSON (rate limited or error text)'); }
  const rows = (data as { articles?: unknown }).articles;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r: Record<string, unknown>) => {
    const title = typeof r.title === 'string' ? r.title.trim() : '', url = typeof r.url === 'string' ? r.url : '', date = typeof r.seendate === 'string' ? isoOf(r.seendate) : null;
    if (!title || !/^https?:\/\//.test(url) || !date || !t.title.test(title)) return [];
    return [{ title, url, source: typeof r.domain === 'string' && r.domain ? r.domain : new URL(url).hostname, date, topic: t.topic }];
  });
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
let lastGood: NewsItem[] = [], lastAt = 0, running: Promise<NewsItem[]> | null = null;
/** Test hook: forget the in-memory cache. */ export const resetNewsCache = () => { lastGood = []; lastAt = 0; running = null; };
type Fetch = (url: string, init?: RequestInit & { next?: { revalidate: number } }) => Promise<Response>;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchAllTopics(fetcher: Fetch = fetch, limit = 8, wait: (ms: number) => Promise<unknown> = pause): Promise<NewsItem[]> {
  const lists: NewsItem[][] = [];
  for (const [i, t] of TOPICS.entries()) {
    if (i > 0) await wait(GAP_MS);
    try {
      const res = await fetcher(feedUrl(t), { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(QUERY_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      lists.push(parseGdelt(await res.text(), t));
    } catch (e) {
      console.error('[news] GDELT query failed', { topic: t.topic, message: e instanceof Error ? e.message : 'unknown' });
    }
  }
  const items = merge(lists, limit);
  if (items.length) lastGood = items;
  lastAt = Date.now();
  return items;
}
/** Fresh items (< revalidate) or a recent empty run (< EMPTY_TTL_MS) are served without any request. Otherwise a refresh runs in the
 * background: older items are served at once; with nothing cached the render waits at most FIRST_WAIT_MS, then shows the empty card. */
export async function loadNews(fetcher: Fetch = fetch, limit = 8, wait: (ms: number) => Promise<unknown> = pause, firstWait = FIRST_WAIT_MS): Promise<NewsView> {
  const age = Date.now() - lastAt;
  if (lastAt && age < (lastGood.length ? REVALIDATE_SECONDS * 1000 : EMPTY_TTL_MS)) return lastGood.length ? { state: 'items', items: lastGood } : { state: 'empty', items: [] };
  const run: Promise<NewsItem[]> = running ?? (running = fetchAllTopics(fetcher, limit, wait).finally(() => { running = null; }));
  void run.catch(() => {});
  if (lastGood.length) return { state: 'stale', items: lastGood };
  const items = await Promise.race([run, new Promise<NewsItem[]>((r) => setTimeout(() => r([]), firstWait))]);
  return items.length ? { state: 'items', items } : { state: 'empty', items: [] };
}

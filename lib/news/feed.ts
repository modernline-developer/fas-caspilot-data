import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/** Home dashboard news card (issue #503). n8n (`n8n/news-daily.json`) runs the GDELT DOC 2.0 topic queries below once a day and POSTs the
 * stories to /api/ingest/news, which stores them in `news_item`. The card only reads that table: no GDELT request on the page path. */
export type NewsItem = { title: string; url: string; source: string; date: string; topic: string };
export type NewsView = { state: 'items' | 'empty'; items: NewsItem[] };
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
/** Rows read per load: enough for every topic's newest few even when one topic is busy. */
export const READ_ROWS = 100;
type Row = { title: string; url: string; source: string; topic: string; published_at: string };
/** Newest `news_item` rows, grouped by topic and merged round-robin (each topic newest first). Never throws: an error or no rows is the empty card. */
export async function loadNews(client?: SupabaseClient, limit = 8): Promise<NewsView> {
  try {
    const db = client ?? (await createClient());
    if (!db) return { state: 'empty', items: [] };
    const { data, error } = await db.from('news_item').select('title,url,source,topic,published_at').order('published_at', { ascending: false }).limit(READ_ROWS);
    if (error) throw new Error(error.message);
    const byTopic = new Map<string, NewsItem[]>();
    for (const r of (data ?? []) as Row[]) byTopic.set(r.topic, [...(byTopic.get(r.topic) ?? []), { title: r.title, url: r.url, source: r.source, date: r.published_at, topic: r.topic }]);
    const items = merge(TOPICS.map((t) => byTopic.get(t.topic) ?? []), limit);
    return items.length ? { state: 'items', items } : { state: 'empty', items: [] };
  } catch (e) {
    console.error('[news] news_item read failed', { message: e instanceof Error ? e.message : 'unknown' });
    return { state: 'empty', items: [] };
  }
}

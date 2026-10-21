/** Funders daily watch (issue #503): one polite request per site per run to each funder's RSS/Atom feed, else its website page. Titles and links
 * are extracted and hashed; a new hash is stored in `funder_updates` as a change. robots.txt is honoured (it is fetched once per host per run, the
 * only other request). Pure parsing, robots and hashing; `runWatch` does the I/O with injected fetch and client. */
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pinnedFetch, readCapped, safeGet, systemLookup, type Lookup } from './safe-fetch';

export const USER_AGENT = 'FAS Evidence funder watch (Family Advocacy Services nonprofit; contact via fas-evidence.vercel.app)';
export const TIMEOUT_MS = 10_000, MAX_ITEMS = 10, MAX_BYTES = 1_000_000;
/** Route limit is 300 s: fetch at most MAX_PER_RUN hosts and stop at BUDGET_MS; the start rotates daily so every funder is reached. */
export const MAX_PER_RUN = 40, BUDGET_MS = 240_000;
export type UpdateItem = { title: string; link: string; date: string | null };
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** CDATA and HTML entities to text. */
export const decode = (s: string): string => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));

const tag = (xml: string, name: string): string | null => { const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')); return m ? decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : null; };
const abs = (href: string, base: string): string | null => { try { const u = new URL(decode(href), base); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
const iso = (s: string | null): string | null => { const t = s ? Date.parse(s) : NaN; return Number.isNaN(t) ? null : new Date(t).toISOString(); };

/** RSS 2.0 `<item>` or Atom `<entry>` → items (title, absolute http(s) link, date when given). */
export function parseFeed(xml: string, base: string): UpdateItem[] {
  const out: UpdateItem[] = [];
  for (const [, body] of xml.matchAll(/<(?:item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|entry)>/gi)) {
    const title = tag(body, 'title'), href = body.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? tag(body, 'link'), link = href ? abs(href, base) : null;
    if (title && link) out.push({ title, link, date: iso(tag(body, 'pubDate') ?? tag(body, 'updated') ?? tag(body, 'published')) });
  }
  return out.slice(0, MAX_ITEMS);
}
/** A web page → linked headings (`<h1-4>` holding an `<a href>`), else the page title. Scripts and styles are ignored. */
export function parsePage(html: string, base: string): UpdateItem[] {
  const clean = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ''), out: UpdateItem[] = [];
  for (const [, inner] of clean.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)) {
    const a = inner.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i), link = a ? abs(a[1], base) : null, title = a ? decode(a[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
    if (link && title && !out.some((x) => x.link === link)) out.push({ title, link, date: null });
  }
  const t = tag(clean, 'title');
  return (out.length ? out : t ? [{ title: t, link: base, date: null }] : []).slice(0, MAX_ITEMS);
}
export const isFeed = (contentType: string, body: string): boolean => /xml|rss|atom/i.test(contentType) || /^\s*(<\?xml[^>]*>\s*)?<(rss|feed)[\s>]/i.test(body);
/** Hash of the extracted titles and links (not the raw page), so ads, timestamps and markup churn do not count as a change. */
export const contentHash = (items: UpdateItem[]): string => createHash('sha256').update(JSON.stringify(items.map((i) => [i.title, i.link]))).digest('hex');

/** robots.txt rules for our agent: the group naming "fas evidence" if any, else `*`. Longest matching rule wins; Allow wins a tie. */
export function robotsAllows(robots: string, path: string, agent = 'fas evidence'): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let cur: (typeof groups)[number] | null = null, lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(), m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') { if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] })); cur.agents.push(val.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (cur && (key === 'allow' || key === 'disallow') && val) cur.rules.push([key === 'allow', val]);
  }
  const group = groups.find((g) => g.agents.some((a) => a !== '*' && agent.includes(a))) ?? groups.find((g) => g.agents.includes('*'));
  const match = (rule: string) => new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`).test(path);
  const hits = (group?.rules ?? []).filter(([, r]) => match(r)).sort((a, b) => b[1].length - a[1].length || Number(b[0]) - Number(a[0]));
  return hits.length ? hits[0][0] : true;
}

type FunderRow = { id: string; org_id: string; website_url: string | null; rss_url: string | null };
export type WatchResult = { checked: number; changed: number; skipped: { funder_id: string; reason: string }[] };
const INIT: RequestInit = { headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/atom+xml, text/html;q=0.9, */*;q=0.5' } };
const get = (f: Fetch, url: string, lookup: Lookup) => safeGet(f, url, { ...INIT, signal: AbortSignal.timeout(TIMEOUT_MS) }, lookup);
const retryAfter = (r: Response): string => { const v = r.headers.get('retry-after'); return v ? `, retry after ${/^\d+$/.test(v) ? `${v}s` : v}` : ''; };

/** One run over every funder with a URL. Per host: robots.txt once, then at most one content request; later funders on that host wait for tomorrow. */
export async function runWatch(client: SupabaseClient, fetcher: Fetch = pinnedFetch, now = new Date(), lookup: Lookup = systemLookup, clock = Date.now): Promise<WatchResult> {
  const res = await client.from('funder').select('id,org_id,website_url,rss_url').or('website_url.not.is.null,rss_url.not.is.null');
  if (res.error) throw new Error(res.error.message);
  const robots = new Map<string, string | null>(), used = new Set<string>(), out: WatchResult = { checked: 0, changed: 0, skipped: [] };
  const skip = (funder_id: string, reason: string) => out.skipped.push({ funder_id, reason });
  const rows = (res.data ?? []) as FunderRow[], start = rows.length > MAX_PER_RUN ? (Math.floor(now.getTime() / 86_400_000) * MAX_PER_RUN) % rows.length : 0, t0 = clock();
  for (const f of [...rows.slice(start), ...rows.slice(0, start)]) {
    const url = f.rss_url ?? f.website_url!, u = new URL(url);
    if (used.has(u.host)) { skip(f.id, 'host already fetched this run'); continue; }
    if (used.size >= MAX_PER_RUN || clock() - t0 > BUDGET_MS) { skip(f.id, 'run limit reached; later run'); continue; }
    used.add(u.host);
    try {
      if (!robots.has(u.host)) {
        // RFC 9309 2.3.1: 2xx = rules; 4xx (or other) = no rules (allow); 5xx or unreachable = complete disallow (null).
        const r = await get(fetcher, `${u.origin}/robots.txt`, lookup).catch((e: Error) => (/^blocked/.test(e.message) ? Promise.reject(e) : null));
        robots.set(u.host, !r || r.res.status >= 500 ? null
          : r.res.ok ? await readCapped(r.res, 100_000) : '');
      }
      const rules = robots.get(u.host)!;
      if (rules === null || !robotsAllows(rules, u.pathname + u.search)) { skip(f.id, 'disallowed by robots.txt'); continue; }
      const { res: page } = await get(fetcher, url, lookup);
      if (!page.ok) { skip(f.id, `HTTP ${page.status}${page.status === 429 ? retryAfter(page) : ''}`); continue; }
      const body = await readCapped(page, MAX_BYTES), feed = isFeed(page.headers.get('content-type') ?? '', body);
      const items = feed ? parseFeed(body, url) : parsePage(body, url), hash = contentHash(items);
      out.checked++;
      if (!items.length) continue;
      const ins = await client.from('funder_updates').upsert({ org_id: f.org_id, funder_id: f.id, source_url: url, kind: feed ? 'feed' : 'page', content_hash: hash, items, checked_at: now.toISOString() },
        { onConflict: 'funder_id,content_hash', ignoreDuplicates: true }).select('id');
      if (ins.error) throw new Error(ins.error.message);
      if (ins.data?.length) out.changed++;
    } catch (e) { skip(f.id, e instanceof Error ? e.message.slice(0, 120) : 'failed'); }
  }
  return out;
}

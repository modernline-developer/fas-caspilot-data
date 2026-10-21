import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { IngestAlert } from '../../packages/ingest/ingest-alert';
import { TOPICS } from '../news/feed';
import { FoundationHistoryIngest } from './propublica-http';
import { SahieHttp } from './sahie-http';

export const MAX_ITEMS = 200, MAX_BODY_BYTES = 512 * 1024;
class TooLarge extends Error {}
/** Reads the body as UTF-8, stopping once it passes `max` bytes, whatever Content-Length claims. */
export async function readCapped(request: Request, max = MAX_BODY_BYTES): Promise<string> {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > max) throw new TooLarge();
  if (!request.body) return '';
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); throw new TooLarge(); }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
const httpUrl = z.string().trim().max(2048).transform((s, ctx) => {
  try { const u = new URL(s); if (u.protocol === 'http:' || u.protocol === 'https:') return u.href; } catch { /* reported below */ }
  ctx.addIssue({ code: 'custom', message: 'url must be http(s)' }); return z.NEVER;
});
const item = z.object({
  url: httpUrl,
  title: z.string().trim().min(1).max(500),
  source: z.string().trim().min(1).max(200),
  topic: z.enum(TOPICS.map((t) => t.topic) as [string, ...string[]]),
  published_at: z.iso.datetime({ offset: true }),
}).strict();
export const NewsBody = z.object({ items: z.array(item).max(MAX_ITEMS) }).strict();
export type NewsRow = z.infer<typeof item> & { fetched_at: string };
export type NewsHttpDeps = { env?: Record<string, string | undefined>; client?: SupabaseClient; now?: Date; alertFetch?: typeof fetch; load?: typeof FoundationHistoryIngest.load };

/** n8n entry (daily): bearer INGEST_TOKEN (fail-closed) → zod body → upsert news_item on the normalized url, one ingest_run, gdelt-news freshness. */
export class NewsHttp {
  static readonly SOURCE_NAME = 'gdelt-news';
  /** One row per normalized URL (the last one wins), so a single upsert never touches a row twice. */
  static rows(items: z.infer<typeof item>[], now: Date): NewsRow[] {
    const byUrl = new Map<string, NewsRow>();
    for (const i of items) byUrl.set(i.url, { ...i, published_at: new Date(i.published_at).toISOString(), fetched_at: now.toISOString() });
    return [...byUrl.values()];
  }
  static checksum(rows: NewsRow[]): string {
    return createHash('sha256').update(JSON.stringify(rows.map((r) => [r.url, r.title, r.topic, r.published_at]).sort())).digest('hex');
  }
  static async handle(request: Request, deps: NewsHttpDeps = {}): Promise<Response> {
    const env = deps.env ?? process.env, source = NewsHttp.SOURCE_NAME;
    if (!SahieHttp.tokenOk(request, env)) return Response.json({ error: 'unauthorized' }, { status: 401 });
    let rows: NewsRow[];
    try {
      let text: string;
      try { text = await readCapped(request); } catch (e) {
        if (e instanceof TooLarge) return Response.json({ error: 'payload too large' }, { status: 413 });
        throw e;
      }
      const parsed = NewsBody.safeParse(JSON.parse(text) as unknown);
      if (!parsed.success) return Response.json({ error: 'bad request', issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message })) }, { status: 400 });
      rows = NewsHttp.rows(parsed.data.items, deps.now ?? new Date());
    } catch {
      return Response.json({ error: 'bad request' }, { status: 400 });
    }
    try {
      const load = deps.load ?? FoundationHistoryIngest.load.bind(FoundationHistoryIngest);
      const r = await load(deps.client ?? SahieHttp.db(env), source, NewsHttp.checksum(rows), rows, { table: 'news_item', onConflict: 'url' });
      return Response.json({ ok: true, ingestRunId: r.ingestRunId, rowsLoaded: r.rowsLoaded });
    } catch (e) {
      const payload = SahieHttp.payload(source, e, env);
      console.error('[ingest] failed', { source, sourceId: source, stage: 'run', message: payload.error, ingestRunId: payload.ingestRunId });
      await IngestAlert.notify(payload, env, deps.alertFetch);
      return Response.json({ error: 'ingest failed' }, { status: 500 });
    }
  }
}

// F-504c: n8n entry for the weekly fit-score recompute. Token auth is fail-closed; no FAS client data passes through here.
import type { SupabaseClient } from '@supabase/supabase-js';
import { IngestAlert } from '../../packages/ingest/ingest-alert';
import { RateLimiter } from '../ingest/rate-limit';
import { SahieHttp } from '../ingest/sahie-http';
import { WinnerProfileHttp } from '../ingest/winner-profile-http';
import { ProPublica } from '../../packages/ingest/propublica';
import { AwardAbstracts } from './award-abstract';
import { MatchQuery } from './match-query';

export type AbstractsRefresh = { opportunities: number; fetched: number; failed: number };
export type RecomputeResult = { org_id: string; scored: number; config_id: string | null; reason?: string; abstracts?: AbstractsRefresh; profiles?: AbstractsRefresh };
export type RecomputeDeps = { env?: Record<string, string | undefined>; now?: Date; client?: SupabaseClient; recompute?: typeof MatchQuery.recompute;
  refresh?: (opportunityId: string) => Promise<{ fetched: number } | null>; refreshProfiles?: (opportunityId: string) => Promise<{ fetched: number } | null> };
const SOURCE = 'grants-recompute';
/** Best open matches whose past winners' abstracts and Form 990 profiles are refreshed after each weekly run (30-day caches; polite rate limits). */
export const ABSTRACTS_TOP = 3;

export class RecomputeHttp {
  /** Body is optional; `{ org_id }` narrows the run to one org. Anything else is a 400. */
  static readOrgId(text: string): string | undefined {
    if (text.length === 0) return undefined;
    const body = JSON.parse(text) as unknown;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('body');
    if (!('org_id' in body) || body.org_id === undefined) return undefined;
    if (typeof body.org_id !== 'string' || body.org_id.length === 0) throw new Error('org_id');
    return body.org_id;
  }

  /** One org when the body names it, otherwise every row in `org` (service role; RLS does not narrow this). */
  static async orgIds(client: SupabaseClient, orgId?: string): Promise<string[]> {
    if (orgId !== undefined) return [orgId];
    const { data, error } = await client.from('org').select('id');
    if (error) throw new Error(error.message);
    return ((data ?? []) as { id: string }[]).map((o) => o.id);
  }

  static async run(orgId: string | undefined, deps: RecomputeDeps): Promise<RecomputeResult[]> {
    const env = deps.env ?? process.env;
    const client = deps.client ?? SahieHttp.db(env);
    const now = deps.now ?? new Date();
    const recompute = deps.recompute ?? MatchQuery.recompute.bind(MatchQuery);
    const out: RecomputeResult[] = [];
    // #402's beforeDraft: never throws, capped per opportunity; anything but "done" counts as failed.
    const refresh = deps.refresh ?? ((oppId: string) => AwardAbstracts.beforeDraft(oppId, { env, client, now }).then((p) => (p.status === 'done' ? { fetched: p.fetched } : null)));
    // One ProPublica limiter for the whole run (30/min across every opportunity); the weekly path may wait out the minute, a draft may not.
    const limiter = new RateLimiter({ perMinute: ProPublica.PER_MINUTE });
    const refreshProfiles = deps.refreshProfiles ?? ((oppId: string) => WinnerProfileHttp.refresh(oppId, { env, client, now, limiter, timeoutMs: 120_000 }));
    for (const id of await RecomputeHttp.orgIds(client, orgId)) {
      const r = await recompute(client, id, now);
      const top = r.configId && !r.reason ? await RecomputeHttp.refreshTop(client, id, r.configId, now, { abstracts: refresh, profiles: refreshProfiles }) : undefined;
      out.push({ org_id: id, scored: r.scored, config_id: r.configId, ...(r.reason ? { reason: r.reason } : {}), ...(top ?? {}) });
    }
    return out;
  }

  /** F-506b/c: abstracts and winner profiles follow the matches. The top scored rows written by this run (score > 0) get each refresh; a failure is counted, never fatal. */
  static async refreshTop<K extends string>(client: SupabaseClient, orgId: string, configId: string, now: Date, refreshers: Record<K, NonNullable<RecomputeDeps['refresh']>>): Promise<Record<K, AbstractsRefresh>> {
    const kinds = Object.keys(refreshers) as K[], counts = () => Object.fromEntries(kinds.map((k) => [k, { opportunities: 0, fetched: 0, failed: 0 }])) as Record<K, AbstractsRefresh>;
    let top: { opportunity_id: string }[];
    try {
      const { data, error } = await client.from('match_result').select('opportunity_id').eq('org_id', orgId).eq('config_id', configId)
        .gte('computed_at', now.toISOString()).gt('score', 0).order('score', { ascending: false }).limit(ABSTRACTS_TOP);
      if (error) throw new Error(error.message);
      top = (data ?? []) as { opportunity_id: string }[];
    } catch {
      console.error('[grants] top matches query failed; abstracts and winner profiles not refreshed');
      const out = counts();
      for (const k of kinds) out[k].failed = 1;
      return out;
    }
    const out = counts();
    for (const { opportunity_id } of top) {
      for (const k of kinds) {
        const r = await refreshers[k](opportunity_id);
        if (r) { out[k].opportunities++; out[k].fetched += r.fetched; } else out[k].failed++;
      }
    }
    return out;
  }

  /** auth → body → recompute per org. Failures log a redacted message (env values scrubbed) and return a generic 500. */
  static async handle(request: Request, deps: RecomputeDeps = {}): Promise<Response> {
    const env = deps.env ?? process.env;
    if (!SahieHttp.tokenOk(request, env)) return Response.json({ error: 'unauthorized' }, { status: 401 });
    let orgId: string | undefined;
    try {
      orgId = RecomputeHttp.readOrgId(await request.text());
    } catch (e) {
      console.error('[grants] recompute failed', { stage: 'request', message: IngestAlert.payload(SOURCE, e, env).error });
      return Response.json({ error: 'bad request' }, { status: 400 });
    }
    try {
      return Response.json({ results: await RecomputeHttp.run(orgId, deps) });
    } catch (e) {
      console.error('[grants] recompute failed', { stage: 'run', message: IngestAlert.payload(SOURCE, e, env).error });
      return Response.json({ error: 'recompute failed' }, { status: 500 });
    }
  }
}

import type { SupabaseClient } from '@supabase/supabase-js';
import { SahieHttp } from '../ingest/sahie-http';
import { pinnedFetch, type Lookup } from './safe-fetch';
import { runWatch } from './watch';

/** POST /api/ingest/funder-watch: bearer INGEST_TOKEN (fail-closed, same as every ingest route), service-role client; called daily by n8n. */
export async function handleFunderWatch(request: Request, deps: { env?: Record<string, string | undefined>; client?: SupabaseClient; fetcher?: typeof fetch; lookup?: Lookup } = {}): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!SahieHttp.tokenOk(request, env)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return Response.json(await runWatch(deps.client ?? SahieHttp.db(env), deps.fetcher ?? pinnedFetch, new Date(), deps.lookup), { status: 200 });
  } catch (e) {
    console.error('[funder-watch] failed', { message: e instanceof Error ? e.message : 'unknown' });
    return Response.json({ error: 'funder watch failed' }, { status: 500 });
  }
}

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertLocalSupabase } from '../../lib/db/local-pg';

// news_item: global GDELT stories, read by admin, staff and board_viewer (like source_registry); no client writes. Synthetic rows, removed afterwards.
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing ${k}. Run pnpm test:db.`); return v; };
const API = env('SUPABASE_URL'), ANON = env('SUPABASE_ANON_KEY'), SVC = env('SUPABASE_SERVICE_ROLE_KEY');
assertLocalSupabase(API, env('SUPABASE_DB_URL'));
const EMAIL = { admin: 'admin@example.test', staff: 'staff@example.test', board_viewer: 'board@example.test', 'other-admin': 'other-admin@example.test', 'no-role': 'norole@example.test' };
type Actor = keyof typeof EMAIL | 'anon';
const ACTORS: Actor[] = ['anon', 'admin', 'staff', 'board_viewer', 'other-admin', 'no-role'];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(API, SVC, opts), clients = {} as Record<Actor, SupabaseClient>;
const row = (slug: string) => ({ url: `https://news.example.test/${slug}`, title: `Synthetic ${slug}`, source: 'news.example.test', topic: 'Family courts', published_at: '2026-10-20T12:00:00Z' });
const reads = (a: Actor) => a !== 'anon' && a !== 'no-role';
let ID = '';

beforeAll(async () => {
  for (const a of ACTORS) {
    const c = createClient(API, ANON, opts);
    if (a !== 'anon') { const { error } = await c.auth.signInWithPassword({ email: EMAIL[a], password: 'testpass123' }); if (error) throw error; }
    clients[a] = c;
  }
  ID = (await svc.from('news_item').upsert(row('ni-seed'), { onConflict: 'url' }).select('id').single()).data!.id as string;
});
afterAll(async () => { await svc.from('news_item').delete().like('url', 'https://news.example.test/ni-%'); });

describe('news_item', () => {
  it('upsert on url keeps one row and updates the title', async () => {
    await svc.from('news_item').upsert({ ...row('ni-seed'), title: 'Synthetic changed' }, { onConflict: 'url' });
    const { data } = await svc.from('news_item').select('id,title').eq('url', row('ni-seed').url);
    expect(data).toEqual([{ id: ID, title: 'Synthetic changed' }]);
  });
  it('rejects non-http URLs and blank titles', async () => {
    expect((await svc.from('news_item').insert({ ...row('x'), url: 'javascript:alert(1)' })).error).not.toBeNull();
    expect((await svc.from('news_item').insert({ ...row('ni-blank'), title: '  ' })).error).not.toBeNull();
  });
  it('gdelt-news is registered as a daily source', async () => {
    const { data } = await svc.from('source_registry').select('cadence,status').eq('name', 'gdelt-news').single();
    expect(data).toEqual({ cadence: 'daily', status: 'active' });
  });
  it.each(ACTORS)('%s: reads only as an app role; never writes', async (a) => {
    expect(((await clients[a].from('news_item').select('id').eq('id', ID)).data?.length ?? 0) > 0).toBe(reads(a));
    await clients[a].from('news_item').insert(row(`ni-ins-${a}`));
    expect((await svc.from('news_item').select('id').eq('url', row(`ni-ins-${a}`).url)).data).toEqual([]);
    const { data } = await clients[a].from('news_item').update({ title: `hacked ${a}` }).eq('id', ID).select('id');
    expect(data ?? []).toEqual([]);
    await clients[a].from('news_item').delete().eq('id', ID);
    expect((await svc.from('news_item').select('id').eq('id', ID)).data).toHaveLength(1);
  });
});

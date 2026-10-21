import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertLocalSupabase } from '../../lib/db/local-pg';

// Issue #503: funder RLS per role, same rules as pipeline_status (own org, admin or staff; only admin deletes). Synthetic rows, removed afterwards.
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing ${k}. Run pnpm test:db.`); return v; };
const API = env('SUPABASE_URL'), ANON = env('SUPABASE_ANON_KEY'), SVC = env('SUPABASE_SERVICE_ROLE_KEY');
assertLocalSupabase(API, env('SUPABASE_DB_URL'));
const ORG1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', ORG2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const EMAIL = { admin: 'admin@example.test', staff: 'staff@example.test', board_viewer: 'board@example.test', 'other-admin': 'other-admin@example.test', 'no-role': 'norole@example.test' };
type Actor = keyof typeof EMAIL | 'anon';
const ACTORS: Actor[] = ['anon', 'admin', 'staff', 'board_viewer', 'other-admin', 'no-role'];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(API, SVC, opts), clients = {} as Record<Actor, SupabaseClient>;
const row = (org: string, name: string) => ({ org_id: org, name, type: 'individual', status: 'prospect' });
const make = async (org: string, name: string) => (await svc.from('funder').insert(row(org, name)).select('id').single()).data!.id as string;
const rw = (a: Actor) => a === 'admin' || a === 'staff';
let OWN = '', OTHER = '';

beforeAll(async () => {
  for (const a of ACTORS) {
    const c = createClient(API, ANON, opts);
    if (a !== 'anon') { const { error } = await c.auth.signInWithPassword({ email: EMAIL[a], password: 'testpass123' }); if (error) throw error; }
    clients[a] = c;
  }
  [OWN, OTHER] = [await make(ORG1, 'fu-own'), await make(ORG2, 'fu-other')];
});
afterAll(async () => { await svc.from('funder').delete().like('name', 'fu-%'); });

describe('funder RLS', () => {
  it.each(ACTORS)('%s select: own org for admin/staff only', async (a) => {
    const seen = async (id: string) => ((await clients[a].from('funder').select('id').eq('id', id)).data?.length ?? 0) > 0;
    expect(await seen(OWN)).toBe(rw(a));
    expect(await seen(OTHER)).toBe(a === 'other-admin');
  });
  it.each(ACTORS)('%s insert and update', async (a) => {
    await clients[a].from('funder').insert(row(ORG1, `fu-ins-${a}`));
    expect(((await svc.from('funder').select('id').eq('name', `fu-ins-${a}`)).data?.length ?? 0) > 0).toBe(rw(a));
    const { data } = await clients[a].from('funder').update({ notes: `n-${a}` }).eq('id', OWN).select('id');
    expect((data?.length ?? 0) > 0).toBe(rw(a));
  });
  it.each(ACTORS)('%s delete: admin only', async (a) => {
    const id = await make(ORG1, `fu-del-${a}`);
    await clients[a].from('funder').delete().eq('id', id);
    expect(((await svc.from('funder').select('id').eq('id', id)).data?.length ?? 0) === 0).toBe(a === 'admin');
  });
});

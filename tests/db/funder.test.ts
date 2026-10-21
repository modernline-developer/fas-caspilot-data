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

describe('funder_updates RLS', () => {
  it.each(ACTORS)('%s select own org only; insert as admin/staff only', async (a) => {
    const up = (org: string, funder_id: string, h: string) => ({ org_id: org, funder_id, source_url: 'https://a.test/', kind: 'page', content_hash: h, items: [] });
    const own = (await svc.from('funder_updates').insert(up(ORG1, OWN, `h-own-${a}`)).select('id').single()).data!.id as string;
    const other = (await svc.from('funder_updates').insert(up(ORG2, OTHER, `h-oth-${a}`)).select('id').single()).data!.id as string;
    const seen = async (id: string) => ((await clients[a].from('funder_updates').select('id').eq('id', id)).data?.length ?? 0) > 0;
    expect([await seen(own), await seen(other)]).toEqual([rw(a), a === 'other-admin']);
    await clients[a].from('funder_updates').insert(up(ORG1, OWN, `h-ins-${a}`));
    expect(((await svc.from('funder_updates').select('id').eq('content_hash', `h-ins-${a}`)).data?.length ?? 0) > 0).toBe(rw(a));
  });
});

describe('funder slug and funder_strategies RLS', () => {
  it('sets a slug on insert', async () => {
    expect((await svc.from('funder').select('slug').eq('id', OWN).single()).data!.slug).toMatch(/^fu-own-[0-9a-f]{8}$/);
  });
  it.each(ACTORS)('%s strategies: own org admin/staff only', async (a) => {
    const id = (await svc.from('funder_strategies').insert({ org_id: ORG1, funder_id: OWN, summary: `s-${a}`, sections: [] }).select('id').single()).data!.id as string;
    expect(((await clients[a].from('funder_strategies').select('id').eq('id', id)).data?.length ?? 0) > 0).toBe(rw(a));
    await svc.from('funder_strategies').delete().eq('id', id);
  });
  it('refuses a strategy whose org differs from its funder org', async () => {
    const r = await svc.from('funder_strategies').insert({ org_id: ORG2, funder_id: OWN, summary: 's-cross', sections: [] });
    expect(r.error?.code).toBe('23503');
  });
});

describe('funder_updates composite FK', () => {
  it('refuses an update row whose org differs from its funder org', async () => {
    const r = await svc.from('funder_updates').insert({ org_id: ORG2, funder_id: OWN, source_url: 'https://a.test/', kind: 'page', content_hash: 'h-cross-org', items: [] });
    expect(r.error?.code).toBe('23503');
  });
});

import { execFileSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';
import { loadOrgProfile } from '../../lib/grants/profile';

// Org profile page (Refs F-503): org_settings_save, and a direct org UPDATE that only admins may make. Synthetic orgs and values only.
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing ${k}. Run pnpm test:db.`); return v; };
const API = env('SUPABASE_URL'), ANON = env('SUPABASE_ANON_KEY'), SVC = env('SUPABASE_SERVICE_ROLE_KEY');
const pg = assertLocalSupabase(API, env('SUPABASE_DB_URL'));
const sql = (q: string) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-At', '-c', q], { encoding: 'utf8', env: localPgEnv(pg) }).trim();
const ORG1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', ORG2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', STAFF = '22222222-2222-2222-2222-222222222222';
const EMAIL = { admin: 'admin@example.test', staff: 'staff@example.test', board_viewer: 'board@example.test', 'other-admin': 'other-admin@example.test', 'no-role': 'norole@example.test' };
type Actor = keyof typeof EMAIL | 'anon';
const ACTORS: Actor[] = ['anon', 'admin', 'staff', 'board_viewer', 'other-admin', 'no-role'];
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(API, SVC, opts), clients = {} as Record<Actor, SupabaseClient>, ids = {} as Record<Actor, string>;
// F-602: the server action calls org_settings_save with the service role and the caller's auth user id.
const save = (a: Actor, patch: unknown) => svc.rpc('org_settings_save', { actor: ids[a] ?? '00000000-0000-4000-8000-000000000000', patch });
const settings = async (id: string) => (await svc.from('org').select('settings,uei').eq('id', id).single()).data as { settings: Record<string, unknown>; uei: string };
let before: Record<string, Record<string, unknown>> = {};

beforeAll(async () => {
  for (const a of ACTORS) {
    const c = createClient(API, ANON, opts);
    if (a !== 'anon') { const { data, error } = await c.auth.signInWithPassword({ email: EMAIL[a], password: 'testpass123' }); if (error) throw error; ids[a] = data.user.id; }
    clients[a] = c;
  }
  before = { [ORG1]: (await settings(ORG1)).settings, [ORG2]: (await settings(ORG2)).settings };
  await svc.from('org').update({ settings: { unrelated_key: 'keep me', years_operating: 12 } }).eq('id', ORG1);
});
afterAll(async () => { for (const [id, s] of Object.entries(before)) await svc.from('org').update({ settings: s }).eq('id', id); });

describe('org_settings_save', () => {
  it.each(ACTORS)('%s: only admin and staff save, and only into their own org', async (a) => {
    const mine = a === 'other-admin' ? ORG2 : ORG1;
    await svc.from('org').update({ settings: { years_operating: 12 } }).in('id', [ORG1, ORG2]);
    const { error } = await save(a, { years_operating: 3 });
    expect(error === null).toBe(a === 'admin' || a === 'staff' || a === 'other-admin');
    expect((await settings(mine)).settings.years_operating).toBe(error ? 12 : 3);
    expect((await settings(mine === ORG1 ? ORG2 : ORG1)).settings.years_operating).toBe(12);
  });

  it('staff: merges into settings, keeps unrelated keys, null removes a key, and loadOrgProfile reads it back', async () => {
    await svc.from('org').update({ settings: { unrelated_key: 'keep me', years_operating: 12, is_501c3: true } }).eq('id', ORG1);
    const { data, error } = await save('staff', { years_operating: 0, has_audited_financials: false, is_501c3: null, service_counties: ['49035', '49049'] });
    expect(error).toBeNull();
    expect(data).toEqual({ unrelated_key: 'keep me', years_operating: 0, has_audited_financials: false, service_counties: ['49035', '49049'] });
    const p = await loadOrgProfile(clients.staff, ORG1);
    expect([p?.years_operating, p?.has_audited_financials, p?.is_501c3, p?.service_counties]).toEqual([0, false, 'unknown', ['49035', '49049']]);
  });

  it('writes one audit_log row naming the keys, never the values', async () => {
    await save('staff', { sam_status: 'expired', annual_budget_usd: 250000 });
    const { data } = await svc.from('audit_log').select('actor,entity,entity_id,details').eq('action', 'org.settings.save').eq('org_id', ORG1).order('at', { ascending: false }).limit(1);
    expect(data?.[0]).toEqual({ actor: STAFF, entity: 'org', entity_id: ORG1, details: { keys: ['annual_budget_usd', 'sam_status'] } });
  });

  it('refuses keys outside the profile and a non-object patch', async () => {
    for (const patch of [{ uei: 'X' }, { years_operating: 1, settings_admin: true }, ['years_operating']]) {
      expect((await save('admin', patch)).error).toBeTruthy();
    }
    expect((await settings(ORG1)).settings).not.toHaveProperty('settings_admin');
  });
});

describe('org_settings_save is not callable from the browser (F-602)', () => {
  it.each(ACTORS)('%s: a direct RPC with any signature is refused and changes nothing', async (a) => {
    await svc.from('org').update({ settings: { years_operating: 12 } }).eq('id', ORG1);
    for (const args of [{ patch: { years_operating: 3 } }, { actor: ids.admin, patch: { years_operating: 3 } }]) {
      expect((await clients[a].rpc('org_settings_save', args)).error, `${a} ${Object.keys(args)}`).toBeTruthy();
    }
    expect((await settings(ORG1)).settings.years_operating).toBe(12);
  });
  it('an unknown actor id is forbidden', async () => {
    expect((await save('anon', { years_operating: 3 })).error?.code).toBe('42501');
  });
});

describe('org_settings_save value checks (database backstop for lib/grants/profile-form.ts)', () => {
  const bad: [string, unknown][] = [
    ['is_501c3', 'yes'], ['sam_status', 'pending'], ['years_operating', -1], ['years_operating', 2.5], ['years_operating', 201], ['annual_budget_usd', '250000'],
    ['annual_budget_usd', 1_000_000_001], ['program_themes', 'therapy'], ['program_themes', [1]], ['program_themes', ['']], ['program_themes', ['x'.repeat(81)]],
    ['program_themes', Array.from({ length: 31 }, (_, i) => `theme ${i}`)], ['populations_served', ['call 801-555-0100']], ['populations_served', ['(801) 555-0100']],
    ['populations_served', ['parent@example.test']], ['program_themes', ['ssn 123-45-6789']], ['service_counties', ['06037']], ['service_counties', [49035]],
    // QA notes on #373 (at 059a911): blank-only and padded lines, the bare word "ssn", and a phone right after a non-ASCII letter
    ['program_themes', ['\t\n']], ['program_themes', ['\u00a0\u3000']], ['program_themes', [`x${' '.repeat(80)}`]], ['populations_served', ['ask for SSN']], ['populations_served', ['é801-555-0100']],
    ['program_themes', ['\ufeff']], // in JS \s, which the form trims away
  ];
  it.each(bad)('refuses %s = %j, names only the key, and changes nothing', async (key, value) => {
    const was = (await settings(ORG1)).settings;
    const { error } = await save('staff', { [key]: value });
    expect([error?.code, error?.message]).toEqual(['22023', `org_settings_save: invalid value for ${key}`]);
    expect((await settings(ORG1)).settings).toEqual(was);
  });
  it('accepts every value the form can produce', async () => {
    const patch = { is_501c3: false, sam_status: 'active', has_audited_financials: true, years_operating: 200, annual_budget_usd: 1_000_000_000,
      program_themes: Array.from({ length: 30 }, (_, i) => `family therapy ${i}`), populations_served: ['low-income families', '\u001c', '801\u0085555\u00850100'], service_counties: ['49035'] }; // control characters the form keeps (QA at 7723b54)
    expect((await save('staff', patch)).error).toBeNull();
    const fn = `'public.org_settings_patch_problem(jsonb)'`;
    expect(['anon', 'authenticated'].map((r) => sql(`SELECT has_function_privilege('${r}', ${fn}, 'EXECUTE')`))).toEqual(['f', 'f']);
  });
});

describe('org row: staff write settings only through org_settings_save', () => {
  it('a direct update by staff or a board viewer changes nothing; admin still may; the function is SECURITY DEFINER with a fixed search_path', async () => {
    for (const [a, change] of [['staff', { settings: { years_operating: 99 } }], ['staff', { uei: 'STAFFEDIT01' }], ['staff', { name: 'Renamed by staff' }], ['board_viewer', { settings: { years_operating: 99 } }]] as const) {
      const { data } = await clients[a].from('org').update(change).eq('id', ORG1).select('id');
      expect(data?.length ?? 0, `${a} ${Object.keys(change)}`).toBe(0);
    }
    const now = await settings(ORG1);
    expect([now.uei === 'STAFFEDIT01', now.settings.years_operating === 99]).toEqual([false, false]);
    const { data: admin } = await clients.admin.from('org').update({ settings: now.settings }).eq('id', ORG1).select('id');
    expect(admin?.length).toBe(1);
    const fn = `'public.org_settings_save(uuid, jsonb)'`;
    expect(sql(`SELECT prosecdef, proconfig::text FROM pg_proc WHERE oid = ${fn}::regprocedure`)).toBe('t|{"search_path=pg_catalog, pg_temp"}');
    // F-602 (lint 0029): only the service role may execute it; the old browser-callable signature is gone.
    expect(['anon', 'authenticated', 'service_role'].map((r) => sql(`SELECT has_function_privilege('${r}', ${fn}, 'EXECUTE')`))).toEqual(['f', 'f', 't']);
    expect(sql(`SELECT count(*) FROM pg_proc WHERE proname = 'org_settings_save'`)).toBe('1');
  });
});

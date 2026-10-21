import { execFileSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';

const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const API = need('SUPABASE_URL'), ANON = need('SUPABASE_ANON_KEY'), SVC = need('SUPABASE_SERVICE_ROLE_KEY');
const pg = assertLocalSupabase(API, need('SUPABASE_DB_URL'));
const sql = (q: string) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-At', '-c', q], { encoding: 'utf8', env: localPgEnv(pg) }).trim();
const ORG1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', STAFF = '22222222-2222-2222-2222-222222222222';
const CASE = { referral_source: 'court', court_involved: true, referral_date: '2024-02-15', county_fips: '49035', prior_services: ['none'] };
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const commit = (c: SupabaseClient, rows: unknown[], entity = 'case', mapping = {}) => c.rpc('intake_commit', { entity, mapping, rows });
const svc = createClient(API, SVC, opts), ids: Record<string, string> = {};
// F-602: /api/intake/rollback calls intake_rollback with the service role and the caller's auth user id.
const rollback = (u: string, batch_id: string) => svc.rpc('intake_rollback', { actor: ids[u] ?? '00000000-0000-4000-8000-000000000000', batch_id });

describe('integration: intake_commit / intake_rollback', () => {
  const batches: string[] = [], c: Record<string, SupabaseClient> = { anon: createClient(API, ANON, opts) };
  const counts = () => Promise.all(['upload_batch', 'audit_log'].map((t) => svc.from(t).select('id', { count: 'exact', head: true }).eq('org_id', ORG1).then((r) => r.count)));
  beforeAll(async () => {
    for (const u of ['staff', 'board', 'other']) {
      c[u] = createClient(API, ANON, opts);
      const { data, error } = await c[u].auth.signInWithPassword({ email: `${u}@example.test`, password: 'testpass123' });
      if (error) throw error;
      ids[u] = data.user.id;
    }
  });
  afterAll(async () => {
    for (const id of batches) await svc.from('case').delete().eq('upload_batch_id', id);
    if (batches.length) await Promise.all([svc.from('audit_log').delete().in('entity_id', batches), svc.from('upload_batch').delete().in('id', batches)]);
  });
  it('staff commits: batch, stamped rows and audit row land in the staff org; board and anon cannot', async () => {
    const { data: id, error } = await commit(c.staff, [CASE, { ...CASE, id: crypto.randomUUID(), county_fips: '49049' }], 'case', { county_fips: 'County' });
    expect(error).toBeNull(); batches.push(id as string);
    expect((await svc.from('upload_batch').select('*').eq('id', id).single()).data).toMatchObject({ org_id: ORG1, entity: 'case', rows_ok: 2, rows_error: 0, status: 'committed', created_by: STAFF, mapping: { county_fips: 'County' } });
    expect((await svc.from('case').select('org_id, upload_batch_id, county_fips, prior_services').eq('upload_batch_id', id).order('county_fips')).data)
      .toEqual([{ org_id: ORG1, upload_batch_id: id, county_fips: '49035', prior_services: ['none'] }, { org_id: ORG1, upload_batch_id: id, county_fips: '49049', prior_services: ['none'] }]);
    expect((await svc.from('audit_log').select('actor, action, entity, details').eq('entity_id', id)).data).toEqual([{ actor: STAFF, action: 'intake.commit', entity: 'case', details: { entity: 'case', rows: 2 } }]);
    expect((await commit(c.board, [CASE])).error?.code).toBe('42501');
    expect((await commit(c.anon, [CASE])).error).toBeTruthy();
  });
  it('a row the database rejects rolls the whole commit back: no batch, no rows, no audit row', async () => {
    const before = await counts();
    expect((await commit(c.staff, [CASE, { ...CASE, county_fips: '99999' }])).error?.code).toBe('23503');
    expect((await commit(c.staff, [], 'provider')).error?.code).toBe('22023');
    expect(await counts()).toEqual(before);
  });
  it('rollback removes the rows, marks the batch and audits; other org gets not found; a second rollback conflicts', async () => {
    const id = (await commit(c.staff, [CASE])).data as string; batches.push(id);
    expect([(await rollback('other', id)).error?.code, (await rollback('board', id)).error?.code, (await rollback('anon', id)).error?.code]).toEqual(['P0002', '42501', '42501']);
    for (const u of ['anon', 'staff', 'board', 'other']) {
      for (const args of [{ batch_id: id }, { actor: ids.staff, batch_id: id }]) expect((await c[u].rpc('intake_rollback', args)).error, `${u} ${Object.keys(args)}`).toBeTruthy();
    }
    expect(await rollback('staff', id)).toMatchObject({ error: null, data: 1 });
    expect((await svc.from('case').select('id').eq('upload_batch_id', id)).data).toEqual([]);
    expect((await svc.from('upload_batch').select('status').eq('id', id).single()).data).toEqual({ status: 'rolled_back' });
    expect((await svc.from('audit_log').select('actor, action').eq('entity_id', id).order('action')).data).toEqual([{ actor: STAFF, action: 'intake.commit' }, { actor: STAFF, action: 'intake.rollback' }]);
    expect([(await rollback('staff', id)).error?.code, (await rollback('staff', crypto.randomUUID())).error?.code]).toEqual(['55000', 'P0002']);
  });
  it('F-602 (lint 0029): intake_rollback is SECURITY DEFINER with a fixed search_path and only the service role may execute it', () => {
    const fn = `'public.intake_rollback(uuid, uuid)'`;
    expect(sql(`SELECT prosecdef, proconfig::text FROM pg_proc WHERE oid = ${fn}::regprocedure`)).toBe('t|{"search_path=pg_catalog, pg_temp"}');
    expect(['anon', 'authenticated', 'service_role'].map((r) => sql(`SELECT has_function_privilege('${r}', ${fn}, 'EXECUTE')`))).toEqual(['f', 'f', 't']);
    expect(sql(`SELECT count(*) FROM pg_proc WHERE proname = 'intake_rollback'`)).toBe('1');
  });
});

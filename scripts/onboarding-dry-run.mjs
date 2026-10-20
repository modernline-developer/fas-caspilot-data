#!/usr/bin/env node
// F-604: rehearse docs/RUNBOOK_REAL_DATA.md on local Supabase after pnpm seed:synthetic.
// Refuses any non-local host. Prints PASS/FAIL per step. Never reads a real FAS file.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { assertLocalSupabase } from '../lib/db/local-pg.ts';
import { CommitHttp, RollbackHttp, supabaseIntakeDb } from '../lib/intake/commit-http.ts';
import { autoMap } from '../lib/intake/mapping.ts';
import { TEMPLATE_HEADERS } from '../lib/intake/schema.ts';
import { SYNTH_ORG } from '../lib/synthetic/generate.ts';

export const ADMIN_EMAIL = 'admin@example.test';
export const DRY_CASE = 'f604d000-0000-4000-8000-000000000001';
const BAD_CASE = 'f604d000-0000-4000-8000-000000000099';
const COUNT_KEYS = {
  m1_summary_shared: ['n'],
  m4_completion_by_income_band_shared: ['completed', 'closed'],
  m6_dollars_by_provider_group_shared: ['episodes'],
};
const GATES = [
  ['F-603', /F-603/],
  ['BAA', /BAA/],
  ["George's approval", /George/],
  ['intake_rollback', /intake_rollback/],
  ['counts under 11', /under 11|<\s*11/],
];

export const step = (id, ok, detail) => ({ id, ok, detail });
export const line = (s) => `${s.ok ? 'PASS' : 'FAIL'} ${s.id} — ${s.detail}`;
export const report = (steps) => ({ lines: steps.map(line), ok: steps.every((s) => s.ok), steps });

/** Section 1 stays a stop for a real load. The dry run only checks the runbook still says so. */
export function prerequisites(text) {
  const missing = GATES.filter(([, re]) => !re.test(text)).map(([name]) => name);
  return step('prerequisites', missing.length === 0, missing.length
    ? `runbook missing ${missing.join(', ')}`
    : 'F-603, BAAs and George approval stay stop conditions; this dry run does not satisfy them');
}

export function localOnly(api, db, env = {}) {
  try {
    const pg = assertLocalSupabase(api, db, env);
    return step('local_only', true, `${pg.host}:${pg.port}`);
  } catch (e) {
    return step('local_only', false, e instanceof Error ? e.message : String(e));
  }
}

export async function seedStep(db) {
  const org = await db.org();
  const n = await db.caseCount();
  const ok = org?.id === SYNTH_ORG && org?.name === 'FAS Synthetic' && n > 0;
  return step('synthetic_seed', ok, ok
    ? `FAS Synthetic has ${n} cases after pnpm seed:synthetic`
    : 'FAS Synthetic org or its cases are missing after pnpm seed:synthetic');
}

export function countyStep(n) {
  return step('counties', n === 29, n === 29 ? '29 Utah counties in geo_county' : `geo_county UT count is ${n}`);
}

/** Null cells are hidden. A shown count must be >= 11, and at least one count must be shown. */
export function suppressionVerdict(views) {
  let shown = 0;
  const leaks = [];
  for (const [view, keys] of Object.entries(COUNT_KEYS)) {
    for (const row of views?.[view] ?? []) for (const k of keys) {
      const raw = row?.[k];
      if (raw == null) continue;
      const v = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(v) || v < 11) leaks.push(`${view}.${k}=${raw}`);
      else shown += 1;
    }
  }
  if (leaks.length) return step('suppression', false, `visible count under 11: ${leaks.join(', ')}`);
  if (!shown) return step('suppression', false, 'shared views showed no count, so suppression was not exercised');
  return step('suppression', true, `${shown} shown counts, each >= 11; null cells stay hidden`);
}

export function signoff(text) {
  const need = ['Section 1 gates', 'Section 6', 'intake_rollback', 'George'];
  const missing = need.filter((s) => !text.includes(s));
  return step('signoff', missing.length === 0, missing.length
    ? `checklist missing ${missing.join(', ')}`
    : 'section 8 checklist is in the runbook; George sign-off is still a STOP for any real load');
}

const post = (path, body) => new Request(`http://127.0.0.1${path}`, { method: 'POST', body: JSON.stringify(body) });
function caseUpload(row) {
  const headers = TEMPLATE_HEADERS.case;
  return post('/api/intake/commit', { entity: 'case', mapping: autoMap(headers, 'case'), headers, rows: [headers.map((h) => row[h] ?? '')] });
}
const caseRow = (id, county) => ({
  id, referral_source: 'court', court_involved: 'true', court_order_date: '2025-01-02', referral_date: '2025-01-12',
  county_fips: county, household_size: '3', income_band: 'a', prior_services: '',
});
async function bodyOf(res) {
  try { return await res.json(); } catch { return {}; }
}

/** Validation, one synthetic upload, shared-view suppression, then intake_rollback. */
export async function rehearse(db) {
  if (typeof db.prepare === 'function') await db.prepare();
  const before = await db.caseCount();
  const bad = await db.commit(caseUpload(caseRow(BAD_CASE, '49999')));
  const badBody = await bodyOf(bad);
  const afterBad = await db.caseCount();
  const validationOk = bad.status === 422 && JSON.stringify(badBody).includes('county_fips') && afterBad === before;
  const validation = step('validation', validationOk, validationOk
    ? 'bad county returns 422 from CommitHttp and writes nothing'
    : `status ${bad.status}, cases ${before} -> ${afterBad}`);

  const saved = await db.commit(caseUpload(caseRow(DRY_CASE, '49035')));
  const savedBody = await bodyOf(saved);
  const batchId = typeof savedBody.batchId === 'string' ? savedBody.batchId : '';
  const uploaded = saved.status === 200 && batchId.length > 0 && savedBody.rows === 1;
  const upload = step('upload', uploaded, uploaded ? `intake_commit batch ${batchId}` : `status ${saved.status}`);

  let suppression;
  try { suppression = suppressionVerdict(await db.sharedViews()); }
  catch (e) { suppression = step('suppression', false, e instanceof Error ? e.message : String(e)); }

  if (!uploaded) return [validation, upload, suppression, step('rollback', false, 'skipped: upload did not return a batch id')];
  const rolled = await db.rollback(batchId);
  const again = await db.rollback(batchId);
  const status = await db.batchStatus(batchId);
  const gone = (await db.caseCount()) === before;
  const rollbackOk = rolled.status === 200 && again.status === 409 && status === 'rolled_back' && gone;
  const rollback = step('rollback', rollbackOk, rollbackOk
    ? 'intake_rollback removed the batch; a second call is refused (409)'
    : `first ${rolled.status}, second ${again.status}, status ${status}, restored ${gone}`);
  return [validation, upload, suppression, rollback];
}

export async function execute(opts) {
  const steps = [prerequisites(opts.runbookText), localOnly(opts.api, opts.dbUrl, opts.env ?? {})];
  if (steps.some((s) => !s.ok)) return report(steps);
  let admin;
  try {
    await opts.seed();
    admin = await opts.signIn();
  } catch (e) {
    steps.push(step('synthetic_seed', false, e instanceof Error ? e.message : String(e)));
    return report(steps);
  }
  steps.push(await seedStep(admin), countyStep(await admin.countyCount()));
  steps.push(...await rehearse(admin), signoff(opts.runbookText));
  return report(steps);
}

const STATUS_MAP = { API_URL: 'SUPABASE_URL', ANON_KEY: 'SUPABASE_ANON_KEY', SERVICE_ROLE_KEY: 'SUPABASE_SERVICE_ROLE_KEY', DB_URL: 'SUPABASE_DB_URL' };
export function loadStatus(exec = execFileSync) {
  const raw = exec('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
  const env = { ...process.env };
  for (const row of String(raw).split('\n')) {
    const i = row.indexOf('=');
    if (i < 0) continue;
    const dest = STATUS_MAP[row.slice(0, i)];
    if (!dest) continue;
    let v = row.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    env[dest] = v;
  }
  return env;
}

const authOpts = { auth: { persistSession: false, autoRefreshToken: false } };
const rollbackReq = (batchId) => post('/api/intake/rollback', { batchId });

/** Signed-in synthetic admin for intake_commit / intake_rollback. Service role is read-only here and local-only. */
export async function connect(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('supabase status did not return API_URL, ANON_KEY and SERVICE_ROLE_KEY');
  }
  const svc = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, authOpts);
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, authOpts);
  // Password is the synthetic seed.sql value. It is not logged.
  const signed = await admin.auth.signInWithPassword({ email: ADMIN_EMAIL, password: 'testpass123' });
  if (signed.error) throw new Error(`${ADMIN_EMAIL} sign-in failed. supabase/seed.sql was not applied (supabase db reset). Stop.`);
  const intake = supabaseIntakeDb(admin);
  const countCases = async () => (await svc.from('case').select('id', { count: 'exact', head: true }).eq('org_id', SYNTH_ORG)).count ?? 0;
  return {
    org: async () => (await svc.from('org').select('id,name').eq('id', SYNTH_ORG).maybeSingle()).data,
    caseCount: countCases,
    countyCount: async () => (await svc.from('geo_county').select('fips', { count: 'exact', head: true }).eq('state', 'UT')).count ?? 0,
    commit: (req) => CommitHttp.handle(req, 'admin', intake),
    rollback: (batchId) => RollbackHttp.handle(rollbackReq(batchId), 'admin', intake),
    batchStatus: async (id) => (await admin.from('upload_batch').select('status').eq('id', id).maybeSingle()).data?.status ?? null,
    sharedViews: async () => {
      const out = {};
      for (const view of Object.keys(COUNT_KEYS)) {
        const { data, error } = await admin.from(view).select('*').eq('org_id', SYNTH_ORG);
        if (error) throw new Error(`${view}: ${error.message}`);
        out[view] = data ?? [];
      }
      return out;
    },
    prepare: async () => {
      const row = await svc.from('case').select('upload_batch_id').eq('id', DRY_CASE).maybeSingle();
      const batchId = row.data?.upload_batch_id;
      if (!batchId) return;
      const st = await admin.from('upload_batch').select('status').eq('id', batchId).maybeSingle();
      if (st.data?.status === 'committed') await RollbackHttp.handle(rollbackReq(batchId), 'admin', intake);
    },
  };
}

export async function main({ log = console.log, exec, seed, signIn, read = readFileSync } = {}) {
  const env = loadStatus(exec);
  const result = await execute({
    api: env.SUPABASE_URL ?? '',
    dbUrl: env.SUPABASE_DB_URL ?? '',
    env,
    runbookText: read('docs/RUNBOOK_REAL_DATA.md', 'utf8'),
    seed: seed ?? (() => execFileSync('pnpm', ['seed:synthetic'], { stdio: 'inherit', env })),
    signIn: signIn ?? (() => connect(env)),
  });
  for (const row of result.lines) log(row);
  if (!result.ok) throw new Error('onboarding dry run failed');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
}

#!/usr/bin/env node
// Issue #503: load funders and strategies from JSON files kept OUTSIDE the repo (never commit FAS's real strategy text or EINs).
// Usage: pnpm funders:seed [funders.json] [strategies.json] --org <org uuid> [--dry-run]   (paths default to FUNDERS_JSON and STRATEGIES_JSON)
// Local Supabase only: SUPABASE_URL must be 127.0.0.1/localhost. There is no override for hosted databases.
// All-or-nothing parse; errors name the entry and field, never the text. Idempotent: funders upsert on org + normalised name (blank fields keep the stored value), strategies are replaced.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseSeed } from '../lib/funders/seed.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Usage: pnpm funders:seed [funders.json] [strategies.json] --org <org uuid> [--dry-run] (or set FUNDERS_JSON and STRATEGIES_JSON)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv, env = {}) {
  const files = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--org'), org = argv[argv.indexOf('--org') + 1];
  const funders = files[0] ?? env.FUNDERS_JSON, strategies = files[1] ?? env.STRATEGIES_JSON;
  if (files.length > 2 || !funders || !strategies || !argv.includes('--org') || !UUID.test(org ?? '')) throw new Error(USAGE);
  return { funders, strategies, org, dryRun: argv.includes('--dry-run') };
}
/** Real files must live outside the repo; only tests/fixtures (synthetic) may be read from inside it. */
export function checkPath(p, repo = REPO) {
  const rel = relative(repo, realpathSync(p));
  if (!rel.startsWith('..') && !rel.startsWith(`tests${sep}fixtures${sep}`)) throw new Error(`${p}: keep real seed files outside the repo`);
  return p;
}
export function assertLocal(url) {
  const h = new URL(url ?? 'http://invalid').hostname;
  if (!['127.0.0.1', 'localhost'].includes(h)) throw new Error(`SUPABASE_URL must be local (got ${h}); this script never writes to a hosted database`);
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const a = parseArgs(argv, env), plan = parseSeed(readFileSync(checkPath(a.funders), 'utf8'), readFileSync(checkPath(a.strategies), 'utf8'));
  if (plan.errors.length) throw new Error(`Nothing loaded:\n- ${plan.errors.join('\n- ')}`);
  console.log(`${plan.funders.length} funders, ${plan.strategies.length} strategies ok${a.dryRun ? ' (dry run, nothing written)' : ''}`);
  if (a.dryRun) return;
  assertLocal(env.SUPABASE_URL);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required (local: supabase status -o env)');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  await saveStrategies(db, a.org, plan.strategies, await upsertFunders(db, a.org, plan.funders));
  console.log('Loaded.');
}
/** Upserts each funder on (org_id, name_key). Blank fields are left out of the row, so an update keeps the stored value (COALESCE semantics)
 * instead of clearing it. One request per funder, because PostgREST sends one column list per request. Returns file slug -> funder id. */
export async function upsertFunders(db, org, funders) {
  const ids = new Map();
  for (const f of funders) {
    const row = Object.fromEntries(Object.entries({ ...f, org_id: org }).filter(([, v]) => v !== null && v !== ''));
    const r = await db.from('funder').upsert(row, { onConflict: 'org_id,name_key' }).select('id').single();
    if (r.error) throw new Error(`funder upsert failed (${r.error.code})`);
    ids.set(f.slug, r.data.id);
  }
  return ids;
}
/** Replaces each strategy (per funder, or the general one): delete then insert, so re-running gives the same rows. */
export async function saveStrategies(db, org, strategies, idBySlug) {
  for (const { slug, ...s } of strategies) {
    const funder_id = slug ? idBySlug.get(slug) : null, del = db.from('funder_strategies').delete().eq('org_id', org);
    const d = await (funder_id ? del.eq('funder_id', funder_id) : del.is('funder_id', null));
    if (d?.error) throw new Error(`strategy delete failed (${d.error.code})`);
    const r = await db.from('funder_strategies').insert({ org_id: org, funder_id, ...s });
    if (r.error) throw new Error(`strategy insert failed (${r.error.code})`);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });

#!/usr/bin/env node
// Issue #503: load funders and strategies from files kept OUTSIDE the repo (never commit FAS's real strategy text or EINs).
// Usage: pnpm funders:seed <funders.csv> <strategies.json> --org <org uuid> [--dry-run]
// Local Supabase only: SUPABASE_URL must be 127.0.0.1/localhost. There is no override for hosted databases.
// All-or-nothing parse; errors name the row and field, never the text. Re-running is idempotent: funders upsert on org + name, strategies are replaced.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseSeed } from '../lib/funders/seed.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Usage: pnpm funders:seed <funders.csv> <strategies.json> --org <org uuid> [--dry-run]';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv) {
  const files = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--org'), org = argv[argv.indexOf('--org') + 1];
  if (files.length !== 2 || !argv.includes('--org') || !UUID.test(org ?? '')) throw new Error(USAGE);
  return { csv: files[0], json: files[1], org, dryRun: argv.includes('--dry-run') };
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
  const a = parseArgs(argv), plan = parseSeed(readFileSync(checkPath(a.csv), 'utf8'), readFileSync(checkPath(a.json), 'utf8'));
  if (plan.errors.length) throw new Error(`Nothing loaded:\n- ${plan.errors.join('\n- ')}`);
  console.log(`${plan.funders.length} funders, ${plan.strategies.length} strategies ok${a.dryRun ? ' (dry run, nothing written)' : ''}`);
  if (a.dryRun) return;
  assertLocal(env.SUPABASE_URL);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required (local: supabase status -o env)');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ins = await db.from('funder').upsert(plan.funders.map((f) => ({ ...f, org_id: a.org })), { onConflict: 'org_id,name_key' }).select('id,name');
  if (ins.error) throw new Error(`funder insert failed (${ins.error.code})`);
  const id = new Map(ins.data.map((r) => [r.name.toLowerCase(), r.id]));
  for (const s of plan.strategies) {
    const funder_id = s.funder ? id.get(s.funder.toLowerCase()) : null, del = db.from('funder_strategies').delete().eq('org_id', a.org);
    await (funder_id ? del.eq('funder_id', funder_id) : del.is('funder_id', null));
    const r = await db.from('funder_strategies').insert({ org_id: a.org, funder_id, summary: s.summary, sections: s.sections, source_doc: s.source_doc });
    if (r.error) throw new Error(`strategy insert failed (${r.error.code})`);
  }
  console.log('Loaded.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });

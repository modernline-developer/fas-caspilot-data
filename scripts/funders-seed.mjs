#!/usr/bin/env node
// Issue #503: load funders and strategies from JSON kept OUTSIDE the repo (never commit real strategy text or EINs).
// Usage: pnpm funders:seed [funders.json] [strategies.json] --org <uuid> [--dry-run] [--target-project=<ref>]
// Paths default to FUNDERS_JSON and STRATEGIES_JSON. One psql transaction: any error stops before COMMIT, so the session rolls back.
// Local Supabase is allowed. A hosted database is allowed only when --target-project is the fas-prod ref and both
// SUPABASE_URL and SUPABASE_DB_URL (direct db.<ref>.supabase.co, no query string) are that same project.
// Blank funder fields are SQL NULL, so ON CONFLICT keeps the stored value. Errors name a file or SQLSTATE, never the text.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseSeed } from '../lib/funders/seed.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'Usage: pnpm funders:seed [funders.json] [strategies.json] --org <org uuid> [--dry-run] [--target-project=<ref>] (or set FUNDERS_JSON and STRATEGIES_JSON)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PROD_REF = 'jhgkqedyflfranngnodr';
const LOCAL = new Set(['127.0.0.1', 'localhost']);
const FUNDER_COLS = ['slug', 'name', 'type', 'website_url', 'rss_url', 'contact', 'notes', 'source'];
const KEEP = ['website_url', 'rss_url', 'contact', 'notes', 'source'];

const host = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };
const lit = (v) => (v == null || v === '' ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`);

export function parseArgs(argv, env = {}) {
  const files = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--org'), org = argv[argv.indexOf('--org') + 1];
  const funders = files[0] ?? env.FUNDERS_JSON, strategies = files[1] ?? env.STRATEGIES_JSON;
  const flag = argv.find((a) => a.startsWith('--target-project='));
  if (files.length > 2 || !funders || !strategies || !argv.includes('--org') || !UUID.test(org ?? '')) throw new Error(USAGE);
  return { funders, strategies, org, dryRun: argv.includes('--dry-run'), targetProject: flag === undefined ? undefined : flag.slice('--target-project='.length) };
}
/** Real files must live outside the repo; only tests/fixtures (synthetic) may be read from inside it. */
export function checkPath(p, repo = REPO) {
  const rel = relative(repo, realpathSync(p));
  if (!rel.startsWith('..') && !rel.startsWith(`tests${sep}fixtures${sep}`)) throw new Error(`${p}: keep real seed files outside the repo`);
  return p;
}
/** Localhost with no flag, or fas-prod when the flag and both URLs name that project. Anything else is refused. No connection. */
export function decideTarget(env, targetProject) {
  for (const k of ['PGHOST', 'PGHOSTADDR', 'PGSERVICE']) if (env[k]) return { ok: false, reason: `${k} must not be set` };
  const api = host(env.SUPABASE_URL);
  if (!api) return { ok: false, reason: 'SUPABASE_URL must be a URL' };
  const local = LOCAL.has(api);
  if (!local && targetProject === undefined) return { ok: false, reason: `refusing hosted database without --target-project=${PROD_REF}` };
  let db;
  try { db = new URL(env.SUPABASE_DB_URL ?? ''); } catch { return { ok: false, reason: 'SUPABASE_DB_URL must be a URL' }; }
  if (db.search || db.hash) return { ok: false, reason: 'SUPABASE_DB_URL must not have a query string or fragment' };
  const dbHost = db.hostname.toLowerCase();
  if (local) {
    if (targetProject !== undefined) return { ok: false, reason: 'refusing: SUPABASE_URL does not match --target-project' };
    if (!LOCAL.has(dbHost)) return { ok: false, reason: 'refusing: SUPABASE_DB_URL must be local' };
    return { ok: true, hosted: false };
  }
  if (targetProject !== PROD_REF || api !== `${PROD_REF}.supabase.co`) return { ok: false, reason: 'refusing: SUPABASE_URL does not match --target-project' };
  if (dbHost !== `db.${PROD_REF}.supabase.co`) return { ok: false, reason: 'refusing: SUPABASE_DB_URL does not match --target-project' };
  return { ok: true, hosted: true };
}
export function formatCounts(plan) {
  const perFunder = plan.strategies.filter((s) => s.slug).length;
  const general = plan.strategies.filter((s) => !s.slug);
  const sections = general.reduce((n, s) => n + s.sections.length, 0);
  const n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  return `${n(plan.funders.length, 'funder', 'funders')}, ${n(perFunder, 'funder strategy', 'funder strategies')}, ${n(general.length, 'general strategy', 'general strategies')} (${n(sections, 'section', 'sections')})`;
}
/** One transaction. Funders upsert on (org_id, name_key); NULL blanks keep the stored value. Strategies upsert on their unique indexes. */
export function loadSql(org, plan) {
  const statements = [];
  if (plan.funders.length) {
    const rows = plan.funders.map((f) => `(${lit(org)}, ${FUNDER_COLS.map((c) => lit(f[c])).join(', ')})`).join(',\n');
    const set = ['slug', 'name', 'type'].map((c) => `${c} = EXCLUDED.${c}`)
      .concat(KEEP.map((c) => `${c} = COALESCE(EXCLUDED.${c}, funder.${c})`), 'updated_at = now()').join(', ');
    statements.push(`INSERT INTO funder (org_id, ${FUNDER_COLS.join(', ')}) VALUES\n${rows}\nON CONFLICT ON CONSTRAINT funder_org_name_key_uniq DO UPDATE SET ${set};`);
  }
  for (const s of plan.strategies) statements.push(strategySql(org, s));
  return `BEGIN;\n${statements.join('\n')}\nCOMMIT;\n`;
}
function strategySql(org, s) {
  const rank = Number.isInteger(s.rank) ? String(s.rank) : 'NULL';
  const vals = `${lit(s.summary)}, ${lit(JSON.stringify(s.sections))}::jsonb, ${lit(s.source_doc)}, ${rank}, ${lit(s.recommended_action)}`;
  const from = s.slug
    ? `SELECT ${lit(org)}, f.id, ${vals} FROM funder f WHERE f.org_id = ${lit(org)} AND f.slug = ${lit(s.slug)}`
    : `SELECT ${lit(org)}, NULL::uuid, ${vals}`;
  const conflict = s.slug ? 'ON CONFLICT (org_id, funder_id) WHERE funder_id IS NOT NULL' : 'ON CONFLICT (org_id) WHERE funder_id IS NULL';
  const set = ['summary', 'source_doc', 'recommended_action'].map((c) => `${c} = COALESCE(EXCLUDED.${c}, funder_strategies.${c})`)
    .concat('rank = COALESCE(EXCLUDED.rank, funder_strategies.rank)', 'sections = EXCLUDED.sections', 'updated_at = now()').join(', ');
  return `INSERT INTO funder_strategies (org_id, funder_id, summary, sections, source_doc, rank, recommended_action) ${from}\n${conflict} DO UPDATE SET ${set};`;
}
/** SQLSTATE only. Postgres DETAIL lines quote the row, and that text must not be printed. */
export function psql(sql, env, exec, hosted) {
  const u = new URL(env.SUPABASE_DB_URL);
  const args = ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username), '-d', decodeURIComponent(u.pathname.replace(/^\//, '')), '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-qAt', '-f', '-'];
  const child = { ...env, PGPASSWORD: decodeURIComponent(u.password) };
  for (const k of ['PGHOST', 'PGHOSTADDR', 'PGSERVICE', 'PGOPTIONS']) delete child[k];
  if (hosted) child.PGSSLMODE = 'require';
  try { return exec('psql', args, { input: sql, encoding: 'utf8', env: child }); }
  catch (err) {
    const code = /ERROR:\s+([0-9A-Z]{5})\b/.exec(String(err?.stderr ?? ''))?.[1];
    throw new Error(code ? `load failed (${code}); transaction rolled back` : 'load failed; transaction rolled back');
  }
}
export async function main(argv = process.argv.slice(2), env = process.env, exec) {
  const a = parseArgs(argv, env), plan = parseSeed(readFileSync(checkPath(a.funders), 'utf8'), readFileSync(checkPath(a.strategies), 'utf8'));
  if (plan.errors.length) throw new Error(`Nothing loaded:\n- ${plan.errors.join('\n- ')}`);
  console.log(`${formatCounts(plan)}${a.dryRun ? ' (dry run, nothing written)' : ''}`);
  if (a.dryRun) return;
  const gate = decideTarget(env, a.targetProject);
  if (!gate.ok) throw new Error(gate.reason);
  psql(loadSql(a.org, plan), env, exec ?? execFileSync, gate.hosted);
  console.log('Loaded.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });

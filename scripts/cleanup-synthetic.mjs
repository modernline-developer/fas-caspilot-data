#!/usr/bin/env node
// Cleanup for synthetic rows (issue 481). Not a migration. Not imported by app boot.
// Waits on George. Default (no flags): exit 2, no database connection.
// Targets: fas-dev (zlizvzpatfyhdydfmxef) or localhost ONLY. Every other host is refused.
// --dry-run prints counts. --apply checks counts against --expect, writes a JSON backup of
// every targeted row, aborts if either fails, then deletes in one transaction.
// --restore=<backup.json> re-inserts a backup. Deletes only marker or seed-id rows (see docs).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CONFIRM = 'issue-481-george';
export const DEV_REF = 'zlizvzpatfyhdydfmxef';
export const NEVER_TOUCH = Object.freeze(['aggregate_submission', 'org_knowledge', 'org_knowledge_version', 'org', 'auth.users', 'auth.identities']);
export const QA_EMAILS = Object.freeze([
  'admin@example.test', 'staff@example.test', 'board@example.test', 'other@example.test', 'other-admin@example.test', 'norole@example.test', 'norole2@example.test', 'org-norole@example.test']);

const SYNTH_ORG = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
// Exact F-103 generator ids: uid(n) = f1030000-0000-4000-a000-<hex n> (lib/synthetic/generate.ts).
const seedIds = (from, to) => `id IN (SELECT ('f1030000-0000-4000-a000-' || lpad(to_hex(n), 12, '0'))::uuid FROM generate_series(${from}, ${to}) n) AND org_id = '${SYNTH_ORG}'`;
const opp = `opportunity_id IN (SELECT id FROM opportunity WHERE external_id LIKE 'syn-%')`;
const runs = `id IN ('dddddddd-dddd-dddd-dddd-dddddddddddd','dddddddd-dddd-dddd-dddd-ddddddddddd3')`;
const runIds = `ingest_run_id IN (SELECT id FROM ingest_run WHERE ${runs})`;
const award = `id = '30303030-3030-3030-3030-303030303030' OR recipient = 'Synth Recip'`;
const awardIds = `award_history_id IN (SELECT id FROM award_history WHERE ${award})`;
/** Child tables first. Each row is { name, table, where }. */
export const STEPS = [
  ['application_draft_edit', `application_draft_id IN (SELECT id FROM application_draft WHERE ${opp})`],
  ['application_draft', opp],
  ['strategy_draft', opp],
  ['pipeline_status', opp],
  ['match_result', `config_id ILIKE '%synthetic%' OR ${opp}`],
  ['opportunity_criteria', opp],
  ['award_abstract', `${awardIds} OR ${runIds}`],
  ['recipient_profile', `${awardIds} OR recipient_key = 'synth recip|UT' OR ${runIds}`],
  ['export_job', `file_path LIKE '/synthetic/%'`],
  ['audit_log', `action = 'seed' AND org_id = '${SYNTH_ORG}'`],
  ['outcome_measure', seedIds(5000, 5199)],
  ['delivery_episode', seedIds(4000, 4199)],
  ['authorization', seedIds(3000, 3199)],
  ['application', seedIds(2000, 2199)],
  ['case', seedIds(1000, 1199)],
  ['provider', seedIds(1, 12)],
  ['upload_batch', seedIds(100, 100)],
  ['award_history', award],
  ['opportunity', `external_id LIKE 'syn-%'`],
  ['public_indicator', runIds],
  ['ingest_run', runs],
  ['source_registry', `name IN ('example-monthly-source','example-failed-source')`],
  ['need_score', `version ILIKE '%synthetic%'`],
  ['need_score_config', `version ILIKE '%synthetic%'`],
  ['match_config', `id ILIKE '%synthetic%'`],
].map(([name, where]) => ({ name, table: `"${name}"`, where }));
/** fas-dev counts QA measured read-only on 2026-10-21 with these predicates. Every other step is 0. */
export const EXPECTED_FAS_DEV = Object.freeze({ ...Object.fromEntries(STEPS.map((s) => [s.name, 0])), case: 200, application: 200, authorization: 171, delivery_episode: 171, outcome_measure: 171, provider: 12, upload_batch: 1, need_score: 29, need_score_config: 1 });
export const COUNT_SQL = `SELECT json_object_agg(tbl, n) FROM (${STEPS.map((s) => `SELECT '${s.name}' AS tbl, (SELECT count(*) FROM ${s.table} WHERE ${s.where}) AS n`).join(' UNION ALL ')}) q`;
export const backupSql = (s) => `SELECT coalesce(json_agg(t), '[]') FROM ${s.table} t WHERE ${s.where}`;
const EDIT_TRIGGER = 'application_draft_edit_append_only';
// application_draft_edit refuses DELETE; the trigger is off only inside this transaction.
export const APPLY_SQL = `BEGIN;\nALTER TABLE application_draft_edit DISABLE TRIGGER ${EDIT_TRIGGER};\n${STEPS.map((s) => `DELETE FROM ${s.table} WHERE ${s.where}`).join(';\n')};\nALTER TABLE application_draft_edit ENABLE TRIGGER ${EDIT_TRIGGER};\nCOMMIT;\n`;
/** Re-insert a backup, parents first, in one transaction. */
export function restoreSql(backup) {
  const q = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  const ins = [...STEPS].reverse().filter((s) => backup.rows[s.name]?.length)
    .map((s) => `INSERT INTO ${s.table} SELECT * FROM json_populate_recordset(NULL::${s.table}, ${q(backup.rows[s.name])}) ON CONFLICT DO NOTHING`);
  return `BEGIN;\nALTER TABLE application_draft_edit DISABLE TRIGGER ${EDIT_TRIGGER};\n${ins.map((s) => `${s};\n`).join('')}ALTER TABLE application_draft_edit ENABLE TRIGGER ${EDIT_TRIGGER};\nCOMMIT;\n`;
}
export function parseExpect(argv) {
  const arg = argv.find((a) => a.startsWith('--expect='));
  if (!arg) return {};
  return Object.fromEntries(arg.slice(9).split(',').filter(Boolean).map((p) => { const [k, v] = p.split(':'); return [k, Number(v)]; }));
}
/** Every step needs an expected count, and every count must match exactly. */
export function checkCounts(actual, expected) {
  return STEPS.filter((s) => !Number.isInteger(expected[s.name]) || Number(actual[s.name]) !== expected[s.name])
    .map((s) => `${s.name}: expected ${expected[s.name] ?? 'missing'}, found ${actual[s.name]}`);
}
/** Allowlist: localhost, or fas-dev in BOTH URLs. No connection. */
export function checkTarget(env) {
  let db, api;
  try { db = new URL(env.SUPABASE_DB_URL ?? ''); api = new URL(env.SUPABASE_URL ?? ''); } catch { return 'SUPABASE_DB_URL and SUPABASE_URL must both be URLs'; }
  for (const k of ['PGHOST', 'PGHOSTADDR', 'PGSERVICE']) if (env[k]) return `${k} must not be set`;
  const local = (h) => h === 'localhost' || h === '127.0.0.1';
  if (local(db.hostname) && local(api.hostname)) return null;
  if (db.hostname === `db.${DEV_REF}.supabase.co` && api.hostname === `${DEV_REF}.supabase.co`) return null;
  return `refusing: target is not fas-dev (${DEV_REF}) or localhost`;
}
export function decide(argv, env = {}) {
  const apply = argv.includes('--apply');
  const dry = argv.includes('--dry-run');
  const restore = argv.find((a) => a.startsWith('--restore='));
  if ([apply, dry, Boolean(restore)].filter(Boolean).length > 1) return { ok: false, code: 2, reason: 'pass only one of --dry-run, --apply or --restore=' };
  if (!apply && !dry && !restore) return { ok: false, code: 2, reason: 'not run; waits on George (issue 481). No database connection.' };
  if (env.CLEANUP_SYNTHETIC_CONFIRM !== CONFIRM) return { ok: false, code: 2, reason: 'refusing: confirm token is not set' };
  const bad = checkTarget(env);
  if (bad) return { ok: false, code: 2, reason: bad };
  const hosted = !['localhost', '127.0.0.1'].includes(new URL(env.SUPABASE_DB_URL).hostname);
  if (hosted && !argv.includes('--allow-hosted')) return { ok: false, code: 2, reason: 'refusing fas-dev without --allow-hosted' };
  const mode = dry ? 'dry-run' : apply ? 'apply' : 'restore';
  return { ok: true, code: 0, mode, hosted, file: restore?.slice(10) };
}
/** SQL goes on stdin (-f -): a restore can exceed the 128 KiB single-argument limit. */
export function psql(sql, env, exec = execFileSync) {
  const u = new URL(env.SUPABASE_DB_URL);
  const args = ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username), '-d', decodeURIComponent(u.pathname.replace(/^\//, '')), '-v', 'ON_ERROR_STOP=1', '-qAt', '-f', '-'];
  return exec('psql', args, { input: sql, encoding: 'utf8', env: { ...env, PGPASSWORD: decodeURIComponent(u.password) }, maxBuffer: 1 << 28 }).trim();
}
/** Throws (so nothing is deleted) if any step's backup cannot be written or does not match its count. */
export function writeBackup(counts, fetch, dir = 'backups', now = new Date()) {
  const rows = {};
  for (const s of STEPS) {
    rows[s.name] = JSON.parse(fetch(backupSql(s)));
    if (rows[s.name].length !== Number(counts[s.name])) throw new Error(`backup of ${s.name} has ${rows[s.name].length} rows, expected ${counts[s.name]}`);
  }
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/cleanup-synthetic-${now.toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ createdAt: now.toISOString(), counts, rows }));
  return file;
}
function main(argv, env) {
  const d = decide(argv, env);
  if (!d.ok) { console.error(d.reason); process.exit(d.code); }
  const run = (sql) => psql(sql, env);
  if (d.mode === 'restore') { run(restoreSql(JSON.parse(readFileSync(d.file, 'utf8')))); console.log('restored'); return; }
  const counts = JSON.parse(run(COUNT_SQL));
  console.log(JSON.stringify(counts, null, 2));
  if (d.mode === 'dry-run') return;
  const expected = { ...(d.hosted ? EXPECTED_FAS_DEV : {}), ...parseExpect(argv) };
  const bad = checkCounts(counts, expected);
  if (bad.length) { console.error(`abort, counts do not match:\n${bad.join('\n')}`); process.exit(3); }
  let file;
  try { file = writeBackup(counts, run); } catch (e) { console.error(`abort, backup failed: ${e.message}`); process.exit(4); }
  console.log(`backup: ${file}`);
  run(APPLY_SQL);
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked && !process.env.VITEST) main(process.argv.slice(2), process.env);

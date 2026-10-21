#!/usr/bin/env node
// Hosted cleanup for synthetic rows. Not a migration. Not imported by app boot.
// Waits on George (issue 481). This file does not connect unless main() runs,
// and main() runs only when this file is the process entry and VITEST is unset.
// Default (no flags): exit 2, no database connection.
// --dry-run prints counts only. --apply deletes synthetic fact rows.
// Never deletes auth.users. QA logins (*@example.test) stay.
// Refuses fas-prod (jhgkqedyflfranngnodr) and the non-FAS project (dhlvtisumrvhnqbeidlt).
// A non-local host also needs --allow-hosted. Do not run this until George confirms.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const CONFIRM = 'issue-481-george';
const BLOCKED_REFS = ['jhgkqedyflfranngnodr', 'dhlvtisumrvhnqbeidlt'];
export const QA_EMAILS = Object.freeze([
  'admin@example.test',
  'staff@example.test',
  'board@example.test',
  'other@example.test',
  'other-admin@example.test',
  'norole@example.test',
  'org-norole@example.test',
]);

const ORGS = `'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'`;
const org = `org_id IN (${ORGS})`;
const opp = `opportunity_id IN (SELECT id FROM opportunity WHERE external_id LIKE 'syn-%')`;
const runs = [
  `id IN ('dddddddd-dddd-dddd-dddd-dddddddddddd','dddddddd-dddd-dddd-dddd-ddddddddddd3')`,
  `coalesce(checksum,'') ILIKE '%synthetic%'`,
  `coalesce(error,'') ILIKE '%synthetic%'`,
  `id::text LIKE 'f103%'`,
].join(' OR ');
const runIds = `ingest_run_id IN (SELECT id FROM ingest_run WHERE ${runs})`;
const ver = `version ILIKE '%synthetic%' OR version IN ('v1','v3-draft')`;
const award = `id = '30303030-3030-3030-3030-303030303030' OR recipient = 'Synth Recip'`;
const awardIds = `award_history_id IN (SELECT id FROM award_history WHERE ${award})`;

/** Apply statements, child tables first. Org shells and auth users are not in this list. */
export const STEPS = [
  { name: 'application_draft_edit', sql: `DELETE FROM application_draft_edit WHERE application_draft_id IN (SELECT id FROM application_draft WHERE ${org} OR ${opp})` },
  { name: 'application_draft', sql: `DELETE FROM application_draft WHERE ${org} OR ${opp}` },
  { name: 'strategy_draft', sql: `DELETE FROM strategy_draft WHERE ${org} OR ${opp}` },
  { name: 'pipeline_status', sql: `DELETE FROM pipeline_status WHERE ${org} OR ${opp}` },
  { name: 'match_result', sql: `DELETE FROM match_result WHERE ${org} OR config_id ILIKE '%synthetic%' OR ${opp}` },
  { name: 'opportunity_criteria', sql: `DELETE FROM opportunity_criteria WHERE ${opp}` },
  { name: 'award_abstract', sql: `DELETE FROM award_abstract WHERE ${awardIds} OR ${runIds}` },
  { name: 'recipient_profile', sql: `DELETE FROM recipient_profile WHERE ${awardIds} OR recipient_key = 'synth recip|UT' OR ${runIds}` },
  { name: 'export_job', sql: `DELETE FROM export_job WHERE file_path LIKE '/synthetic/%'` },
  { name: 'audit_log', sql: `DELETE FROM audit_log WHERE action = 'seed' AND ${org}` },
  { name: 'org_knowledge_version', sql: `DELETE FROM org_knowledge_version WHERE ${org}` },
  { name: 'org_knowledge', sql: `DELETE FROM org_knowledge WHERE ${org}` },
  { name: 'outcome_measure', sql: `DELETE FROM outcome_measure WHERE ${org}` },
  { name: 'delivery_episode', sql: `DELETE FROM delivery_episode WHERE ${org}` },
  { name: 'authorization', sql: `DELETE FROM "authorization" WHERE ${org}` },
  { name: 'application', sql: `DELETE FROM application WHERE ${org}` },
  { name: 'case', sql: `DELETE FROM "case" WHERE ${org}` },
  { name: 'provider', sql: `DELETE FROM provider WHERE ${org}` },
  { name: 'upload_batch', sql: `DELETE FROM upload_batch WHERE ${org}` },
  { name: 'aggregate_submission', sql: `DELETE FROM aggregate_submission WHERE ${org}` },
  { name: 'award_history', sql: `DELETE FROM award_history WHERE ${award}` },
  { name: 'opportunity', sql: `DELETE FROM opportunity WHERE external_id LIKE 'syn-%'` },
  { name: 'public_indicator', sql: `DELETE FROM public_indicator WHERE ${runIds}` },
  { name: 'ingest_run', sql: `DELETE FROM ingest_run WHERE ${runs}` },
  { name: 'source_registry', sql: `DELETE FROM source_registry WHERE name IN ('example-monthly-source','example-failed-source')` },
  { name: 'need_score', sql: `DELETE FROM need_score WHERE ${ver}` },
  { name: 'need_score_config', sql: `DELETE FROM need_score_config WHERE ${ver}` },
  { name: 'match_config', sql: `DELETE FROM match_config WHERE id ILIKE '%synthetic%'` },
];

const emailList = () => QA_EMAILS.map((e) => `'${e}'`).join(',');
const asCount = (step) => `SELECT '${step.name}' AS tbl, count(*) AS n FROM (${step.sql.replace(/^DELETE FROM/, 'SELECT 1 FROM')}) q`;

export const DRY_SQL = [
  ...STEPS.map(asCount),
  `SELECT 'auth.users kept' AS tbl, count(*) AS n FROM auth.users WHERE email = ANY (ARRAY[${emailList()}])`,
  `SELECT 'org shell kept' AS tbl, count(*) AS n FROM org WHERE id IN (${ORGS})`,
  `SELECT 'geo_county kept' AS tbl, count(*) AS n FROM geo_county`,
  `SELECT 'fas_service_county kept' AS tbl, count(*) AS n FROM fas_service_county`,
].join(';\n') + ';\n';

export const APPLY_SQL = `BEGIN;\n${STEPS.map((s) => s.sql).join(';\n')};\nCOMMIT;\n`;

/** No connection. ok only for one mode, the confirm token, and a host this script is allowed to touch. */
export function decide(argv, env = {}) {
  const apply = argv.includes('--apply');
  const dry = argv.includes('--dry-run');
  const allowHosted = argv.includes('--allow-hosted');
  if (apply && dry) return { ok: false, code: 2, reason: 'pass only one of --dry-run or --apply' };
  if (!apply && !dry) return { ok: false, code: 2, reason: 'not run; waits on George (issue 481). No database connection.' };
  if (env.CLEANUP_SYNTHETIC_CONFIRM !== CONFIRM) return { ok: false, code: 2, reason: 'refusing: confirm token is not set' };
  const url = env.SUPABASE_DB_URL ?? '';
  const api = env.SUPABASE_URL ?? '';
  if (BLOCKED_REFS.some((ref) => url.includes(ref) || api.includes(ref))) return { ok: false, code: 2, reason: 'refusing fas-prod or a non-FAS project' };
  let host = '';
  try {
    host = url ? new URL(url).hostname : '';
  } catch {
    return { ok: false, code: 2, reason: 'SUPABASE_DB_URL is not a URL' };
  }
  if (!url) return { ok: false, code: 2, reason: 'SUPABASE_DB_URL is not set' };
  const local = host === 'localhost' || host === '127.0.0.1';
  if (!local && !allowHosted) return { ok: false, code: 2, reason: 'refusing non-local host without --allow-hosted' };
  return { ok: true, code: 0, mode: dry ? 'dry-run' : 'apply', reason: dry ? 'counts only' : 'delete synthetic rows' };
}

function runSql(sql, env) {
  const u = new URL(env.SUPABASE_DB_URL);
  const args = ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username), '-d', decodeURIComponent(u.pathname.replace(/^\//, '')), '-v', 'ON_ERROR_STOP=1', '-c', sql];
  const childEnv = { ...env, PGPASSWORD: decodeURIComponent(u.password) };
  execFileSync('psql', args, { encoding: 'utf8', env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] });
}

function main() {
  const d = decide(process.argv.slice(2), process.env);
  if (!d.ok) {
    console.error(d.reason);
    process.exit(d.code);
  }
  runSql(d.mode === 'dry-run' ? DRY_SQL : APPLY_SQL, process.env);
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked && !process.env.VITEST) main();

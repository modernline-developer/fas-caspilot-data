import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPLY_SQL, CONFIRM, COUNT_SQL, DEV_REF, EXPECTED_FAS_DEV, NEVER_TOUCH, QA_EMAILS, STEPS, backupSql, checkCounts, decide, psql, parseExpect, restoreSql, writeBackup } from './cleanup-synthetic.mjs';

const root = new URL('..', import.meta.url).pathname;
const scriptPath = join(root, 'scripts/cleanup-synthetic.mjs');
const scriptText = readFileSync(scriptPath, 'utf8');
const localDb = 'postgres://127.0.0.1:54322/postgres';
const devDb = 'postgres://db.zlizvzpatfyhdydfmxef.supabase.co:5432/postgres';
const prodDb = 'postgres://db.jhgkqedyflfranngnodr.supabase.co:5432/postgres';

function files(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, acc);
    else if (/\.(ts|tsx|js|mjs|jsx)$/.test(name)) acc.push(p);
  }
  return acc;
}

describe('cleanup-synthetic script (issue 481)', () => {
  it('is present, gated, and not a migration or an app-boot import', () => {
    expect(scriptPath.includes('supabase/migrations')).toBe(false);
    expect(scriptText).toContain('if (invoked && !process.env.VITEST) main(');
    expect(scriptText.indexOf('function psql')).toBeGreaterThan(scriptText.indexOf('export function decide'));
    expect(readFileSync(join(root, 'package.json'), 'utf8')).not.toContain('cleanup-synthetic');
    for (const dir of ['app', 'components', 'lib', 'packages']) {
      for (const file of files(join(root, dir))) expect(readFileSync(file, 'utf8')).not.toContain('cleanup-synthetic');
    }
    for (const name of readdirSync(join(root, 'supabase/migrations'))) expect(name).not.toContain('cleanup-synthetic');
  });

  it('deletes only by explicit markers or seed ids, never FAS aggregate or knowledge rows', () => {
    expect(COUNT_SQL).not.toMatch(/delete/i);
    expect(APPLY_SQL.startsWith('BEGIN;')).toBe(true);
    expect(APPLY_SQL.trimEnd().endsWith('COMMIT;')).toBe(true);
    expect(APPLY_SQL.indexOf('DISABLE TRIGGER')).toBeLessThan(APPLY_SQL.indexOf('DELETE FROM'));
    expect(APPLY_SQL.lastIndexOf('ENABLE TRIGGER')).toBeGreaterThan(APPLY_SQL.lastIndexOf('DELETE FROM'));
    for (const t of NEVER_TOUCH) {
      expect(STEPS.map((s) => s.name)).not.toContain(t);
      expect(APPLY_SQL).not.toMatch(new RegExp(`delete\\s+from\\s+"?${t.replace('.', '\\.')}"?\\s`, 'i'));
    }
    expect(APPLY_SQL).not.toMatch(/aggregate_submission|org_knowledge/);
    expect(APPLY_SQL).not.toMatch(/org_id IN \(/);
    expect(APPLY_SQL).not.toContain("'v3-draft'");
    expect(APPLY_SQL).not.toMatch(/'v1'/);
    expect(APPLY_SQL).not.toContain("f103%");
    for (const s of STEPS) expect(s.where).toMatch(/syn|seed|generate_series|'[0-9a-f-]{36}'|example-|Synth/i);
    for (const v of ['v1-poverty-uninsured', 'v3-mental-health-draft', 'v0-draft']) expect(APPLY_SQL).not.toContain(v);
    for (const email of ['norole2@example.test', 'admin@example.test']) expect(QA_EMAILS).toContain(email);
    for (const email of QA_EMAILS) expect(APPLY_SQL).not.toContain(email);
  });

  it('aborts apply on any count mismatch or missing expectation', () => {
    const all = Object.fromEntries(STEPS.map((s) => [s.name, 1]));
    expect(checkCounts(all, all)).toEqual([]);
    expect(checkCounts({ ...all, case: 2 }, all)).toEqual(['case: expected 1, found 2']);
    expect(checkCounts(all, { case: 1 }).length).toBe(STEPS.length - 1);
    expect(checkCounts(all, { ...all, provider: undefined })).toEqual(['provider: expected missing, found 1']);
    expect(parseExpect(['--apply', '--expect=case:200,provider:12'])).toEqual({ case: 200, provider: 12 });
    expect(EXPECTED_FAS_DEV).toMatchObject({ case: 200, provider: 12, upload_batch: 1, need_score_config: 1, match_result: 0, application_draft: 0 });
  });

  it('backs up every targeted row first and throws (no delete) when a backup is short', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cs-'));
    const counts = Object.fromEntries(STEPS.map((s) => [s.name, s.name === 'case' ? 1 : 0]));
    const fetch = (sql) => (sql === backupSql(STEPS.find((s) => s.name === 'case')) ? '[{"id":"x"}]' : '[]');
    const file = writeBackup(counts, fetch, dir);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved.rows.case).toEqual([{ id: 'x' }]);
    expect(restoreSql(saved)).toContain('INSERT INTO "case" SELECT * FROM json_populate_recordset(NULL::"case"');
    const big = restoreSql({ rows: { case: Array.from({ length: 2000 }, (_, i) => ({ id: `id-${i}`, note: 'x'.repeat(100) })) } });
    expect(big.length).toBeGreaterThan(128 * 1024);
    let call;
    psql(big, { SUPABASE_DB_URL: localDb }, (cmd, args, opts) => { call = { args, opts }; return 'ok'; });
    expect(call.opts.input).toBe(big);
    expect(call.args.slice(-2)).toEqual(['-f', '-']);
    expect(() => writeBackup({ ...counts, provider: 3 }, fetch, dir)).toThrow(/backup of provider/);
    expect(() => writeBackup(counts, () => { throw new Error('psql down'); }, dir)).toThrow(/psql down/);
  });

  it('allows only localhost or fas-dev, with the confirm token', () => {
    const local = { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: localDb, SUPABASE_URL: 'http://127.0.0.1:54321' };
    const dev = { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: devDb, SUPABASE_URL: `https://${DEV_REF}.supabase.co` };
    expect(decide([], {}).reason).toContain('not run');
    expect(decide(['--dry-run'], { ...local, CLEANUP_SYNTHETIC_CONFIRM: '' }).ok).toBe(false);
    expect(decide(['--dry-run', '--apply'], local).ok).toBe(false);
    expect(decide(['--dry-run'], local)).toMatchObject({ ok: true, mode: 'dry-run', hosted: false });
    expect(decide(['--apply'], dev).ok).toBe(false);
    expect(decide(['--apply', '--allow-hosted'], dev)).toMatchObject({ ok: true, mode: 'apply', hosted: true });
    expect(decide(['--restore=b.json', '--allow-hosted'], dev)).toMatchObject({ ok: true, mode: 'restore', file: 'b.json' });
    const refused = [
      { SUPABASE_DB_URL: prodDb, SUPABASE_URL: 'https://jhgkqedyflfranngnodr.supabase.co' },
      { SUPABASE_DB_URL: 'postgres://db.abcdefghijklmnopqrst.supabase.co:5432/postgres', SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co' },
      { SUPABASE_DB_URL: `postgres://postgres.${DEV_REF}@aws-0-us-west-1.pooler.supabase.com:6543/postgres`, SUPABASE_URL: `https://${DEV_REF}.supabase.co` },
      { SUPABASE_DB_URL: `postgres://db.${DEV_REF}.supabase.co.evil.example:5432/postgres`, SUPABASE_URL: `https://${DEV_REF}.supabase.co` },
      { SUPABASE_DB_URL: devDb, SUPABASE_URL: 'https://jhgkqedyflfranngnodr.supabase.co' },
      { SUPABASE_DB_URL: localDb, SUPABASE_URL: `https://${DEV_REF}.supabase.co` },
      { SUPABASE_DB_URL: devDb },
      { ...local, PGHOST: 'db.example.com' },
    ];
    for (const env of refused) expect(decide(['--dry-run', '--allow-hosted'], { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_URL: '', ...env }).ok).toBe(false);
  });

  it('keeps seed.sql local-only and keeps the QA logins the tests sign in with', () => {
    const seed = readFileSync(join(root, 'supabase/seed.sql'), 'utf8');
    expect(seed).toContain('LOCAL AND CI ONLY');
    expect(seed).toContain('cleanup-synthetic.mjs');
    for (const email of ['staff@example.test', 'admin@example.test', 'board@example.test', 'other@example.test']) expect(seed).toContain(email);
    const cli = readFileSync(join(root, 'lib/synthetic/cli.ts'), 'utf8');
    expect(cli.indexOf('assertLocalSupabase')).toBeLessThan(cli.lastIndexOf('execFileSync'));
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPLY_SQL, CONFIRM, DRY_SQL, QA_EMAILS, decide } from './cleanup-synthetic.mjs';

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
    expect(scriptText).toContain('if (invoked && !process.env.VITEST) main()');
    expect(scriptText).toContain('function runSql');
    expect(scriptText.indexOf('function runSql')).toBeGreaterThan(scriptText.indexOf('export function decide'));
    expect(readFileSync(join(root, 'package.json'), 'utf8')).not.toContain('cleanup-synthetic');
    for (const dir of ['app', 'components', 'lib', 'packages']) {
      for (const file of files(join(root, dir))) expect(readFileSync(file, 'utf8')).not.toContain('cleanup-synthetic');
    }
    for (const name of readdirSync(join(root, 'supabase/migrations'))) expect(name).not.toContain('cleanup-synthetic');
  });

  it('dry-run counts and apply deletes synthetic rows without touching QA logins', () => {
    expect(DRY_SQL).not.toContain('DELETE');
    expect(DRY_SQL).toContain('auth.users kept');
    expect(APPLY_SQL.startsWith('BEGIN;')).toBe(true);
    expect(APPLY_SQL.trimEnd().endsWith('COMMIT;')).toBe(true);
    expect(APPLY_SQL).not.toMatch(/delete\s+from\s+auth\.users/i);
    expect(APPLY_SQL).not.toMatch(/delete\s+from\s+auth\.identities/i);
    expect(APPLY_SQL).not.toMatch(/delete\s+from\s+geo_county/i);
    expect(APPLY_SQL).not.toMatch(/delete\s+from\s+fas_service_county/i);
    expect(APPLY_SQL).not.toMatch(/delete\s+from\s+org\b/i);
    for (const email of QA_EMAILS) expect(scriptText).toContain(email);
    expect(APPLY_SQL).toContain(`external_id LIKE 'syn-%'`);
    expect(APPLY_SQL).toContain(`version ILIKE '%synthetic%'`);
    expect(APPLY_SQL).toContain(`file_path LIKE '/synthetic/%'`);
    expect(APPLY_SQL).not.toContain('v1-poverty-uninsured');
    expect(APPLY_SQL).not.toContain('v3-mental-health-draft');
    expect(APPLY_SQL).not.toContain('v0-draft');
  });

  it('refuses to connect unless George confirms, and never accepts fas-prod', () => {
    expect(decide([], {}).ok).toBe(false);
    expect(decide([], {}).reason).toContain('not run');
    expect(decide(['--dry-run'], { SUPABASE_DB_URL: localDb }).ok).toBe(false);
    expect(decide(['--dry-run', '--apply'], { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: localDb }).ok).toBe(false);
    const prod = { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: prodDb };
    expect(decide(['--dry-run', '--allow-hosted'], prod).reason).toContain('refusing');
    expect(decide(['--apply', '--allow-hosted'], prod).ok).toBe(false);
    const hosted = { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: devDb };
    expect(decide(['--apply'], hosted).ok).toBe(false);
    expect(decide(['--dry-run'], { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: localDb })).toMatchObject({ ok: true, mode: 'dry-run' });
    expect(decide(['--apply', '--allow-hosted'], hosted)).toMatchObject({ ok: true, mode: 'apply' });
    const other = { CLEANUP_SYNTHETIC_CONFIRM: CONFIRM, SUPABASE_DB_URL: 'postgres://db.dhlvtisumrvhnqbeidlt.supabase.co:5432/postgres' };
    expect(decide(['--apply', '--allow-hosted'], other).ok).toBe(false);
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

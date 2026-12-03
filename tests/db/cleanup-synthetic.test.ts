import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';
import { APPLY_SQL, COUNT_SQL, QA_EMAILS } from '../../scripts/cleanup-synthetic.mjs';

// Issue 481: dry-run counts, then apply deletes synthetic rows. The apply is rolled back
// so the seed e2e needs is still there when this file finishes. Local Docker only.
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`Missing ${name}. Run pnpm test:db`); })();
const dbUrl = need('SUPABASE_DB_URL');
const pg = assertLocalSupabase(need('SUPABASE_URL'), dbUrl);
const psql = (sql: string) => execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', sql], { encoding: 'utf8', env: localPgEnv(pg) }).trim();

describe('cleanup-synthetic against local Supabase (issue 481)', () => {
  it('dry-run counts, apply removes synthetic rows, and rollback puts them back', () => {
    const beforeSyn = Number(psql("SELECT count(*) FROM opportunity WHERE external_id LIKE 'syn-%'"));
    const beforeGeo = Number(psql('SELECT count(*) FROM geo_county'));
    const beforeExample = Number(psql("SELECT count(*) FROM source_registry WHERE name = 'example-monthly-source'"));
    const beforeEdits = Number(psql('SELECT count(*) FROM application_draft_edit'));
    const beforeAgg = psql('SELECT count(*) FROM aggregate_submission');
    const beforeKnow = psql('SELECT count(*) FROM org_knowledge');
    const emails = QA_EMAILS.map((email) => `'${email}'`).join(',');
    // The keep list also names fas-dev-only logins (norole2), so count the ones this database has instead of the list length.
    const beforeQa = Number(psql(`SELECT count(*) FROM auth.users WHERE email = ANY (ARRAY[${emails}])`));
    expect(beforeSyn).toBeGreaterThan(0);
    expect(beforeGeo).toBeGreaterThan(0);
    expect(beforeExample).toBe(1);
    expect(beforeEdits).toBeGreaterThan(0);
    expect(beforeQa).toBeGreaterThan(0);

    const dry = JSON.parse(psql(COUNT_SQL));
    expect(dry.opportunity).toBe(beforeSyn);

    const body = APPLY_SQL.replace(/^BEGIN;\n/, '').replace(/\nCOMMIT;\n$/, '');
    const out = psql(`
      BEGIN;
      ${body};
      SELECT 'syn_after=' || count(*) FROM opportunity WHERE external_id LIKE 'syn-%';
      SELECT 'admin_after=' || count(*) FROM auth.users WHERE email = ANY (ARRAY[${emails}]);
      SELECT 'geo_after=' || count(*) FROM geo_county;
      SELECT 'example_after=' || count(*) FROM source_registry WHERE name = 'example-monthly-source';
      SELECT 'sahie_after=' || count(*) FROM source_registry WHERE name = 'census-sahie';
      SELECT 'agg_after=' || count(*) FROM aggregate_submission;
      SELECT 'know_after=' || count(*) FROM org_knowledge;
      ROLLBACK;
    `);
    expect(out).toContain('syn_after=0');
    expect(out).toContain(`admin_after=${beforeQa}`);
    expect(out).toContain(`geo_after=${beforeGeo}`);
    expect(out).toContain('example_after=0');
    expect(out).toContain('sahie_after=1');
    expect(out).toContain(`agg_after=${beforeAgg}`);
    expect(out).toContain(`know_after=${beforeKnow}`);

    expect(Number(psql("SELECT count(*) FROM opportunity WHERE external_id LIKE 'syn-%'"))).toBe(beforeSyn);
    expect(Number(psql("SELECT count(*) FROM source_registry WHERE name = 'example-monthly-source'"))).toBe(1);
    expect(Number(psql('SELECT count(*) FROM application_draft_edit'))).toBe(beforeEdits);
    expect(Number(psql("SELECT count(*) FROM auth.users WHERE email = 'admin@example.test'"))).toBe(1);
    const editId = psql('SELECT application_draft_id FROM application_draft_edit LIMIT 1');
    expect(() => psql(`DELETE FROM application_draft_edit WHERE application_draft_id = '${editId}'`)).toThrow(/append-only/);
  });
});

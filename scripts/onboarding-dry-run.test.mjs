import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRY_CASE, countyStep, execute, line, localOnly, prerequisites, rehearse, seedStep, signoff, suppressionVerdict } from './onboarding-dry-run.mjs';

const RUNBOOK = readFileSync('docs/RUNBOOK_REAL_DATA.md', 'utf8');
const LOCAL_API = 'http://127.0.0.1:54321';
const LOCAL_DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

function mockDb({ second = 409, shown = 40, cases = 8 } = {}) {
  let n = cases;
  let status = null;
  const batch = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  return {
    org: async () => ({ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'FAS Synthetic' }),
    caseCount: async () => n,
    countyCount: async () => 29,
    commit: async (req) => {
      const body = await req.json();
      const fips = body.rows[0][body.headers.indexOf('county_fips')];
      if (fips === '49999') return Response.json({ error: 'county_fips invalid' }, { status: 422 });
      n += 1;
      status = 'committed';
      return Response.json({ batchId: batch, rows: 1 });
    },
    rollback: async () => {
      if (status !== 'committed') return Response.json({ error: 'already rolled back' }, { status: second });
      status = 'rolled_back';
      n -= 1;
      return Response.json({ ok: true }, { status: 200 });
    },
    batchStatus: async () => status,
    sharedViews: async () => ({
      m1_summary_shared: [{ n: shown }],
      m4_completion_by_income_band_shared: [{ completed: 12, closed: null }],
      m6_dollars_by_provider_group_shared: [{ episodes: 20 }],
    }),
  };
}

describe('onboarding dry run', () => {
  it('the runbook still names the real-load stops', () => {
    expect(prerequisites(RUNBOOK).ok).toBe(true);
    expect(signoff(RUNBOOK).ok).toBe(true);
    expect(prerequisites(RUNBOOK.replaceAll('F-603', 'legal')).ok).toBe(false);
    expect(line(prerequisites(''))).toMatch(/^FAIL prerequisites/);
  });

  it('refuses a non-local database and does not seed', async () => {
    expect(localOnly(LOCAL_API, LOCAL_DB).ok).toBe(true);
    expect(localOnly('https://example.supabase.co', 'postgresql://postgres@example.supabase.co/postgres').ok).toBe(false);
    let seeded = false;
    const result = await execute({
      api: 'https://example.supabase.co', dbUrl: 'postgresql://postgres@example.supabase.co/postgres',
      runbookText: RUNBOOK, env: {}, seed: async () => { seeded = true; }, signIn: async () => mockDb(),
    });
    expect(seeded).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.steps.map((s) => s.id)).toEqual(['prerequisites', 'local_only']);
  });

  it('suppression hides nulls, fails a count under 11, and fails an empty view', () => {
    expect(suppressionVerdict({
      m1_summary_shared: [{ n: 11 }],
      m4_completion_by_income_band_shared: [{ completed: null, closed: 30 }],
      m6_dollars_by_provider_group_shared: [{ episodes: null }],
    }).ok).toBe(true);
    expect(suppressionVerdict({ m1_summary_shared: [{ n: 10 }] }).ok).toBe(false);
    expect(suppressionVerdict({}).detail).toMatch(/not exercised/);
    expect(countyStep(29).ok).toBe(true);
    expect(countyStep(28).ok).toBe(false);
  });

  it('walks validation, upload, suppression and intake_rollback on a fake local database', async () => {
    const db = mockDb();
    const steps = await rehearse(db);
    expect(steps.map((s) => [s.id, s.ok])).toEqual([
      ['validation', true], ['upload', true], ['suppression', true], ['rollback', true],
    ]);
    expect(await db.caseCount()).toBe(8);
    expect(steps[1].detail).toContain('intake_commit');
    const leaked = await rehearse(mockDb({ shown: 4 }));
    expect(leaked.find((s) => s.id === 'suppression')?.ok).toBe(false);
    const twice = await rehearse(mockDb({ second: 200 }));
    expect(twice.find((s) => s.id === 'rollback')?.ok).toBe(false);
  });

  it('seeds, then prints PASS for every step when the local probe agrees', async () => {
    const db = mockDb();
    let seeded = false;
    const result = await execute({
      api: LOCAL_API, dbUrl: LOCAL_DB, runbookText: RUNBOOK, env: {},
      seed: async () => { seeded = true; }, signIn: async () => db,
    });
    expect(seeded).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.lines.every((l) => l.startsWith('PASS '))).toBe(true);
    expect(result.steps.map((s) => s.id)).toEqual([
      'prerequisites', 'local_only', 'synthetic_seed', 'counties', 'validation', 'upload', 'suppression', 'rollback', 'signoff',
    ]);
    expect(await seedStep({ org: async () => ({ id: 'nope', name: 'x' }), caseCount: async () => 0 })).toMatchObject({ ok: false });
    expect(DRY_CASE.startsWith('f604')).toBe(true);
  });
});

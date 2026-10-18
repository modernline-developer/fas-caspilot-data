/**
 * F-304 part 2 / F-306: the M1–M6 SQL views and suppress() against the local Supabase (CI only, via pnpm test:db).
 * Loads the F-103 generator through the same psql path as pnpm seed:synthetic, reads back through the views and
 * compares with tests/golden/metrics.json; then checks the shared views never show a cell below 11 and that RLS
 * applies through the views (security_invoker).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertLocalSupabase, localPgEnv } from '../../lib/db/local-pg';
import { Metrics, percentile, r4 } from '../../lib/metrics/compute';
import { compute, lastQuarters, quarterOf, toInput, type EpRow } from '../../lib/dashboard/metrics-query';
import { M4_QUARTERS } from '../../lib/dashboard/filters';
import { pairShown, suppressTable, THRESHOLD } from '../../lib/metrics/suppress';
import { generate, SYNTH_ORG, toSql } from '../../lib/synthetic/generate';

function need(name: string): string {
  if (!process.env[name]) throw new Error(`Missing ${name}. Run pnpm test:db`);
  return process.env[name] as string;
}
const API = need('SUPABASE_URL');
const ANON = need('SUPABASE_ANON_KEY');
const SVC = need('SUPABASE_SERVICE_ROLE_KEY');
const pg = assertLocalSupabase(API, need('SUPABASE_DB_URL'));
const BASE = ['m1_court_to_first_session', 'm2_application_to_decision', 'm3_never_started', 'm4_m5_m6_episodes'] as const;
const GOLDEN = JSON.parse(readFileSync(new URL('../golden/metrics.json', import.meta.url), 'utf8')) as { cases: { name: string; filters: Record<string, string>; expect: Record<string, unknown> }[] };
type Rec = Record<string, unknown>;

function psql(input: string): void {
  execFileSync('psql', ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-d', pg.database, '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input, encoding: 'utf8', env: localPgEnv(pg) });
}
const CLEAN = ['outcome_measure', 'delivery_episode', '"authorization"', 'application', '"case"', 'provider', 'upload_batch']
  .map((t) => `DELETE FROM ${t} WHERE org_id = '${SYNTH_ORG}' AND id::text LIKE 'f103%';`).join('\n');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(API, SVC, opts);
async function signIn(email: string): Promise<SupabaseClient> {
  const c = createClient(API, ANON, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: 'testpass123' });
  if (error) throw error;
  return c;
}
/** Rows of one view, optionally filtered in SQL; synthetic (F-103) rows only, since the seed also populates SYNTH_ORG. */
async function view(name: string, filters: Record<string, string> = {}, c: SupabaseClient = svc): Promise<Rec[]> {
  let q = c.from(name).select('*').eq('org_id', SYNTH_ORG);
  for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
  const { data, error } = await q;
  expect(error).toBeNull();
  return (data as Rec[]).filter((r) => String(r.case_id).startsWith('f103'));
}
const num = (x: unknown) => Number(x ?? 0);
const sum = (xs: Rec[], k: string) => xs.reduce((a, r) => a + num(r[k]), 0);
const ratio = (n: number, d: number) => (d ? r4(n / d) : null);
const dist = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return { n: s.length, median: percentile(s, 0.5), p25: percentile(s, 0.25), p75: percentile(s, 0.75) }; };

/** Aggregates base-view rows with the compute.ts definitions into the golden shape (SQL did the joins and filters). */
async function fromViews(filters: Record<string, string>) {
  const [m1, m2, m3, eps] = await Promise.all(BASE.map((v) => view(v, filters)));
  const started = m1!.filter((r) => r.days != null);
  const never = m3!.filter((r) => !r.started_within_window), byReason: Record<string, number> = {};
  for (const r of never) byReason[String(r.non_start_reason)] = (byReason[String(r.non_start_reason)] ?? 0) + 1;
  const done = eps!.filter((r) => r.completed);
  const band = (b: string | null) => {
    const xs = b == null ? eps! : eps!.filter((r) => (r.income_band ?? 'unknown') === b);
    const c = xs.filter((r) => r.completed).length, z = xs.filter((r) => r.closed).length;
    return { band: b ?? 'total', completed: c, closed: z, rate: ratio(c, z) };
  };
  const group = (g: 'affiliated' | 'other') => {
    const xs = eps!.filter((r) => r.provider_affiliated === (g === 'affiliated'));
    const units = sum(xs, 'units'), weighted = xs.reduce((a, r) => a + num(r.units) * num(r.rate), 0);
    return { group: g, dollars: sum(xs, 'dollars_paid'), episodes: xs.length, avgRatePerUnit: ratio(weighted, units) };
  };
  const groups = [group('affiliated'), group('other')], aff = groups[0]!.dollars, oth = groups[1]!.dollars;
  return {
    m1: { ...dist(started.map((r) => num(r.days))), stillWaitingShare: ratio(m1!.length - started.length, m1!.length) },
    m2: dist(m2!.filter((r) => r.days != null).map((r) => num(r.days))),
    m3: { approved: m3!.length, neverStarted: never.length, share: ratio(never.length, m3!.length), byReason },
    m4: { rows: [...new Set(eps!.map((r) => String(r.income_band ?? 'unknown')))].sort().map(band), total: band(null) },
    m5: { completedEpisodes: done.length, dollarsCompleted: sum(done, 'dollars_paid'), costPerCompleted: ratio(sum(done, 'dollars_paid'), done.length), programDollars: sum(eps!, 'dollars_paid'), programPerCompleted: ratio(sum(eps!, 'dollars_paid'), done.length) },
    m6: { affiliatedDollars: aff, otherDollars: oth, affiliatedShare: ratio(aff, aff + oth), groups },
  };
}

describe('F-304 metric views (generate(20, 20) golden)', () => {
  beforeAll(() => psql(toSql(generate(20, 20))));
  afterAll(() => psql(CLEAN));

  it('rls_guard_violations() stays empty with the new views and functions', async () => {
    const { data, error } = await svc.rpc('rls_guard_violations');
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it.each([{ n: 10, want: null }, { n: 11, want: 11 }, { n: 10, threshold: 10, want: 10 }])('suppress($n) → $want', async ({ n, threshold, want }) => {
    const { data, error } = await svc.rpc('suppress', threshold == null ? { n } : { n, threshold });
    expect(error).toBeNull();
    expect(data).toBe(want);
  });

  it('suppress_rate hides either side below 11 and rounds to 4 dp', async () => {
    expect((await svc.rpc('suppress_rate', { num: 10, den: 100 })).data).toBeNull();
    expect((await svc.rpc('suppress_rate', { num: 100, den: 10 })).data).toBeNull();
    expect(Number((await svc.rpc('suppress_rate', { num: 11, den: 44 })).data)).toBe(0.25);
  });

  it.each(GOLDEN.cases.filter((c) => !c.filters.from))('base views reproduce golden "$name"', async ({ filters, expect: want }) => {
    expect(await fromViews(filters.county ? { county_fips: filters.county } : {})).toEqual(want);
  });

  it('anon, board_viewer and other-org staff get no rows from the base views; admin does', async () => {
    const admin = await signIn('admin@example.test');
    expect((await view('m2_application_to_decision', {}, admin)).length).toBe(20);
    const outsiders = [createClient(API, ANON, opts), await signIn('board@example.test'), await signIn('other@example.test')];
    for (const c of outsiders) for (const v of BASE) {
      const { data } = await c.from(v).select('org_id').eq('org_id', SYNTH_ORG);
      expect(data ?? []).toEqual([]);
    }
  });
});

describe('F-306 shared views (generate(103, 200))', () => {
  beforeAll(() => psql(toSql(generate(103, 200))));
  afterAll(() => psql(CLEAN));
  const ok = (n: unknown) => n == null || Number(n) >= THRESHOLD;

  it('m1_summary_shared: n NULL or ≥ 11; percentiles NULL when n is', async () => {
    const { data, error } = await svc.from('m1_summary_shared').select('*');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    for (const r of data as Rec[]) {
      expect(ok(r.n)).toBe(true);
      if (r.n == null) expect([r.median_days, r.p25_days, r.p75_days]).toEqual([null, null, null]);
      if (r.still_waiting_share != null) expect(Number(r.still_waiting_share)).toBeLessThanOrEqual(1);
    }
    expect((data as Rec[]).some((r) => r.org_id === SYNTH_ORG && r.n != null)).toBe(true);
  });

  it('m4_completion_by_income_band_shared: counts NULL or ≥ 11; a shown pair has 0 or ≥ 11 not completed; rate NULL when a side is hidden', async () => {
    const { data, error } = await svc.from('m4_completion_by_income_band_shared').select('*');
    expect(error).toBeNull();
    for (const r of data as Rec[]) {
      expect(ok(r.completed) && ok(r.closed)).toBe(true);
      expect(r.period).toMatch(/^\d{4}-Q[1-4]$/);
      if (r.completed != null && r.closed != null) expect(pairShown(Number(r.completed), Number(r.closed))).toBe(true);
      if (r.completed == null || r.closed == null) expect(r.rate).toBeNull();
      else expect(Number(r.rate)).toBe(r4(Number(r.completed) / Number(r.closed)));
    }
    expect((data as Rec[]).some((r) => r.org_id === SYNTH_ORG && r.rate != null)).toBe(true);
  });

  it('m6_dollars_by_provider_group_shared: episodes NULL or ≥ 11; dollars and rate hidden with it', async () => {
    const { data, error } = await svc.from('m6_dollars_by_provider_group_shared').select('*');
    expect(error).toBeNull();
    for (const r of data as Rec[]) {
      expect(ok(r.episodes)).toBe(true);
      if (r.episodes == null) expect([r.dollars, r.avg_rate_per_unit]).toEqual([null, null]);
    }
    expect((data as Rec[]).filter((r) => r.org_id === SYNTH_ORG && r.episodes != null).length).toBe(2);
  });
});

// F-306 fix: the band-table shared views apply suppressTable's complementary rule in SQL, so a reader of a view can't
// recover a hidden band or group from the published column total. Fixture org F306: bands a=30, b=25, c=5 completed
// episodes in 2026-Q3 (c hidden, b the next-smallest, so hidden as complementary), plus 5 band-a episodes that did not
// complete in 2025-Q4 (inside the 12 months to 2026-Q3, outside those to 2026-Q4); 8 affiliated + 57 other episodes (M6).
describe('F-306 complementary suppression in the shared views', () => {
  const ORG = 'f3060000-0000-4000-8000-000000000306', PROV = 'f3060005-0000-4000-8000-000000000001';
  const id = (k: number, i: number) => `f306000${k}-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const bands = [...Array(30).fill('a'), ...Array(25).fill('b'), ...Array(5).fill('c'), ...Array(5).fill('a')] as string[];
  const late = (i: number) => i >= 60; // the 5 band-a episodes that did not complete
  const vals = (rows: string[][]) => rows.map((r) => `(${r.join(',')})`).join(',\n');
  const DROP = ['delivery_episode', '"authorization"', 'application', '"case"', 'provider'].map((t) => `DELETE FROM ${t} WHERE org_id = '${ORG}';`).join('\n') + `\nDELETE FROM org WHERE id = '${ORG}';`;
  beforeAll(() => psql(`BEGIN;\n${DROP}
INSERT INTO org (id, name, state) VALUES ('${ORG}', 'F-306 fixture (synthetic)', 'UT');
INSERT INTO provider (id, org_id, name, provider_affiliated) VALUES ('${PROV}', '${ORG}', 'Synthetic affiliated', true);
INSERT INTO "case" (id, org_id, court_involved, income_band) VALUES\n${vals(bands.map((b, i) => [`'${id(1, i)}'`, `'${ORG}'`, 'false', `'${b}'`]))};
INSERT INTO application (id, org_id, case_id) VALUES\n${vals(bands.map((_, i) => [`'${id(2, i)}'`, `'${ORG}'`, `'${id(1, i)}'`]))};
INSERT INTO "authorization" (id, org_id, application_id, service_type, provider_id, units, rate) VALUES\n${vals(bands.map((_, i) => [`'${id(3, i)}'`, `'${ORG}'`, `'${id(2, i)}'`, "'therapy'", i % 7 === 0 && i < 56 ? `'${PROV}'` : 'NULL', '12', '100']))};
INSERT INTO delivery_episode (id, org_id, authorization_id, discharge_status, last_session_date, dollars_paid) VALUES\n${vals(bands.map((_, i) => [`'${id(4, i)}'`, `'${ORG}'`, `'${id(3, i)}'`, late(i) ? "'dropped'" : "'completed'", late(i) ? "'2025-11-15'" : "'2026-08-15'", '1000']))};
COMMIT;`));
  afterAll(() => psql(DROP));

  /** Every org's base rows, so the SQL views can be compared with the TS rule on exactly the same input. */
  async function byOrg(): Promise<Map<string, EpRow[]>> {
    const { data, error } = await svc.from('m4_m5_m6_episodes').select('org_id,episode_id,case_id,discharge_status,dollars_paid,anchor_date,income_band,provider_affiliated,rate,units');
    expect(error).toBeNull();
    const out = new Map<string, EpRow[]>();
    for (const r of data as (EpRow & { org_id: string })[]) out.set(r.org_id, [...(out.get(r.org_id) ?? []), r]);
    return out;
  }
  const shared = async (v: string, key: string) => {
    const { data, error } = await svc.from(v).select('*');
    expect(error).toBeNull();
    return (data as Rec[]).map((r): Rec => ({ ...r, rate: r.rate == null ? null : Number(r.rate), dollars: r.dollars == null ? null : Number(r.dollars), avg_rate_per_unit: r.avg_rate_per_unit == null ? null : Number(r.avg_rate_per_unit) }))
      .sort((a, b) => String(a[key]).localeCompare(String(b[key])));
  };
  // The SQL view counts the 12 months ending in `period` and applies the complement rule, so it equals compute.m4 (suppressTable with
  // pairs [['completed','closed']]) over the same window, for every window that has rows.
  const nextQuarter = (q: string) => { const [y, n] = q.split('-Q').map(Number) as [number, number]; return n === 4 ? `${y + 1}-Q1` : `${y}-Q${n + 1}`; };
  const m4Periods = (rows: EpRow[]) => [...new Set(rows.flatMap((r) => { const q = quarterOf(r.anchor_date); return q ? [q, nextQuarter(q), nextQuarter(nextQuarter(q)), nextQuarter(nextQuarter(nextQuarter(q)))] : []; }))].sort();
  const m4Window = (rows: EpRow[], period: string) => rows.filter((r) => lastQuarters(period, M4_QUARTERS).includes(quarterOf(r.anchor_date) as string));
  const m4Rows = (rows: EpRow[], period: string) => compute.m4(m4Window(rows, period)).rows.map((r) => ({ income_band: r.band, completed: r.completed, closed: r.closed, rate: r.rate, suppressed: r.suppressed, complementary: r.complementary }));
  const m6Ts = (rows: EpRow[]) => {
    const groups = Metrics.m6(toInput.eps(rows)).groups.filter((g) => g.episodes > 0);
    const t = suppressTable(groups, { countKeys: ['episodes'], rateKeys: ['dollars', 'avgRatePerUnit'], total: { episodes: groups.reduce((a, g) => a + g.episodes, 0) } });
    return t.rows.map((g) => ({ provider_group: g.group, dollars: g.dollars, episodes: g.episodes, avg_rate_per_unit: g.avgRatePerUnit, suppressed: g.suppressed, complementary: g.complementary }));
  };
  const pick = (xs: Rec[], org: string, cols: string[], period?: string) => xs.filter((r) => r.org_id === org && (period == null || r.period === period)).map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
  const M4_COLS = ['income_band', 'completed', 'closed', 'rate', 'suppressed', 'complementary'];

  it('fixture: 12 months to 2026-Q3, band a 30 of 35 hidden by the complement rule; to 2026-Q4, band c hidden and b complementary; M6 both groups hidden', async () => {
    const all = await shared('m4_completion_by_income_band_shared', 'income_band');
    expect([...new Set(pick(all, ORG, ['period']).map((r) => r.period))].sort()).toEqual(['2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4', '2027-Q1', '2027-Q2']);
    expect(pick(all, ORG, M4_COLS, '2025-Q4')).toEqual([{ income_band: 'a', completed: null, closed: null, rate: null, suppressed: true, complementary: false }]);
    expect(pick(all, ORG, M4_COLS, '2026-Q3')).toEqual([
      { income_band: 'a', completed: null, closed: null, rate: null, suppressed: true, complementary: false },
      { income_band: 'b', completed: 25, closed: 25, rate: 1, suppressed: false, complementary: false },
      { income_band: 'c', completed: null, closed: null, rate: null, suppressed: true, complementary: false },
    ]);
    expect(pick(all, ORG, M4_COLS, '2026-Q4')).toEqual([
      { income_band: 'a', completed: 30, closed: 30, rate: 1, suppressed: false, complementary: false },
      { income_band: 'b', completed: null, closed: null, rate: null, suppressed: true, complementary: true },
      { income_band: 'c', completed: null, closed: null, rate: null, suppressed: true, complementary: false },
    ]);
    const m6 = pick(await shared('m6_dollars_by_provider_group_shared', 'provider_group'), ORG, ['provider_group', 'episodes', 'dollars', 'suppressed', 'complementary']);
    expect(m6).toEqual([
      { provider_group: 'affiliated', episodes: null, dollars: null, suppressed: true, complementary: false },
      { provider_group: 'other', episodes: null, dollars: null, suppressed: true, complementary: true },
    ]);
  });

  it('every org: the SQL views equal suppressTable on the same rows, and no column has exactly one hidden cell under a shown total', async () => {
    const [orgs, m4, m6] = [await byOrg(), await shared('m4_completion_by_income_band_shared', 'income_band'), await shared('m6_dollars_by_provider_group_shared', 'provider_group')];
    expect(orgs.has(ORG) && orgs.has(SYNTH_ORG)).toBe(true);
    for (const [org, rows] of orgs) {
      expect([org, [...new Set(pick(m4, org, ['period']).map((r) => r.period))].sort()]).toEqual([org, m4Periods(rows)]);
      for (const p of m4Periods(rows)) {
        expect([org, p, pick(m4, org, M4_COLS, p)]).toEqual([org, p, m4Rows(rows, p)]);
        const t = Metrics.m4(toInput.eps(m4Window(rows, p))).total;
        for (const k of ['completed', 'closed']) if (pairShown(t.completed, t.closed)) expect([org, p, k, m4.filter((r) => r.org_id === org && r.period === p && r[k] == null).length]).not.toEqual([org, p, k, 1]);
      }
      expect([org, pick(m6, org, ['provider_group', 'dollars', 'episodes', 'avg_rate_per_unit', 'suppressed', 'complementary'])]).toEqual([org, m6Ts(rows)]);
      if (rows.length >= THRESHOLD) expect([org, m6.filter((r) => r.org_id === org && r.episodes == null).length]).not.toEqual([org, 1]);
    }
  });
});

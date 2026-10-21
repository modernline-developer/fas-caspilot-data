import type { SupabaseClient } from '@supabase/supabase-js';
import { NeedMapQuery } from '@/lib/need-map/query';
import { COUNTIES } from '@/lib/synthetic/generate';

/** PostgREST's `max_rows` (supabase/config.toml and the hosted default): no response carries more rows than this. */
export const MAX_ROWS = 1000;
type Row = Record<string, unknown>;

/**
 * A tiny read-only PostgREST stand-in for unit tests: `eq`, `in`, `gte`/`lte` (text compare), `order` (text order, as Postgres sorts `text`),
 * `limit`, `range`, and the server row cap. Unordered reads return rows in table (insertion) order.
 * `public_indicator_latest_vintage` stands in for the SQL view (tests/db/latest-vintage.test.ts pins the SQL itself).
 */
export function fakePostgrest(tables: Record<string, Row[]>, maxRows = MAX_ROWS): SupabaseClient {
  const from = (table: string) => {
    let rows = table === 'public_indicator_latest_vintage' ? latestPerSource(tables.public_indicator ?? [])
      : table === 'public_indicator_current' ? currentIndicators(tables.public_indicator ?? [])
      : table === 'case_referral_source' ? referralSources(tables)
      : [...(tables[table] ?? [])];
    let start = 0;
    let end = Infinity;
    const q = {
      select: () => q,
      eq: (col: string, v: unknown) => ((rows = rows.filter((r) => r[col] === v)), q),
      in: (col: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[col]))), q),
      gte: (col: string, v: string) => ((rows = rows.filter((r) => String(r[col]) >= v)), q),
      lte: (col: string, v: string) => ((rows = rows.filter((r) => String(r[col]) <= v)), q),
      or: () => q, // not modelled: keeps every row
      order: (col: string, o: { ascending?: boolean } = {}) => {
        const dir = o.ascending === false ? -1 : 1;
        rows.sort((a, b) => (String(a[col]) < String(b[col]) ? -dir : String(a[col]) > String(b[col]) ? dir : 0));
        return q;
      },
      limit: (n: number) => ((end = start + n - 1), q),
      range: (a: number, b: number) => ((start = a), (end = b), q),
      then: <T>(ok: (r: { data: Row[]; error: null }) => T) => Promise.resolve({ data: rows.slice(start, Math.min(end + 1, start + maxRows)), error: null }).then(ok),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

function referralSources(tables: Record<string, Row[]>): Row[] {
  if (tables.case_referral_source) return tables.case_referral_source.map((r) => ({ ...r }));
  const seen = new Set<string>();
  for (const r of tables.case ?? []) {
    const v = r.referral_source;
    if (typeof v === 'string' && v.trim()) seen.add(v);
  }
  return [...seen].map((referral_source) => ({ referral_source }));
}

/** Stand-in for `public_indicator_current`: Utah rows whose vintage is the newest for that indicator code. */
function currentIndicators(rows: Row[]): Row[] {
  const utah = rows.filter((r) => String(r.geo_fips ?? '').startsWith('49'));
  const newest = new Map<string, string>();
  for (const r of utah) {
    const code = String(r.indicator_code), vintage = String(r.vintage), seen = newest.get(code);
    if (seen === undefined || NeedMapQuery.newer(vintage, seen)) newest.set(code, vintage);
  }
  return utah.filter((r) => newest.get(String(r.indicator_code)) === String(r.vintage));
}

function latestPerSource(rows: Row[]): Row[] {
  const best = new Map<string, string>();
  for (const r of rows) {
    const [id, v, seen] = [String(r.source_id), String(r.vintage), best.get(String(r.source_id))];
    if (seen === undefined || NeedMapQuery.newer(v, seen)) best.set(id, v);
  }
  return [...best].map(([source_id, vintage]) => ({ source_id, vintage }));
}

/** fas-dev shape (QA audit 2026-10-18): Utah Courts FY2010–FY2026 load first (1,972 rows), then one Census vintage each. */
export function rowCapTables(): Record<string, Row[]> {
  const sources = [
    { id: 'src-courts', name: 'ut_courts', last_success_at: '2026-10-01T00:00:00Z', cadence: 'annual', status: 'active', owner: 'Utah Courts' },
    { id: 'src-acs', name: 'census-acs', last_success_at: '2026-09-01T00:00:00Z', cadence: 'annual', status: 'active', owner: 'Census' },
    { id: 'src-sahie', name: 'census-sahie', last_success_at: '2026-09-01T00:00:00Z', cadence: 'annual', status: 'active', owner: 'Census' },
  ];
  const indicators: Row[] = [];
  const add = (source_id: string, indicator_code: string, vintage: string, unit: string) =>
    COUNTIES.forEach((c, i) => indicators.push({ id: `pi-${String(indicators.length).padStart(5, '0')}`, source_id, indicator_code, geo_fips: c.fips, value: i + 1, moe: null, unit, vintage }));
  for (let fy = 2010; fy <= 2026; fy++) for (const code of ['court_filings_total', 'court_filings_district', 'court_filings_justice', 'court_filings_juvenile']) add('src-courts', code, `FY${fy}`, 'count');
  add('src-acs', 'single_parent_pct', '2024', 'percent');
  add('src-sahie', 'uninsured_rate', '2023', 'percent');
  return { source_registry: sources, public_indicator: indicators };
}

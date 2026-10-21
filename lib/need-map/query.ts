import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from '../db/fetch-all';
import { COUNTIES } from '../synthetic/generate';
import { AHRF_FIELDS } from '../trust/hrsa-citation';
import { ahrfPanel, type AhrfPanelModel, type Audience } from './ahrf-panel';
import { NeedBins } from './bins';
import { FasCounties, type FasRow } from './fas-counties';
import { NeedRank } from './rank';
import type { NeedComponent } from '../need-score/compute';
import { PARTIAL_OK } from '../need-score/derived';
import { reliabilityFlags, type ShownFlag } from '../need-score/reliability';

const AHRF_CODE = new Set<string>(AHRF_FIELDS);

export type ConfigRow = { version: string; created_at: string; approved_by: string | null; weights?: Record<string, number> | null };
export type ScoreRow = { version: string; geo_fips: string; score: number | string; components?: Record<string, NeedComponent> | null };
export type IndicatorRow = { source_id: string; indicator_code: string; geo_fips: string; value: number | string | null; moe: number | string | null; unit: string | null; vintage: string };
export type SourceRow = { id: string; name: string; last_success_at: string | null };
export type NeedInput = { configs: ConfigRow[]; scores: ScoreRow[]; indicators: IndicatorRow[]; sources: SourceRow[]; fas: FasRow[] };
export type BuildOptions = { fas?: boolean; county?: string; audience?: Audience };
export type CountyRow = {
  fips: string; name: string; fas: boolean; rank: string; score: string; bin: string; status: string; cells: Record<string, string>; value: number | null; binNo: number | null;
  /** Numeric indicator values behind `cells` (null when not loaded or not published), for comparisons. */ values: Record<string, number | null>;
  /** F-210c: inputs marked low reliability in this county's stored score (still scored, never hidden). */ flags?: ShownFlag[];
  /** D-042 amendment: labels of the inputs a partial score was computed without (empty for a full score). */ partial?: string[];
};
export type Column = { code: string; label: string; note: string; unit: string | null };
export type ColumnSource = { code: string; name: string; vintage: string; asOf: string };
/** `rows` honours the FAS filter; `counties` is always all 29 (the map greys non-FAS counties instead of dropping them). */
export type NeedTableData = { version: string | null; hasData: boolean; columns: Column[]; sources: ColumnSource[]; rows: CountyRow[]; counties: CountyRow[]; footer: string; /** Selected county, trimmed for the audience. */ ahrf?: AhrfPanelModel | null };

export const NOT_YET = 'Not available yet';
export const NOT_PUBLISHED = 'Not published';
const INDICATORS: Record<string, { label: string; noun?: string }> = {
  uninsured_rate: { label: 'Uninsured rate' },
  uninsured_count: { label: 'Uninsured', noun: 'people' },
  poverty_rate: { label: 'Poverty rate' },
  poverty_count: { label: 'In poverty', noun: 'people' },
  total_households: { label: 'Households', noun: 'households' },
  total_population: { label: 'Population', noun: 'people' },
  veteran_population: { label: 'Veterans', noun: 'veterans' },
  child_poverty_rate: { label: 'Child poverty rate' },
  child_poverty_count: { label: 'In child poverty', noun: 'people' },
  single_parent_pct: { label: 'Single-parent households' },
  single_parent_households: { label: 'Single-parent households (count)', noun: 'households' },
  no_vehicle_pct: { label: 'No-vehicle households' },
  no_vehicle_households: { label: 'No-vehicle households (count)', noun: 'households' },
  court_filings_total: { label: 'Court filings (all courts)', noun: 'filings' },
  court_filings_district: { label: 'Court filings (district)', noun: 'filings' },
  court_filings_justice: { label: 'Court filings (justice)', noun: 'filings' },
  court_filings_juvenile: { label: 'Court filings (juvenile)', noun: 'filings' },
  court_filings_juvenile_per_1000: { label: 'Juvenile court filings per 1,000 residents' },
  mental_distress_rate: { label: 'Frequent mental distress (adults)' },
  depression_rate: { label: 'Depression (adults)' },
  mh_hpsa_designated: { label: 'Mental health shortage area (1 = yes)' },
  mh_hpsa_score_max: { label: 'Mental health shortage score (HRSA)' },
  mh_hpsa_designated_population: { label: 'Population in a mental health shortage area', noun: 'people' },
};
const SOURCES: Record<string, string> = {
  'census-sahie': 'Census SAHIE', 'census-saipe': 'Census SAIPE', 'census-acs': 'Census ACS 5-year', ut_courts: 'Utah State Courts',
  'cdc-places': 'CDC PLACES', 'hrsa-hpsa-mh': 'HRSA mental health shortage areas',
};

export class NeedMapQuery {
  static label(code: string): string {
    const words = code.replace(/_/g, ' ');
    return INDICATORS[code]?.label ?? words.charAt(0).toUpperCase() + words.slice(1);
  }

  /** `+x.xx` / `−x.xx` (U+2212, DESIGN general rule 6). */
  static signed(n: number): string {
    return `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}`;
  }

  /** Row label: `<Name> County, rank n of N, need score ±x.xx` or `<Name> County, not published`; `, FAS county` appended for service counties. */
  static rowLabel(row: CountyRow): string {
    const base = row.status === 'Ranked' ? `${row.name}, rank ${row.rank}, need score ${row.score}` : `${row.name}, ${row.status.toLowerCase()}`;
    const part = row.status === 'Ranked' && row.partial?.length ? `${base}, partial score` : base;
    return row.fas ? `${part}, FAS county` : part;
  }

  static eyebrow(role: unknown): string {
    return role === 'board_viewer' ? 'BOARD' : 'WORKSPACE';
  }

  /** Newest approved version only; unapproved versions never show. */
  static approved<T extends ConfigRow>(configs: T[]): T | null {
    const ok = configs.filter((c) => c.approved_by !== null);
    ok.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return ok[0] ?? null;
  }

  /** Vintage order: the last 4-digit year first (`FY2023` < `2024`; `2019-2023` is 2023), then the text. */
  static newer(a: string, b: string): boolean {
    const year = (v: string) => Number(v.match(/\d{4}(?!.*\d{4})/)?.[0] ?? -1);
    return year(a) !== year(b) ? year(a) > year(b) : a > b;
  }

  /** Keep each indicator's newest vintage only (by `newer`, never plain text order across formats). */
  static latest<T extends { indicator_code: string; vintage: string }>(rows: T[]): T[] {
    const newest = new Map<string, string>();
    for (const r of rows) {
      const seen = newest.get(r.indicator_code);
      if (seen === undefined || NeedMapQuery.newer(r.vintage, seen)) newest.set(r.indicator_code, r.vintage);
    }
    return rows.filter((r) => newest.get(r.indicator_code) === r.vintage);
  }

  static cell(row: IndicatorRow | undefined): string {
    if (!row) return NOT_YET;
    if (row.value === null || row.unit === 'not_published') return NOT_PUBLISHED;
    const n = Number(row.value);
    const plain = n.toLocaleString('en-US');
    const noun = INDICATORS[row.indicator_code]?.noun;
    const value = row.unit === 'percent' ? `${n}%` : row.unit === 'count' && noun ? `${plain} ${noun}` : plain;
    return row.moe === null ? value : `${value} ± ${Number(row.moe).toLocaleString('en-US')}`;
  }

  static monthYear(iso: string): string {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  /** Source name, vintage and as-of month for one indicator column (panel rows; the column note is `<name> <vintage>`). */
  static columnSource(row: IndicatorRow, sources: SourceRow[]): ColumnSource {
    const src = sources.find((s) => s.id === row.source_id);
    const name = src ? SOURCES[src.name] ?? src.name : 'Unknown source';
    const asOf = src?.last_success_at ? NeedMapQuery.monthYear(src.last_success_at) : NOT_YET;
    return { code: row.indicator_code, name, vintage: row.vintage, asOf };
  }

  /** Stored low-reliability components with the input label and the source's display name. */
  static flags(components: Record<string, NeedComponent> | null | undefined, sources: SourceRow[]): ShownFlag[] {
    return reliabilityFlags(components).map((f) => {
      const src = sources.find((s) => s.id === f.source_id);
      return { ...f, label: NeedMapQuery.label(f.code), source: src ? SOURCES[src.name] ?? src.name : 'Unknown source' };
    });
  }

  /** D-042 amendment: `PARTIAL_OK` inputs the approved weights use that a stored score has no component for, as labels. */
  static partial(weights: Record<string, number> | null | undefined, components: Record<string, NeedComponent> | null | undefined): string[] {
    if (!weights || !components || Object.keys(components).length === 0) return [];
    return Object.keys(weights).filter((k) => PARTIAL_OK.has(k) && !(k in components)).map(NeedMapQuery.label);
  }

  /** `latest` is the newest `last_success_at` among the sources in use (ISO). */
  static footer(version: string | null, sources: ColumnSource[], latest: string | null): string {
    const names = [...new Set(sources.map((s) => s.name))].join(', ') || NOT_YET;
    return `Public sources: ${names} · Need score version ${version ?? NOT_YET} · ${latest ? `as of ${NeedMapQuery.monthYear(latest)}` : 'date not available yet'}`;
  }

  /** All 29 counties; `opts.fas` keeps FAS service counties only, each with its statewide rank. */
  static build(input: NeedInput, opts: BuildOptions = {}): NeedTableData {
    const config = NeedMapQuery.approved(input.configs), version = config?.version ?? null;
    const fas = FasCounties.fromRows(input.fas);
    const indicators = NeedMapQuery.latest(input.indicators.filter((i) => !AHRF_CODE.has(i.indicator_code)));
    const codes = [...new Set(indicators.map((i) => i.indicator_code))].sort();
    const sources = codes.map((code) => NeedMapQuery.columnSource(indicators.find((i) => i.indicator_code === code) as IndicatorRow, input.sources));
    const columns = sources.map((s) => ({ code: s.code, label: NeedMapQuery.label(s.code), note: `${s.name} ${s.vintage}`, unit: indicators.find((i) => i.indicator_code === s.code)?.unit ?? null }));
    const latest = input.sources.filter((s) => indicators.some((i) => i.source_id === s.id)).map((s) => s.last_success_at ?? '').sort().at(-1) || null;
    const scored = COUNTIES.map((c) => {
      const hit = input.scores.find((s) => s.version === version && s.geo_fips === c.fips);
      return { fips: c.fips, score: hit ? Number(hit.score) : null, flags: NeedMapQuery.flags(hit?.components, input.sources), partial: hit ? NeedMapQuery.partial(config?.weights, hit.components) : [] };
    });
    const ranks = NeedRank.rank(scored);
    const bins = NeedBins.assign(scored);
    const binMax = Math.max(0, ...bins.values());
    const counties = COUNTIES.map((c, i) => {
      const score = scored[i]?.score ?? null;
      const missing = version === null ? NOT_YET : NOT_PUBLISHED;
      const rowsFor = codes.map((code) => [code, indicators.find((r) => r.indicator_code === code && r.geo_fips === c.fips)] as const);
      const cells = Object.fromEntries(rowsFor.map(([code, r]) => [code, NeedMapQuery.cell(r)]));
      const values = Object.fromEntries(rowsFor.map(([code, r]) => [code, r && r.value !== null && r.unit !== 'not_published' ? Number(r.value) : null]));
      return { fips: c.fips, name: `${c.name} County`, fas: fas.has(c.fips), cells, values, status: score === null ? missing : 'Ranked',
        rank: ranks.has(c.fips) ? `${ranks.get(c.fips)} of ${ranks.size}` : missing,
        score: score === null ? missing : NeedMapQuery.signed(score),
        bin: bins.has(c.fips) ? `${bins.get(c.fips)} of ${binMax}` : missing,
        value: score, binNo: bins.get(c.fips) ?? null, flags: scored[i]?.flags ?? [], partial: scored[i]?.partial ?? [] };
    });
    counties.sort((a, b) => (ranks.get(a.fips) ?? Infinity) - (ranks.get(b.fips) ?? Infinity) || a.name.localeCompare(b.name));
    const rows = counties.filter((r) => !opts.fas || r.fas);
    const hasData = indicators.length > 0 || ranks.size > 0;
    return { version, hasData, columns, sources, rows, counties, footer: NeedMapQuery.footer(version, sources, latest) };
  }

  static async load(client: SupabaseClient, opts: BuildOptions = {}): Promise<NeedTableData> {
    const [configs, scores, indicators, sources, fas] = await Promise.all([
      client.from('need_score_config').select('version,created_at,approved_by,weights'),
      client.from('need_score').select('version,geo_fips,score,components'),
      fetchAll<IndicatorRow>((from, to) => client.from('public_indicator').select('source_id,indicator_code,geo_fips,value,moe,unit,vintage').order('id').range(from, to)),
      client.from('source_registry').select('id,name,last_success_at'),
      client.from('fas_service_county').select('fips'),
    ]);
    for (const r of [configs, scores, sources, fas]) {
      if (r.error) throw new Error(r.error.message);
    }
    const built = NeedMapQuery.build({
      configs: configs.data ?? [], scores: scores.data ?? [], indicators, sources: sources.data ?? [], fas: fas.data ?? [],
    }, opts);
    const county = opts.county && /^49\d{3}$/.test(opts.county) ? opts.county : '';
    const scored = built.counties.map((c) => ({ fips: c.fips, score: c.value }));
    return { ...built, ahrf: county ? ahrfPanel(indicators, county, opts.audience ?? 'public', scored) : null };
  }
}

/** AHRF derived-metric exports and the staff-only need-score v2 cross-check. Weights are not read or written here. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { suppressCount, suppressRate } from '../metrics/suppress';
import { AHRF_GROUPS, HRSA_AHRF_CITATION, HRSA_NOT_ENDORSED, hrsaSourceLine, type HrsaSource } from '../trust/hrsa-citation';

export const SUPPRESSED = '<11';
export const SUPPRESSED_SR = 'suppressed, fewer than 11';
export const NOT_PUBLISHED = 'Not published';
export const CMHC_NOTE = 'AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.';
export const AHRF_AS_OF = 'Jan 2026';
const POP = 'popn_est_24';
const CMHC = 'comn_mentl_hlth_ctr_24';
const BANNED = /dent/i;

const PER_10K: ReadonlyArray<readonly [string, string]> = [
  ['np_npi_24', 'np_per_10k'], ['pa_npi_24', 'pa_per_10k'], ['aprn_npi_24', 'aprn_per_10k'],
  ['fedly_qualfd_hlth_ctr_24', 'fqhc_per_10k'], ['rural_hlth_clincs_24', 'rhc_per_10k'],
  ['nhsc_mentl_hlth_sites_24', 'nhsc_sites_per_10k'], ['nhsc_fte_mentl_hlth_provdr_24', 'nhsc_mh_fte_per_10k'],
  ['food_stamp_recpnt_snap_est_22', 'snap_per_10k'], ['hhld_publc_assistnc_incom_23', 'public_assistance_hh_per_10k'],
  ['hhld_ssi_23', 'ssi_hh_per_10k'],
];
const PCT: ReadonlyArray<readonly [string, string | null, string]> = [
  ['pers_povty_0_17_pct_23', 'pers_povty_0_17_23', 'child_poverty_0_17_pct'],
  ['child_povty_famls_5_17_pct_23', 'child_povty_famls_5_17_23', 'child_poverty_5_17_pct'],
  ['pers_noins_lt19_pct_22', 'pers_noins_lt19_22', 'child_uninsured_pct'],
  ['disbld_civ_nonnstl_lt18_pct_23', 'disbld_civ_nonnstl_lt18_23', 'disability_under_18_pct'],
  ['disbld_civ_nonnstl_18_64_pct_23', 'disbld_civ_nonnstl_18_64_23', 'disability_18_64_pct'],
  ['unemply_rate_ge16_24', null, 'unemployment_pct'],
];
const HPSA: ReadonlyArray<readonly [string, string]> = [['hpsa_mentl_hlth_25', 'mh_hpsa'], ['hpsa_prim_care_25', 'pc_hpsa']];
const STAFF_COUNTS: ReadonlyArray<readonly [string, string]> = [
  ...PER_10K.map(([code, metric]) => [code, `count_${metric.replace('_per_10k', '')}`] as const),
  [CMHC, 'count_cmhc'], [POP, 'count_population'], ['births_3yr_avg_23', 'count_births'], ['lo_birth_wgt_3yr_avg_23', 'count_low_birth_weight'],
  ['pers_povty_0_17_23', 'count_child_poverty_0_17'], ['child_povty_famls_5_17_23', 'count_child_poverty_5_17'],
  ['pers_noins_lt19_22', 'count_child_uninsured'], ['disbld_civ_nonnstl_lt18_23', 'count_disability_under_18'], ['disbld_civ_nonnstl_18_64_23', 'count_disability_18_64'],
];
const SOURCE_CODES = [
  POP, CMHC, 'births_3yr_avg_23', 'lo_birth_wgt_3yr_avg_23', 'rural_urban_contnm_23',
  ...PER_10K.map(([code]) => code), ...PCT.map(([code, count]) => count ?? code), ...HPSA.map(([code]) => code),
];

export type AhrfPoint = { fips: string; code: string; value: number | null };
export type Audience = 'shared' | 'staff';
export type Metric = { fips: string; metric: string; value: string; screenReader: string };
export type AhrfFigure = { label: string; value: string; kind: 'value'; sourceLabel: string; asOf: string };
type Shown = { value: string; screenReader: string };

const shown = (value: string): Shown => ({ value, screenReader: value });
const missing = (): Shown => shown(NOT_PUBLISHED);
const hidden = (): Shown => ({ value: SUPPRESSED, screenReader: SUPPRESSED_SR });
const num = (n: number): string => { const r = Math.round(n * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
const small = (n: number): boolean => n !== 0 && suppressCount(n).suppressed;
const at = (rows: readonly AhrfPoint[], fips: string, code: string): number | null | undefined =>
  rows.find((r) => r.fips === fips && r.code === code)?.value;
const allowed = new Set(AHRF_GROUPS.flatMap((g) => g.fields));

export function keptPoints(rows: readonly AhrfPoint[]): AhrfPoint[] {
  return rows.filter((r) => /^49\d{3}$/.test(r.fips) && allowed.has(r.code) && !BANNED.test(r.code));
}

function per10k(count: number | null | undefined, pop: number | null | undefined): Shown {
  if (count == null || pop == null) return missing();
  if (count === 0) return shown('0');
  if (pop === 0 || suppressRate(count, pop).suppressed) return pop === 0 ? missing() : hidden();
  return shown(num((count / pop) * 10000));
}

function percent(pct: number | null | undefined, count: number | null | undefined, pop: number | null | undefined): Shown {
  if (pct == null || !Number.isFinite(pct)) return missing();
  if (count === 0) return pct === 0 ? shown('0') : missing();
  if (count != null && small(count)) return hidden();
  if (count == null && pct > 0 && pop != null && pop > 0 && small((pop * pct) / 100)) return hidden();
  return pct === 0 ? shown('0') : shown(num(pct));
}

const HPSA_LABEL = ['none', 'whole', 'part'] as const;
function hpsaFlag(v: number | null | undefined): Shown {
  return v == null || HPSA_LABEL[v] == null ? missing() : shown(HPSA_LABEL[v]);
}

function lowBirthWeight(low: number | null | undefined, births: number | null | undefined): Shown {
  if (low == null || births == null || (births === 0 && low !== 0)) return missing();
  if (low === 0) return shown('0');
  if (small(low) || small(births)) return hidden();
  return shown(num((low / births) * 100));
}

function countShown(n: number | null | undefined): Shown {
  if (n == null || !Number.isFinite(n)) return missing();
  if (n === 0) return shown('0');
  return small(n) ? hidden() : shown(num(n));
}

export function footerSources(codes: readonly string[]): HrsaSource[] {
  const want = new Set(codes), out: HrsaSource[] = [], seen = new Set<string>();
  for (const g of AHRF_GROUPS) {
    if (!g.fields.some((f) => want.has(f))) continue;
    const key = `${g.source}\0${g.year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ source: g.source, year: g.year });
  }
  return out;
}

export function ahrfFooterLine(sources: readonly HrsaSource[] = footerSources(SOURCE_CODES)): string {
  return [HRSA_AHRF_CITATION, hrsaSourceLine(sources), HRSA_NOT_ENDORSED].join(' ');
}

export function ahrfMetrics(rows: readonly AhrfPoint[], audience: Audience): Metric[] {
  const clean = keptPoints(rows);
  const fipsList = [...new Set(clean.map((r) => r.fips))].sort();
  const out: Metric[] = [];
  for (const fips of fipsList) {
    const pop = at(clean, fips, POP);
    const push = (metric: string, cell: Shown) => out.push({ fips, metric, ...cell });
    for (const [code, metric] of PER_10K) push(metric, per10k(at(clean, fips, code), pop));
    for (const [code, countCode, metric] of PCT) push(metric, percent(at(clean, fips, code), countCode ? at(clean, fips, countCode) : undefined, pop));
    push('low_birth_weight_pct', lowBirthWeight(at(clean, fips, 'lo_birth_wgt_3yr_avg_23'), at(clean, fips, 'births_3yr_avg_23')));
    for (const [code, metric] of HPSA) push(metric, hpsaFlag(at(clean, fips, code)));
    const rural = at(clean, fips, 'rural_urban_contnm_23');
    push('rural_urban_code', rural == null ? missing() : shown(String(rural)));
    if (audience === 'staff') for (const [code, metric] of STAFF_COUNTS) push(metric, countShown(at(clean, fips, code)));
    else if (audience !== 'shared') { const never: never = audience; throw new Error(never); }
  }
  return out;
}

const quote = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function ahrfCsv(rows: readonly AhrfPoint[], audience: Audience): string {
  const lines = ahrfMetrics(rows, audience).map((m) => [m.fips, m.metric, quote(m.value), quote(m.screenReader)].join(','));
  const note = audience === 'staff' ? `\n${CMHC_NOTE}` : '';
  return `fips,metric,value,screen_reader\n${lines.join('\n')}\n${ahrfFooterLine()}${note}\n`;
}

export function ahrfPacketBits(rows: readonly AhrfPoint[] | null | undefined, county?: string): { figures: AhrfFigure[]; footer: string; note: string } | null {
  const scoped = county ? (rows ?? []).filter((r) => r.fips === county) : (rows ?? []);
  if (!keptPoints(scoped).length) return null;
  const figures = ahrfMetrics(scoped, 'shared').map((m) => ({
    label: `${m.fips} ${m.metric}`, value: m.value, kind: 'value' as const, sourceLabel: 'HRSA Area Health Resources Files', asOf: AHRF_AS_OF,
  }));
  const note = `Suppressed cells show ${SUPPRESSED}. Screen readers say "${SUPPRESSED_SR}". AHRF cross-checks need score v2 and does not change its weights.`;
  return { figures, footer: ahrfFooterLine(), note };
}

export const V2_PAIRS = [
  { ahrf: 'pers_povty_0_17_pct_23', input: 'child_poverty_rate', year: '2023' },
  { ahrf: 'child_povty_famls_5_17_pct_23', input: 'child_poverty_rate', year: '2023' },
  { ahrf: 'pers_noins_lt19_pct_22', input: 'uninsured_rate', year: '2022' },
] as const;
export type V2Input = { fips: string; code: string; value: number | null; vintage: string };
export type CrossStatus = 'match' | 'rounding' | 'vintage' | 'mismatch' | 'not_published';
export type CrossRow = {
  fips: string; ahrf: string; input: string; ahrfValue: number | null; inputValue: number | null; status: CrossStatus; flagged: boolean;
};

const tenth = (n: number): number => Math.round(n * 10) / 10;

export function compareValues(ahrf: number | null, input: number | null, ahrfYear: string, vintage: string | null): { status: CrossStatus; flagged: boolean } {
  if (ahrf == null || input == null || !vintage) return { status: 'not_published', flagged: false };
  if (/\d{4}/.exec(vintage)?.[0] !== ahrfYear) return { status: 'vintage', flagged: false };
  if (Math.abs(ahrf - input) < 1e-6) return { status: 'match', flagged: false };
  if (tenth(ahrf) === tenth(input)) return { status: 'rounding', flagged: false };
  return { status: 'mismatch', flagged: true };
}

export function crosscheck(ahrf: readonly AhrfPoint[], inputs: readonly V2Input[]): CrossRow[] {
  const latest = new Map<string, V2Input>();
  for (const row of inputs) {
    const key = `${row.fips}\0${row.code}`, prev = latest.get(key);
    if (!prev || row.vintage > prev.vintage) latest.set(key, row);
  }
  const fipsList = [...new Set([...keptPoints(ahrf).map((r) => r.fips), ...inputs.map((r) => r.fips)].filter((f) => /^49\d{3}$/.test(f)))].sort();
  const clean = keptPoints(ahrf);
  return fipsList.flatMap((fips) => V2_PAIRS.map((pair) => {
    const a = at(clean, fips, pair.ahrf), input = latest.get(`${fips}\0${pair.input}`);
    const cmp = compareValues(a ?? null, input?.value ?? null, pair.year, input?.vintage ?? null);
    return { fips, ahrf: pair.ahrf, input: pair.input, ahrfValue: a ?? null, inputValue: input?.value ?? null, ...cmp };
  }));
}

const asNum = (v: unknown): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export async function loadAhrfPoints(client: SupabaseClient): Promise<AhrfPoint[]> {
  const src = await client.from('source_registry').select('id,name').eq('name', 'hrsa-ahrf');
  const id = (src.data as { id: string }[] | null)?.[0]?.id;
  if (src.error || !id) return [];
  const rows = await client.from('public_indicator').select('geo_fips,indicator_code,value').eq('source_id', id);
  if (rows.error || !rows.data) return [];
  return (rows.data as { geo_fips: string; indicator_code: string; value: unknown }[]).map((r) => ({ fips: r.geo_fips, code: r.indicator_code, value: asNum(r.value) }));
}

export async function loadV2Inputs(client: SupabaseClient): Promise<V2Input[]> {
  const rows = await client.from('public_indicator').select('geo_fips,indicator_code,value,vintage').in('indicator_code', ['child_poverty_rate', 'uninsured_rate']);
  if (rows.error || !rows.data) return [];
  return (rows.data as { geo_fips: string; indicator_code: string; value: unknown; vintage: string }[]).map((r) => ({
    fips: r.geo_fips, code: r.indicator_code, value: asNum(r.value), vintage: r.vintage,
  }));
}

export class AhrfHttp {
  static staffOnly(role: string | null | undefined): Response | null {
    if (role == null || role === '') return Response.json({ error: 'Sign in required' }, { status: 401 });
    if (role !== 'admin' && role !== 'staff') return Response.json({ error: 'Admin or staff role required' }, { status: 403 });
    return null;
  }

  static crosscheck(role: string | null | undefined, ahrf: readonly AhrfPoint[], inputs: readonly V2Input[]): Response {
    const denied = AhrfHttp.staffOnly(role);
    if (denied) return denied;
    return Response.json({ rows: crosscheck(ahrf, inputs), weightsChanged: false });
  }

  static export(role: string | null | undefined, audience: string | null, rows: readonly AhrfPoint[]): Response {
    if (role == null || role === '') return Response.json({ error: 'Sign in required' }, { status: 401 });
    const staff = role === 'admin' || role === 'staff';
    if (!staff && role !== 'board_viewer') return Response.json({ error: 'Admin or staff role required' }, { status: 403 });
    if (audience === 'staff') {
      const denied = AhrfHttp.staffOnly(role);
      if (denied) return denied;
    } else if (audience != null && audience !== 'shared') return Response.json({ error: 'audience must be shared or staff' }, { status: 400 });
    const who: Audience = audience === 'staff' ? 'staff' : 'shared';
    return new Response(ahrfCsv(rows, who), {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="fas-ahrf-${who}.csv"` },
    });
  }
}

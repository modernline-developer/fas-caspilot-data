/** County-panel AHRF view. F-306 `suppressCount` hides 0; this view shows 0, so the 1–10 rule stays local. HPSA: 0 none, 1 whole, 2 part. RUCC labels are ERS 2023. */
import { AHRF_GROUPS, sourcesFor, type HrsaSource } from '@/lib/trust/hrsa-citation';

export const AHRF_HIDDEN = '<11';
export const AHRF_MISSING = 'Not published';
export const CMHC_NOTE = 'AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.';

export type Audience = 'public' | 'staff';
export type AhrfKind = 'rate' | 'percent' | 'flag' | 'count' | 'context';
export type AhrfIndicator = { indicator_code: string; geo_fips: string; value: number | string | null; unit?: string | null; vintage: string };
export type ScoredCounty = { fips: string; score: number | null };
export type AhrfRow = { code: string; label: string; value: string; suppressed: boolean; kind: AhrfKind };
export type AhrfSectionModel = { id: string; title: string; rows: AhrfRow[]; sources: HrsaSource[]; note?: string };
export type AhrfPanelModel = { sections: AhrfSectionModel[] };

const HPSA: Record<number, string> = { 0: 'None', 1: 'Whole', 2: 'Part' };
const RUCC = ['', ...'Counties in metro areas of 1 million population or more|Counties in metro areas of 250,000 to 1 million population|Counties in metro areas of fewer than 250,000 population'.split('|'),
  ...'Urban population of 20,000 or more, adjacent to a metro area|Urban population of 20,000 or more, not adjacent to a metro area|Urban population of 5,000 to 20,000, adjacent to a metro area'.split('|'),
  ...'Urban population of 5,000 to 20,000, not adjacent to a metro area|Urban population of fewer than 5,000, adjacent to a metro area|Urban population of fewer than 5,000, not adjacent to a metro area'.split('|')];
const RATES: [string, string][] = [
  ['np_npi_24', 'Nurse practitioners'], ['pa_npi_24', 'Physician assistants'], ['aprn_npi_24', 'Advanced practice registered nurses'],
  ['fedly_qualfd_hlth_ctr_24', 'Federally qualified health centers'], ['rural_hlth_clincs_24', 'Rural health clinics'],
];
const NHSC: [string, string][] = [
  ['nhsc_mentl_hlth_sites_24', 'NHSC mental health sites'], ['nhsc_fte_mentl_hlth_provdr_24', 'NHSC mental health provider FTE'],
];
/** Staff raw counts. CMHC stays in this list only; it is never a public row. */
const COUNTS: [string, string][] = [
  ...RATES, ...NHSC, ['comn_mentl_hlth_ctr_24', 'Medicare-certified community mental health centers'],
  ['pers_povty_0_17_23', 'Children in poverty, ages 0-17'], ['child_povty_famls_5_17_23', 'Children in poverty, ages 5-17'],
  ['pers_noins_lt19_22', 'Children uninsured, under 19'], ['births_3yr_avg_23', 'Births, 3-year average'],
  ['lo_birth_wgt_3yr_avg_23', 'Low-birth-weight births, 3-year average'],
  ['disbld_civ_nonnstl_lt18_23', 'Disability count, under 18'], ['disbld_civ_nonnstl_18_64_23', 'Disability count, ages 18-64'],
  ['food_stamp_recpnt_snap_est_22', 'SNAP recipients'], ['hhld_publc_assistnc_incom_23', 'Households with public assistance'], ['hhld_ssi_23', 'Households with SSI'],
];
/** v2 inputs we store. Families 5-17 has no SAIPE series here, so it is not compared. */
const PAIRS = [['pers_povty_0_17_pct_23', 'child_poverty_rate'], ['pers_noins_lt19_pct_22', 'uninsured_rate']] as const;
type Cell = { value: number | null; vintage: string };

export function ahrfAudience(role: unknown): Audience { return role === 'admin' || role === 'staff' ? 'staff' : 'public'; }

const num = (v: number | string | null | undefined): number | null => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const yearOf = (v: string): string | null => v.match(/\d{4}(?!.*\d{4})/)?.[0] ?? null;
const newer = (a: string, b: string): boolean => (Number(yearOf(a) ?? -1) === Number(yearOf(b) ?? -1) ? a > b : Number(yearOf(a) ?? -1) > Number(yearOf(b) ?? -1));
const fmt = (n: number): string => { const r = Math.round(n * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
const hiddenCount = (n: number): boolean => n > 0 && n < 11;
const val = (map: Map<string, Cell>, code: string): number | null => map.get(code)?.value ?? null;
const median = (xs: number[]): number | null => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), i = Math.floor(s.length / 2); return s.length % 2 ? s[i]! : (s[i - 1]! + s[i]!) / 2; };
const fieldYear = (code: string): string | null => yearOf(AHRF_GROUPS.find((g) => (g.fields as readonly string[]).includes(code))?.year ?? '');

/** Count per 10,000 residents, using `popn_est_24`. */
export function per10k(count: number, pop: number): number { return (count / pop) * 10000; }

function shown(n: number | null, pop: number | null, rate: boolean): string {
  if (n == null || n < 0 || (rate && (pop == null || pop <= 0))) return AHRF_MISSING;
  if (hiddenCount(n) || (rate && pop != null && hiddenCount(pop))) return AHRF_HIDDEN;
  return n === 0 ? '0' : rate ? fmt(per10k(n, pop as number)) : fmt(n);
}

function percentText(pct: number | null, count: number | null, pop: number | null): string {
  if (pct == null || pct < 0) return AHRF_MISSING;
  if (count != null) return hiddenCount(count) ? AHRF_HIDDEN : `${fmt(pct)}%`;
  if (pct === 0) return '0%';
  if (pop == null || pop <= 0) return AHRF_MISSING;
  return pop < (11 * 100) / pct ? AHRF_HIDDEN : `${fmt(pct)}%`;
}

function shareText(lbw: number | null, births: number | null): string {
  if (lbw == null || births == null || births < 0 || lbw < 0) return AHRF_MISSING;
  if (births === 0) return lbw === 0 ? '0%' : AHRF_MISSING;
  if (hiddenCount(lbw) || (hiddenCount(births) && lbw !== 0)) return AHRF_HIDDEN;
  return lbw === 0 ? '0%' : `${fmt((lbw / births) * 100)}%`;
}

function valuesFor(rows: AhrfIndicator[], fips: string): Map<string, Cell> {
  const best = new Map<string, AhrfIndicator>();
  for (const r of rows) {
    const prev = best.get(r.indicator_code);
    if (r.geo_fips === fips && (!prev || newer(r.vintage, prev.vintage))) best.set(r.indicator_code, r);
  }
  return new Map([...best].map(([code, r]) => [code, { value: r.unit === 'not_published' ? null : num(r.value), vintage: r.vintage }]));
}

function workforce(map: Map<string, Cell>): number | null {
  const pop = val(map, 'popn_est_24');
  const parts = ['np_npi_24', 'pa_npi_24', 'aprn_npi_24'].map((c) => val(map, c)).filter((n): n is number => n != null && !hiddenCount(n));
  if (pop == null || pop <= 0 || hiddenCount(pop) || parts.length !== 3) return null;
  return per10k(parts.reduce((a, b) => a + b, 0), pop);
}

const hpsa = (n: number | null): string => (n == null ? AHRF_MISSING : HPSA[n] ?? AHRF_MISSING);
const cross = (ahrf: number | null, file: number | null): string => (ahrf == null || file == null || HPSA[ahrf] == null || (file !== 0 && file !== 1) ? AHRF_MISSING : (ahrf === 0) === (file === 0) ? 'Matches' : 'Does not match');
const fileLabel = (n: number | null): string => (n === 1 ? 'Designated' : n === 0 ? 'Not designated' : AHRF_MISSING);
const rucc = (n: number | null): string => (n != null && RUCC[n] ? `${n} · ${RUCC[n]}` : AHRF_MISSING);
const popText = (pop: number | null): string => (pop == null || pop < 0 ? AHRF_MISSING : pop === 0 ? '0' : hiddenCount(pop) ? AHRF_HIDDEN : Math.round(pop).toLocaleString('en-US'));
const cell = (code: string, label: string, value: string, kind: AhrfKind): AhrfRow => ({ code, label, value, suppressed: value === AHRF_HIDDEN, kind });
const section = (id: string, title: string, rows: AhrfRow[], note?: string): AhrfSectionModel => ({ id, title, rows, sources: sourcesFor(rows.map((r) => r.code)), ...(note ? { note } : {}) });

/** Same at one decimal. A different source year is a vintage gap, not a mismatch. */
function mismatch(map: Map<string, Cell>): string {
  const pairs = PAIRS.filter(([a, b]) => {
    const ay = fieldYear(a), by = yearOf(map.get(b)?.vintage ?? '');
    return val(map, a) != null && val(map, b) != null && ay != null && by != null && ay === by;
  });
  if (!pairs.length) return AHRF_MISSING;
  return pairs.some(([a, b]) => Math.round(val(map, a)! * 10) !== Math.round(val(map, b)! * 10)) ? 'Yes' : 'No';
}

function validation(fips: string, maps: Map<string, Map<string, Cell>>, counties: ScoredCounty[]): string {
  const scores = counties.map((c) => c.score).filter((n): n is number => n != null);
  const score = counties.find((c) => c.fips === fips)?.score ?? null;
  const rates = [...maps.values()].map(workforce).filter((n): n is number => n != null);
  const mine = maps.has(fips) ? workforce(maps.get(fips)!) : null;
  const code = maps.get(fips) ? val(maps.get(fips)!, 'hpsa_mentl_hlth_25') : null;
  const sm = median(scores), wm = median(rates);
  if (score == null || mine == null || code == null || HPSA[code] == null || sm == null || wm == null) return AHRF_MISSING;
  return (score > sm && code === 0 && mine > wm) || (score < sm && code !== 0 && mine < wm) ? 'Yes' : 'No';
}

/** Public: rates, percents, HPSA flags, and context. Staff adds raw counts and both flags. */
export function ahrfPanel(rows: AhrfIndicator[], fips: string, audience: Audience, counties: ScoredCounty[]): AhrfPanelModel {
  const maps = new Map([...new Set(rows.map((r) => r.geo_fips))].map((id) => [id, valuesFor(rows, id)]));
  const v = maps.get(fips) ?? new Map<string, Cell>();
  const pop = val(v, 'popn_est_24'), g = (code: string) => val(v, code);
  const rate = (code: string, label: string) => cell(code, `${label} per 10,000`, shown(g(code), pop, true), 'rate');
  const pct = (code: string, count: string, label: string) => cell(code, label, percentText(g(code), count ? g(count) : null, pop), 'percent');
  const sections: AhrfSectionModel[] = [
    section('mental-health', 'Mental health access', [
      cell('hpsa_mentl_hlth_25', 'Mental health shortage area', hpsa(g('hpsa_mentl_hlth_25')), 'flag'),
      cell('hpsa_prim_care_25', 'Primary care shortage area', hpsa(g('hpsa_prim_care_25')), 'flag'),
      cell('mh_hpsa_designated', 'HRSA shortage file', fileLabel(g('mh_hpsa_designated')), 'flag'),
      cell('hpsa_crosscheck', 'Shortage file cross-check', cross(g('hpsa_mentl_hlth_25'), g('mh_hpsa_designated')), 'flag'),
      ...NHSC.map(([code, label]) => rate(code, label)),
    ]),
    section('workforce', 'Workforce and clinics per 10,000', RATES.map(([code, label]) => rate(code, label))),
    section('family', 'Family needs', [
      pct('pers_povty_0_17_pct_23', 'pers_povty_0_17_23', 'Child poverty, ages 0-17'), pct('child_povty_famls_5_17_pct_23', 'child_povty_famls_5_17_23', 'Child poverty, ages 5-17'),
      pct('pers_noins_lt19_pct_22', 'pers_noins_lt19_22', 'Children uninsured, under 19'), cell('lo_birth_wgt_3yr_avg_23', 'Low birth weight', shareText(g('lo_birth_wgt_3yr_avg_23'), g('births_3yr_avg_23')), 'percent'),
      rate('births_3yr_avg_23', 'Births'), pct('disbld_civ_nonnstl_lt18_pct_23', 'disbld_civ_nonnstl_lt18_23', 'Disability, under 18'), pct('disbld_civ_nonnstl_18_64_pct_23', 'disbld_civ_nonnstl_18_64_23', 'Disability, ages 18-64'),
      rate('food_stamp_recpnt_snap_est_22', 'SNAP recipients'), rate('hhld_publc_assistnc_incom_23', 'Households with public assistance'), rate('hhld_ssi_23', 'Households with SSI'),
      pct('unemply_rate_ge16_24', '', 'Unemployment'),
    ]),
    section('context', 'Context', [
      cell('rural_urban_contnm_23', 'Rural-urban code', rucc(g('rural_urban_contnm_23')), 'context'),
      cell('popn_est_24', 'Population', popText(pop), 'context'),
    ]),
  ];
  if (audience === 'staff') {
    sections.push(section('staff', 'Staff detail', [
      ...COUNTS.map(([code, label]) => cell(code, label, shown(g(code), null, false), 'count')),
      cell('mismatch', 'AHRF and need score v2 mismatch', mismatch(v), 'flag'),
      cell('validation', 'High need with no shortage area, or the reverse', validation(fips, maps, counties), 'flag'),
    ], CMHC_NOTE));
  }
  return { sections };
}

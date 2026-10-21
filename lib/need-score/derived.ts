/** F-210 v3 (D-042): weight keys that are rates built from two stored public_indicator rows of the same county. Pure; no imports. */
export type Derived = { numerator: string; denominator: string; per: number };
/** One stored row a derived value was computed from, so the stored component still traces to source rows (golden rule 4). */
export type NeedTrace = { code: string; value: number; vintage: string; source_id: string | null; ingest_run_id: string | null };
type Row = { indicator_code: string; geo_fips: string; value: number | string | null; vintage: string; source_id?: string; ingest_run_id?: string | null };

export const DERIVED: Record<string, Derived> = {
  // Juvenile court only. Justice court is mostly traffic and misdemeanours; the ut_courts ingest sums district filings across
  // every case type, so district family cases (divorce, custody, protective orders) cannot be split out yet.
  court_filings_juvenile_per_1000: { numerator: 'court_filings_juvenile', denominator: 'total_population', per: 1000 },
};

/**
 * D-042 (George, "Count as 0 (Recommended)"): an input stored `not_published` for a county counts as 0 when the same HRSA run's flag row
 * says the county has no designated MH HPSA (flag value 0, same vintage). With no HRSA rows for the county at all, nothing is filled.
 */
export const ZERO_WHEN_NONE: Record<string, string> = { mh_hpsa_score_max: 'mh_hpsa_designated' };

/**
 * D-042 amendment (George, 2026-10-19): a county missing only these inputs is still scored on the rest, with the remaining weights
 * renormalized to sum to 1, and is flagged partial. Utah Courts does not publish juvenile filings for every county.
 */
export const PARTIAL_OK: ReadonlySet<string> = new Set(['court_filings_juvenile_per_1000']);

/** Stored indicator codes a (resolved) weight code reads: the code itself (plus its zero flag), or a derived code's numerator and denominator. */
export function storedCodes(code: string): string[] {
  const d = DERIVED[code];
  return d ? [d.numerator, d.denominator] : ZERO_WHEN_NONE[code] ? [code, ZERO_WHEN_NONE[code]] : [code];
}

const trace = (r: Row): NeedTrace => ({ code: r.indicator_code, value: Number(r.value), vintage: r.vintage, source_id: r.source_id ?? null, ingest_run_id: r.ingest_run_id ?? null });
const usable = (r: Row | undefined): r is Row => r !== undefined && r.value !== null && r.value !== '' && Number.isFinite(Number(r.value));

/**
 * Derived rows for `code`, one per county with both inputs published (denominator > 0) in `latest` (already newest-vintage only).
 * value = numerator / denominator × per (6 dp); vintage, source_id and ingest_run_id are the numerator's; `inputs` carries both rows.
 */
export function deriveRows(code: string, latest: Row[]): Array<Row & { inputs: NeedTrace[] }> {
  const d = DERIVED[code];
  if (!d) return [];
  const den = new Map(latest.filter((r) => r.indicator_code === d.denominator && usable(r)).map((r) => [r.geo_fips, r]));
  return latest.filter((r) => r.indicator_code === d.numerator && usable(r)).flatMap((num) => {
    const pop = den.get(num.geo_fips);
    if (!pop || Number(pop.value) <= 0) return [];
    const value = Math.round((Number(num.value) / Number(pop.value)) * d.per * 1e6) / 1e6;
    return [{ indicator_code: code, geo_fips: num.geo_fips, value, vintage: num.vintage, source_id: num.source_id, ingest_run_id: num.ingest_run_id ?? null, inputs: [trace(num), trace(pop)] }];
  });
}

/** Value-0 rows for `code` where its stored row is not published and the same-vintage flag row is 0; `inputs` is that flag row. */
export function zeroRows(code: string, latest: Row[]): Array<Row & { inputs: NeedTrace[] }> {
  const flag = ZERO_WHEN_NONE[code];
  if (!flag) return [];
  const none = new Map(latest.filter((r) => r.indicator_code === flag && usable(r) && Number(r.value) === 0).map((r) => [r.geo_fips, r]));
  const unpublished = (r: Row): boolean => !usable(r);
  return latest.filter((r) => r.indicator_code === code && unpublished(r)).flatMap((r) => {
    const f = none.get(r.geo_fips);
    if (!f || f.vintage !== r.vintage) return [];
    return [{ indicator_code: code, geo_fips: r.geo_fips, value: 0, vintage: f.vintage, source_id: f.source_id, ingest_run_id: f.ingest_run_id ?? null, inputs: [trace(f)] }];
  });
}

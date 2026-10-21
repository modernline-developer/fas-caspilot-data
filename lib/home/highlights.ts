/** Home dashboard key-data highlights (issue #503): the highest-need county from the approved need score and the highest county on a few stored
 * public indicators. Every number names its source and year/vintage from the stored row. Pure `build`; `load` fetches under RLS. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from '../db/fetch-all';
import { NeedMapQuery, type ConfigRow, type IndicatorRow, type ScoreRow, type SourceRow } from '../need-map/query';

export type Highlight = { id: string; label: string; value: string; county: string; source: string; year: string };
/** `counties` is `geo_county` (fips → name), the same table the entry form reads; an unknown FIPS shows as the code. */
export type HighlightInput = { configs: ConfigRow[]; scores: ScoreRow[]; indicators: IndicatorRow[]; sources: SourceRow[]; counties: { fips: string; name: string }[] };
/** Indicators worth a headline on the home page, in display order. */
export const HIGHLIGHT_CODES: Record<string, string> = {
  child_poverty_rate: 'Highest child poverty rate', uninsured_rate: 'Highest uninsured rate',
  mental_distress_rate: 'Most frequent mental distress (adults)', court_filings_juvenile_per_1000: 'Most juvenile court filings per 1,000 residents',
};
const year = (s: string): string => s.match(/\d{4}(?!.*\d{4})/)?.[0] ?? s;

export const Highlights = {
  build(input: HighlightInput): Highlight[] {
    const out: Highlight[] = [], config = NeedMapQuery.approved(input.configs), names = new Map(input.counties.map((c) => [c.fips, c.name]));
    const countyName = (fips: string) => { const n = names.get(fips); return n ? (/county$/i.test(n) ? n : `${n} County`) : fips; };
    if (config) {
      const top = input.scores.filter((s) => s.version === config.version).sort((a, b) => Number(b.score) - Number(a.score))[0];
      if (top) out.push({ id: 'need_score', label: 'Highest need score', value: Number(top.score).toFixed(1), county: countyName(top.geo_fips), source: `FAS need score ${config.version} (public indicators)`, year: year(config.created_at) });
    }
    const latest = NeedMapQuery.latest(input.indicators.filter((r) => r.indicator_code in HIGHLIGHT_CODES && r.value !== null && r.unit !== 'not_published'));
    for (const [code, label] of Object.entries(HIGHLIGHT_CODES)) {
      const top = latest.filter((r) => r.indicator_code === code).sort((a, b) => Number(b.value) - Number(a.value))[0];
      if (!top) continue;
      const src = NeedMapQuery.columnSource(top, input.sources);
      out.push({ id: code, label, value: NeedMapQuery.cell({ ...top, moe: null }), county: countyName(top.geo_fips), source: src.name, year: top.vintage });
    }
    return out;
  },
  async load(client: SupabaseClient): Promise<Highlight[]> {
    const codes = Object.keys(HIGHLIGHT_CODES);
    const [c, s, i, r, g] = await Promise.all([
      client.from('need_score_config').select('version,created_at,approved_by'),
      client.from('need_score').select('version,geo_fips,score'),
      fetchAll<IndicatorRow>((a, b) => client.from('public_indicator').select('source_id,indicator_code,geo_fips,value,moe,unit,vintage').in('indicator_code', codes).order('id').range(a, b)),
      client.from('source_registry').select('id,name,last_success_at'), client.from('geo_county').select('fips,name').eq('state', 'UT'),
    ]);
    for (const x of [c, s, r, g]) if (x.error) throw new Error(x.error.message);
    return Highlights.build({ configs: (c.data ?? []) as ConfigRow[], scores: (s.data ?? []) as ScoreRow[], indicators: i, sources: (r.data ?? []) as SourceRow[], counties: (g.data ?? []) as { fips: string; name: string }[] });
  },
};

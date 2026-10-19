/** F-306 across exports (QA audit 2026-10-18): a county grant packet and the statewide packet of the same quarter can be subtracted, so a county
 * packet writes the M4 counts (`completed of closed`) and rate only when the county survives `countyHidden` over every county's M4 counts. The
 * statewide packet is unchanged. Rows that fail to load hide the county's M4 (fail closed). Pure apart from `load`. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { M4_QUARTERS } from '../dashboard/filters';
import { fetchAll } from '../db/fetch-all';
import { lastQuarters, quarterOf, quarterRange, type DashboardMetrics } from '../dashboard/metrics-query';
import { countyHidden } from '../metrics/suppress';

export type EpisodeCounty = { county_fips: string | null; discharge_status: string | null; anchor_date: string | null };
/** M4 completed / closed per county (no county is a row of its own), counted as `Metrics.m4` counts them. */
export function m4ByCounty(rows: EpisodeCounty[]): { county: string | null; completed: number; closed: number }[] {
  const t = new Map<string | null, { county: string | null; completed: number; closed: number }>();
  for (const r of rows) {
    const c = t.get(r.county_fips) ?? { county: r.county_fips, completed: 0, closed: 0 };
    t.set(r.county_fips, { county: c.county, completed: c.completed + (r.discharge_status === 'completed' ? 1 : 0), closed: c.closed + (r.discharge_status != null ? 1 : 0) });
  }
  return [...t.values()];
}
/** The county packet's metrics with M4's total counts and rate hidden when the statewide packet would give them away (both over the 12-month window). */
export function guardCountyM4(metrics: DashboardMetrics, rows: EpisodeCounty[] | null, county: string, period: string): DashboardMetrics {
  const m4 = metrics.m4;
  if ('error' in m4 || !m4.total) return metrics;
  if (rows && !countyHidden(m4ByCounty(rows.filter((r) => lastQuarters(period, M4_QUARTERS).includes(quarterOf(r.anchor_date) as string))), county, ['completed', 'closed'], [['completed', 'closed']])) return metrics;
  return { ...metrics, m4: { ...m4, total: { ...m4.total, completed: null, closed: null, rate: null } } };
}
export const CrossScope = {
  /** Every county's episodes in M4's 12-month window ending at `period` (the rows the statewide packet counts); null on a read error. */
  async load(client: SupabaseClient, period: string): Promise<EpisodeCounty[] | null> {
    const { from } = quarterRange(lastQuarters(period, M4_QUARTERS)[0] as string), { to } = quarterRange(period);
    return fetchAll<EpisodeCounty>((a, b) => client.from('m4_m5_m6_episodes').select('county_fips,discharge_status,anchor_date').gte('anchor_date', from).lte('anchor_date', to).order('episode_id').range(a, b))
      .catch(() => null);
  },
};

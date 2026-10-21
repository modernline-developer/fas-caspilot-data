import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from '../db/fetch-all';
import { COUNTIES } from '../synthetic/generate';
import { NeedMapQuery, NOT_PUBLISHED, NOT_YET, type IndicatorRow, type ScoreRow, type SourceRow } from '../need-map/query';
import type { NeedParams } from '../need-score/compute';
import { DERIVED, PARTIAL_OK, ZERO_WHEN_NONE } from '../need-score/derived';
import type { ShownFlag } from '../need-score/reliability';
import { indicatorCodes, inputLabel, sourceLabel } from './labels';

export type ConfigRow = { version: string; weights: Record<string, number>; params?: NeedParams | null; created_at: string; approved_by: string | null };
export type MethodInput = { configs: ConfigRow[]; scores: ScoreRow[]; indicators: IndicatorRow[]; sources: SourceRow[] };
/** `also`: the other stored rows a derived input divides by (per 1,000: the ACS population), with their own source and vintage. */
export type AlsoRow = { label: string; source: string; vintage: string; asOf: string };
export type InputRow = { key: string; label: string; known: boolean; source: string; vintage: string; asOf: string; status: 'current' | 'not_published'; also?: AlsoRow[] };
/** `points` is the weight as a whole number out of 100 (DESIGN.md need score rule 1); null when the stored weights sum to zero. */
export type WeightRow = { key: string; label: string; known: boolean; weight: string; share: string; points: number | null };
export type Draft = { version: string; createdLabel: string };
/** F-210c: an input is `checked` for reliability when its stored rows carry a MOE. */
export type CheckedInput = { key: string; label: string; checked: boolean };
export type CountyFlags = { fips: string; name: string; flags: ShownFlag[] };
/** D-042 amendment: a county with a partial score and the inputs it is missing (labels). */
export type CountyPartial = { fips: string; name: string; missing: string[] };
export type MethodologyView = {
  version: string; approvedLabel: string; synthetic: boolean; singleInput: boolean; draft: Draft | null;
  inputs: InputRow[]; weights: WeightRow[]; sum: string; params: NeedParams; checked: CheckedInput[]; limits: [string, string][]; flagged: CountyFlags[]; partial: CountyPartial[]; mismatch: string | null; notPublished: string | null; footer: string; scored: number; counties: number;
};

export class MethodologyQuery {
  static draftFor(view: MethodologyView, role: unknown): Draft | null {
    return role === 'admin' || role === 'staff' ? view.draft : null;
  }

  static draft(configs: ConfigRow[], approved: ConfigRow): Draft | null {
    const newer = configs.filter((c) => c.approved_by === null && c.created_at > approved.created_at).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return newer[0] ? { version: newer[0].version, createdLabel: NeedMapQuery.monthYear(newer[0].created_at) } : null;
  }

  static input(key: string, indicators: IndicatorRow[], sources: SourceRow[]): InputRow {
    const row = MethodologyQuery.stored(key, indicators, sources), d = DERIVED[key];
    if (!d) return row;
    const pop = MethodologyQuery.stored(d.denominator, indicators, sources);
    return { ...row, also: [{ label: pop.label, source: pop.source, vintage: pop.vintage, asOf: pop.asOf }] };
  }

  /** D-042 limits that only apply when the approved weights use them, naming the stored vintages. */
  static limits(inputs: InputRow[]): [string, string][] {
    const out: [string, string][] = [];
    const per = inputs.find((r) => DERIVED[r.key]), pop = per?.also?.[0];
    if (per && pop) {
      out.push(['Court filings are juvenile court only.', 'Justice court is left out (mostly traffic); district-court family cases (divorce, custody, protective orders) cannot be separated yet.']);
      out.push(['Filings and population years can differ.', `The per-1,000 rate divides ${per.source} ${per.vintage} filings by ${pop.source} ${pop.vintage} population.`]);
    }
    if (inputs.some((r) => PARTIAL_OK.has(r.key))) {
      out.push(['A county with no published juvenile court filings gets a partial score.', 'It is scored on the other inputs, with their weights scaled up to sum to 1, and is labeled partial on the need map and below (D-042 amendment).']);
    }
    if (inputs.some((r) => ZERO_WHEN_NONE[r.key])) {
      out.push(['A county with no designated mental health shortage area counts as a shortage score of 0.', 'No designation means less shortage, so the county is still scored from its other inputs (D-042).']);
    }
    return out;
  }

  private static stored(key: string, indicators: IndicatorRow[], sources: SourceRow[]): InputRow {
    const { label, known } = inputLabel(key);
    const row = indicators.find((i) => indicatorCodes(key).includes(i.indicator_code));
    const src = row ? sources.find((s) => s.id === row.source_id) : undefined;
    if (!row || !src?.last_success_at) return { key, label, known, source: src ? sourceLabel(src.name) : '—', vintage: '—', asOf: '—', status: 'not_published' };
    return { key, label, known, source: sourceLabel(src.name), vintage: row.vintage, asOf: NeedMapQuery.monthYear(src.last_success_at), status: 'current' };
  }

  /** The synthetic label follows the stored version name. `env` stays in the signature so callers do not change. */
  static build(input: MethodInput, env?: string): MethodologyView | null {
    void env;
    const approved = NeedMapQuery.approved(input.configs) as ConfigRow | null;
    if (!approved) return null;
    const indicators = NeedMapQuery.latest(input.indicators);
    const keys = Object.keys(approved.weights ?? {});
    const total = keys.reduce((acc, k) => acc + Number(approved.weights[k]), 0);
    const sum = Number(total.toFixed(4));
    const inputs = keys.map((k) => MethodologyQuery.input(k, indicators, input.sources));
    const share = (w: number) => (total > 0 ? `${Math.round((w / total) * 1000) / 10}%` : NOT_PUBLISHED);
    const points = (w: number) => (total > 0 ? Math.round((w / total) * 100) : null);
    const weights = inputs.map((r) => ({ key: r.key, label: r.label, known: r.known, weight: String(Number(approved.weights[r.key])), share: share(Number(approved.weights[r.key])), points: points(Number(approved.weights[r.key])) }));
    const scored = new Set(input.scores.filter((s) => s.version === approved.version).map((s) => s.geo_fips)).size, missing = COUNTIES.length - scored;
    const names = [...new Set(inputs.flatMap((r) => [r.source, ...(r.also ?? []).map((a) => a.source)]).filter((s) => s !== '—'))];
    const loads = input.sources.map((s) => s.last_success_at ?? '').filter(Boolean).sort();
    const synthetic = approved.version.toLowerCase().includes('synthetic');
    const asOf = loads.length ? `as of ${NeedMapQuery.monthYear(loads[loads.length - 1] as string)}` : 'date not available yet';
    const footer = `Public sources: ${names.join(', ') || NOT_YET} · Need score version ${approved.version} · ${asOf}${synthetic ? ' · Synthetic data' : ''}`;
    const mismatch = Math.abs(sum - 1) < 0.001 || Math.abs(sum - 100) < 0.001 ? null : `Weights in this version do not sum to 1 (sum = ${sum}).`;
    const notPublished = missing > 0 ? `${missing} of ${COUNTIES.length} counties are Not published for this version.` : null;
    const singleInput = keys.length === 1 && approved.version.includes('synthetic');
    const draft = MethodologyQuery.draft(input.configs, approved), limits = MethodologyQuery.limits(inputs);
    const checked = inputs.map((r) => ({ key: r.key, label: r.label, checked: indicators.some((i) => indicatorCodes(r.key).includes(i.indicator_code) && i.moe !== null) }));
    const flagged = COUNTIES.flatMap((c) => {
      const flags = NeedMapQuery.flags(input.scores.find((s) => s.version === approved.version && s.geo_fips === c.fips)?.components, input.sources);
      return flags.length ? [{ fips: c.fips, name: `${c.name} County`, flags }] : [];
    });
    const partial = COUNTIES.flatMap((c) => {
      const missing = NeedMapQuery.partial(approved.weights, input.scores.find((s) => s.version === approved.version && s.geo_fips === c.fips)?.components);
      return missing.length ? [{ fips: c.fips, name: `${c.name} County`, missing }] : [];
    });
    return { version: approved.version, approvedLabel: NeedMapQuery.monthYear(approved.created_at), synthetic, singleInput, draft, inputs, weights, sum: String(sum), params: approved.params ?? {}, checked, limits, flagged, partial, mismatch, notPublished, footer, scored, counties: COUNTIES.length };
  }

  static async load(client: SupabaseClient, env?: string): Promise<MethodologyView | null> {
    const [configs, scores, indicators, sources] = await Promise.all([
      client.from('need_score_config').select('version,weights,params,created_at,approved_by'),
      client.from('need_score').select('version,geo_fips,score,components'),
      fetchAll<IndicatorRow>((from, to) => client.from('public_indicator').select('source_id,indicator_code,geo_fips,value,moe,unit,vintage').order('id').range(from, to)),
      client.from('source_registry').select('id,name,last_success_at'),
    ]);
    const bad = [configs, scores, sources].find((r) => r.error);
    if (bad?.error) throw new Error(bad.error.message);
    return MethodologyQuery.build({ configs: configs.data ?? [], scores: scores.data ?? [], indicators, sources: sources.data ?? [] }, env);
  }
}

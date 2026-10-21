import { NeedMapQuery } from '../need-map/query';
import { deriveRows, PARTIAL_OK, zeroRows, type NeedTrace } from './derived';

export type NeedWeights = Record<string, number>;
/** need_score_config.params (F-210c). `{}` keeps the v1 maths. */
export type NeedParams = { z_cap?: number; cv_flag_pct?: number };
export type NeedIndicator = {
  indicator_code: string;
  geo_fips: string;
  value: number | string | null;
  moe?: number | string | null;
  vintage: string;
  source_id?: string;
  ingest_run_id?: string | null;
};
/** `z_raw` only when `z_cap` is set; `cv`/`low_reliability` only when `cv_flag_pct` is set and the row has a MOE. */
export type NeedComponent = {
  value: number; z: number; weight: number; vintage: string; source_id: string | null; ingest_run_id: string | null;
  z_raw?: number; cv?: number; low_reliability?: boolean;
  /** Derived inputs (per 1,000) and zero-filled ones (no MH HPSA, D-042): the stored rows the value comes from. */ inputs?: NeedTrace[];
  /** Partial scores only (D-042 amendment): the config weight before renormalizing; `weight` is the one used. */ base_weight?: number;
};
/** `partial`: the weighted inputs this county is missing (only `PARTIAL_OK` ones); absent for a full score. */
export type NeedScored = { geo_fips: string; score: number; components: Record<string, NeedComponent>; partial?: string[] };

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

export class NeedScore {
  /** Short weight keys that name a stored indicator code (the seeded v2-synthetic config uses "uninsured"). */
  static readonly ALIAS: Record<string, string> = { uninsured: 'uninsured_rate' };

  static code(key: string): string {
    return NeedScore.ALIAS[key] ?? key;
  }

  static sum(weights: NeedWeights): number {
    return Object.values(weights).reduce((a, w) => a + w, 0);
  }

  /** D-026: weights are fractions of 1. Throws instead of silently normalizing. */
  static validate(weights: NeedWeights): void {
    const keys = Object.keys(weights);
    if (keys.length === 0) throw new Error('need score weights are empty');
    for (const k of keys) {
      if (typeof weights[k] !== 'number' || !Number.isFinite(weights[k]) || weights[k] < 0) throw new Error(`need score weight for ${k} is not a number >= 0`);
    }
    if (new Set(keys.map(NeedScore.code)).size !== keys.length) throw new Error('need score weights name the same input twice');
    const sum = NeedScore.sum(weights);
    if (Math.abs(sum - 1) > 1e-6) throw new Error(`need score weights must sum to 1 (sum = ${sum})`);
  }

  /** Census MOEs are 90% intervals: CV = (MOE / 1.645) / value × 100. Null without a MOE or with a value <= 0. */
  static cv(value: number, moe: number | string | null | undefined): number | null {
    if (moe === null || moe === undefined || moe === '' || !Number.isFinite(Number(moe)) || value <= 0) return null;
    return round6((Number(moe) / 1.645 / value) * 100);
  }

  static validateParams(params: NeedParams): void {
    for (const k of ['z_cap', 'cv_flag_pct'] as const) {
      const v = params[k];
      if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)) throw new Error(`need score param ${k} is not a number > 0`);
    }
  }

  /**
   * score_c = sum_i w_i * z_ic, z_ic = (x_ic - mean_i) / sd_i over counties with a published value for input i
   * (population sd; sd 0 gives z 0). Uses each input's newest vintage; a derived input (derived.ts) uses its inputs' newest vintages. A county missing any weighted input gets no score,
   * except that a county missing only `PARTIAL_OK` inputs is scored on the rest with weights w_i / Σ(present w) and flagged `partial` (D-042 amendment).
   * `params.z_cap` clamps each z to [-z_cap, +z_cap] before weighting; `params.cv_flag_pct` flags components whose CV is above it.
   */
  static compute(weights: NeedWeights, indicators: NeedIndicator[], fips: string[], params: NeedParams = {}): NeedScored[] {
    NeedScore.validate(weights);
    NeedScore.validateParams(params);
    const cap = params.z_cap, flag = params.cv_flag_pct;
    const stored = NeedMapQuery.latest(indicators);
    const latest: Array<NeedIndicator & { inputs?: NeedTrace[] }> = [...stored, ...Object.keys(weights).flatMap((k) => [...deriveRows(NeedScore.code(k), stored), ...zeroRows(NeedScore.code(k), stored)])];
    const wanted = new Set(fips);
    const inputs = Object.entries(weights).map(([key, weight]) => {
      const code = NeedScore.code(key);
      const byFips = new Map<string, { x: number; row: NeedIndicator }>();
      for (const row of latest) {
        if (row.indicator_code === code && row.value !== null && wanted.has(row.geo_fips) && Number.isFinite(Number(row.value))) byFips.set(row.geo_fips, { x: Number(row.value), row });
      }
      const xs = [...byFips.values()].map((v) => v.x);
      const mean = xs.reduce((a, x) => a + x, 0) / (xs.length || 1);
      const sd = Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length || 1));
      return { code, weight, byFips, mean, sd };
    });
    const out: NeedScored[] = [];
    for (const geo_fips of fips) {
      const missing = inputs.filter((i) => !i.byFips.has(geo_fips)).map((i) => i.code);
      if (missing.some((code) => !PARTIAL_OK.has(code))) continue;
      const present = inputs.filter((i) => i.byFips.has(geo_fips)), total = NeedScore.sum(Object.fromEntries(present.map((i) => [i.code, i.weight])));
      if (present.length === 0 || total <= 0) continue;
      const components: Record<string, NeedComponent> = {};
      let score = 0;
      for (const i of present) {
        const { x, row } = i.byFips.get(geo_fips) as { x: number; row: NeedIndicator & { inputs?: NeedTrace[] } };
        const raw = i.sd === 0 ? 0 : (x - i.mean) / i.sd;
        const z = cap === undefined ? raw : Math.min(cap, Math.max(-cap, raw));
        const weight = missing.length ? round6(i.weight / total) : i.weight;
        score += (missing.length ? i.weight / total : i.weight) * z;
        const c: NeedComponent = { value: x, z: round6(z), weight, vintage: row.vintage, source_id: row.source_id ?? null, ingest_run_id: row.ingest_run_id ?? null };
        if (missing.length) c.base_weight = i.weight;
        if (cap !== undefined) c.z_raw = round6(raw);
        if (row.inputs) c.inputs = row.inputs;
        const cv = flag === undefined ? null : NeedScore.cv(x, row.moe);
        if (flag !== undefined && cv !== null) Object.assign(c, { cv, low_reliability: cv > flag });
        components[i.code] = c;
      }
      out.push(missing.length ? { geo_fips, score: round6(score), components, partial: missing } : { geo_fips, score: round6(score), components });
    }
    return out;
  }
}

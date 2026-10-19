import type { DashboardMetrics } from '../dashboard/metrics-query';
import { generateJson, LlmError } from '../llm';
import { generateDraft, type DraftResult } from './generate';
import { StrategyDraftSchema } from './schema';
import { assembleSnapshot, type Snapshot, type SnapshotInput } from './snapshot';

/** F-508i: the D-003 bake-off, Gemini only since 2026-10-18. Same 5 public opportunities (eval only, LLM_EVAL=1);
 * re-run with GEMINI_MODEL set to compare a new Gemini model with the last report. */
export const CALL_CAP = 10; // 5 opportunities x 2 rounds
export const SPACING_MS = 4_000;
export const DECISION_RULE = 'Gemini only (D-003, 2026-10-18): compare citation accuracy with the last report before changing GEMINI_MODEL.';
/** A 402/429 answer ends the remaining runs. */
const QUOTA = new Set<unknown>([402, 429]);

export type EvalItem = { key: string; kind: 'federal' | 'utah' | 'foundation'; source_url: string; fetched_at: string; snapshot: Snapshot };
type Fixture = {
  opportunities: { key: string; kind: EvalItem['kind']; source_url: string; fetched_at: string; opportunity: SnapshotInput['opportunity']; criteria: SnapshotInput['criteria'] }[];
  synthetic: Pick<SnapshotInput, 'indicators' | 'similar' | 'summary' | 'period'> & { metrics: unknown; now: string };
};

/** Builds each opportunity's snapshot with lib/strategy from the fixture's synthetic aggregates (assertPrivate runs inside). */
export function buildItems(fx: Fixture): EvalItem[] {
  const { metrics, now, ...agg } = fx.synthetic;
  return fx.opportunities.map((o) => ({
    key: o.key, kind: o.kind, source_url: o.source_url, fetched_at: o.fetched_at,
    snapshot: assembleSnapshot({ ...agg, opportunity: o.opportunity, criteria: o.criteria, metrics: metrics as DashboardMetrics, now: new Date(now) }),
  }));
}

export type Score = {
  schema_valid: boolean; numbers_present: number; numbers_resolving: number; citation_accuracy: number | null;
  copy_hits: number; inferences_separated: number; inferences_misplaced: number; latency_ms: number; input_tokens: number; output_tokens: number; rounds: number;
};
const INFER = /^\s*inference:/i;

/** Automatic scores for one draft. Citation accuracy = numbers resolving to a cited value / numbers present (lib/strategy citations). */
export function scoreRun(r: DraftResult): Score {
  const claims = r.citation_report.claims, present = claims.reduce((n, c) => n + c.numbers.length, 0);
  // A citation that does not resolve leaves no facts, so each of its numbers is already "has no matching cited value".
  const unresolved = claims.reduce((n, c) => n + c.problems.filter((p) => p.endsWith('has no matching cited value')).length, 0);
  const o = r.output, sum = (k: 'latency_ms' | 'input_tokens' | 'output_tokens') => r.model_meta.reduce((n, m) => n + (m[k] ?? 0), 0);
  const stated = o ? o.criteria_map.flatMap((c) => [c.fas_position, ...c.evidence.map((e) => e.claim)]) : [];
  return {
    schema_valid: !!o && StrategyDraftSchema.safeParse(o).success, numbers_present: present, numbers_resolving: present - unresolved,
    citation_accuracy: present ? (present - unresolved) / present : null, copy_hits: r.citation_report.copied.length,
    inferences_separated: o ? o.inferences.filter((t) => INFER.test(t)).length : 0, inferences_misplaced: stated.filter((t) => /\binference:/i.test(t)).length,
    latency_ms: sum('latency_ms'), input_tokens: sum('input_tokens'), output_tokens: sum('output_tokens'), rounds: r.citation_report.rounds ?? r.model_meta.length,
  };
}

export type Run = { key: string; kind: EvalItem['kind'] } & (
  { skipped: false; status: DraftResult['status']; score: Score; draft: DraftResult } | { skipped: true; reason: 'missing_key' | 'quota' | 'call_cap' });
type Deps = { generate?: typeof generateJson; sleep?: (ms: number) => Promise<void>; clock?: () => number; env?: Record<string, string | undefined>; cap?: number; spacingMs?: number };
class CapReached extends Error {}
/** Not an LlmError, so generateDraft rethrows it at once instead of spending a second round on a refusing model. */
class QuotaHit extends Error {}

/** Sequential: opportunity by opportunity, at most one call every `spacingMs`, `cap` calls in all.
 * A missing key, a 402/429 quota answer or the cap skips the remaining runs and says why. */
export async function runBakeoff(items: EvalItem[], deps: Deps = {}): Promise<Run[]> {
  const { generate = generateJson, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), clock = Date.now, env = process.env, cap = CALL_CAP, spacingMs = SPACING_MS } = deps;
  const runs: Run[] = [];
  let calls = 0, last = -Infinity;
  let stop: 'missing_key' | 'quota' | 'call_cap' | null = env.GEMINI_API_KEY ? null : 'missing_key';
  const spaced: typeof generateJson = async (input) => {
    if (calls >= cap) throw new CapReached();
    const wait = last + spacingMs - clock();
    if (wait > 0) await sleep(wait);
    calls += 1; last = clock();
    try { return await generate(input); } catch (e) {
      throw e instanceof LlmError && e.attempts.some((a) => QUOTA.has(a.status)) ? new QuotaHit() : e;
    }
  };
  for (const it of items) {
    const base = { key: it.key, kind: it.kind };
    if (stop) { runs.push({ ...base, skipped: true, reason: stop }); continue; }
    try {
      const draft = await generateDraft(it.snapshot, spaced);
      runs.push({ ...base, skipped: false, status: draft.status, score: scoreRun(draft), draft });
    } catch (e) {
      if (!(e instanceof QuotaHit || e instanceof CapReached)) throw e;
      stop = e instanceof QuotaHit ? 'quota' : 'call_cap';
      runs.push({ ...base, skipped: true, reason: stop });
    }
  }
  return runs;
}

export type Summary = {
  models: string[]; runs: number; skipped: number; schema_valid: number; drafts_ok: number; numbers_present: number; numbers_resolving: number; citation_accuracy: number | null;
  copy_hits: number; inferences_separated: number; inferences_misplaced: number; mean_latency_ms: number | null; input_tokens: number; output_tokens: number;
};
export function summarize(runs: Run[]): Summary {
  const done = runs.flatMap((r) => (r.skipped ? [] : [r]));
  const t = (k: keyof Score) => done.reduce((n, r) => n + Number(r.score[k]), 0);
  const present = t('numbers_present'), resolving = t('numbers_resolving');
  return {
    models: [...new Set(done.flatMap((r) => r.draft.model_meta.map((m) => m.model)))], runs: done.length, skipped: runs.length - done.length, schema_valid: t('schema_valid'), drafts_ok: done.filter((r) => r.status === 'DRAFT').length,
    numbers_present: present, numbers_resolving: resolving, citation_accuracy: present ? resolving / present : null, copy_hits: t('copy_hits'),
    inferences_separated: t('inferences_separated'), inferences_misplaced: t('inferences_misplaced'),
    mean_latency_ms: done.length ? Math.round(t('latency_ms') / done.length) : null, input_tokens: t('input_tokens'), output_tokens: t('output_tokens'),
  };
}

export function buildReport(runs: Run[], items: EvalItem[], date: string) {
  return {
    feature: 'F-508i', date, decision_rule: DECISION_RULE, call_cap: CALL_CAP, spacing_ms: SPACING_MS, gemini: summarize(runs),
    opportunities: items.map(({ key, kind, source_url, fetched_at }) => ({ key, kind, source_url, fetched_at })),
    runs: runs.map((r) => (r.skipped ? r : { key: r.key, kind: r.kind, skipped: false, status: r.status, score: r.score, draft: `llm-bakeoff-${date}/gemini-${r.key}.json` })),
  };
}
export type Report = ReturnType<typeof buildReport>;

const pct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(1)}%`);
export function markdown(r: Report): string {
  const s = r.gemini;
  const cells = [s.models.join(', ') || '—', s.runs, s.skipped, `${s.schema_valid}/${s.runs}`, s.drafts_ok, `${pct(s.citation_accuracy)} (${s.numbers_resolving}/${s.numbers_present})`,
    s.copy_hits, `${s.inferences_separated} / ${s.inferences_misplaced}`, s.mean_latency_ms ?? '—', `${s.input_tokens} / ${s.output_tokens}`];
  const skipped = r.runs.filter((x) => x.skipped).map((x) => `- ${x.key}: skipped (${'reason' in x ? x.reason : ''})`);
  return [`# LLM bake-off ${r.date} (F-508i, D-003)`, '', `Rule: ${r.decision_rule}`, '',
    '| Gemini model | Runs | Skipped | Schema valid | DRAFT | Citation accuracy | Copy hits | Inferences separated / misplaced | Mean latency ms | Tokens in / out |',
    '|---|---|---|---|---|---|---|---|---|---|', `| ${cells.join(' | ')} |`, '', '## Skipped runs', ...(skipped.length ? skipped : ['- none']), '',
    'Drafts for the human review are beside this file; score them with harness/audits/llm-bakeoff-rubric.md.', ''].join('\n');
}

/** Every file the script writes, relative to harness/audits/. */
export function outputs(r: Report, runs: Run[]): { path: string; content: string }[] {
  const drafts = runs.flatMap((x) => (x.skipped ? [] : [{ path: `llm-bakeoff-${r.date}/gemini-${x.key}.json`, content: `${JSON.stringify(x.draft, null, 1)}\n` }]));
  return [{ path: `llm-bakeoff-${r.date}.json`, content: `${JSON.stringify(r, null, 1)}\n` }, { path: `llm-bakeoff-${r.date}.md`, content: markdown(r) }, ...drafts];
}

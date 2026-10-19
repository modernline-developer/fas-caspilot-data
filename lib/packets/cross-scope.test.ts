import { describe, expect, it } from 'vitest';
import { sentences } from '@/lib/board/summary';
import { aggregateTotals, type AggregateRow } from '@/lib/dashboard/aggregates';
import { MetricsQuery, type EpRow } from '@/lib/dashboard/metrics-query';
import { countyHidden } from '@/lib/metrics/suppress';
import { assertPacket, renderText } from './assert';
import { guardCountyM4, m4ByCounty } from './cross-scope';
import { buildPacket, type PacketInput } from './model';
import { PacketQuery } from './query';

// F-306 across exports (QA audit 2026-10-18). Worked example, synthetic: in the 12 months to Sep 2026 FAS closed 30 episodes in Salt Lake (19
// completed) and 8 in Iron (5 completed). Without the guard the statewide packet says "(24 of 38)" and a Salt Lake grant packet "(19 of 30)": a
// funder holding both learns Iron's hidden 5 of 8 by subtraction. (Pairs keep 11 or more who did not finish, so the complement rule allows them.)
const SL = '49035', IRON = '49021', UTAH = '49049', PERIOD = '2026-Q3', NOW = new Date('2026-10-14T00:00:00Z');
type Ep = EpRow & { county_fips: string | null };
const eps = (county: string | null, closed: number, completed: number, at = '2026-08-15'): Ep[] => Array.from({ length: closed }, (_, i) => ({
  episode_id: `${county}-${i}`, case_id: `${county}-c${i}`, county_fips: county, discharge_status: i < completed ? 'completed' : 'dropped', dollars_paid: 100,
  anchor_date: at, income_band: 'a', provider_affiliated: false, rate: 90, units: 4 }));
const f = (county = 'all') => ({ period: PERIOD, county, referral: 'all', compare: 'none' as const });
const build = (rows: Ep[], county = 'all') => MetricsQuery.build({ m1: null, m2: null, m3: null, eps: county === 'all' ? rows : rows.filter((r) => r.county_fips === county), o1: null }, f(county));
const m4Sentence = (rows: Ep[], county = 'all') => sentences.m4((county === 'all' ? build(rows) : guardCountyM4(build(rows, county), rows, county, PERIOD)).m4);
const shownClosed = (s: string | null) => Number(/of (\d+)\)/.exec(s ?? '')?.[1] ?? NaN);

describe('countyHidden (F-306 across outputs)', () => {
  it('hides a county under 11 and, when it is the only one, the next-smallest county too; two hidden counties need no more', () => {
    const t = [{ county: SL, n: 30 }, { county: IRON, n: 8 }, { county: UTAH, n: 20 }];
    expect([SL, IRON, UTAH].map((c) => countyHidden(t, c, ['n']))).toEqual([false, true, true]);
    expect(countyHidden([{ county: SL, n: 30 }, { county: IRON, n: 8 }, { county: UTAH, n: 3 }], SL, ['n'])).toBe(false);
    expect(countyHidden([{ county: SL, n: 30 }, { county: UTAH, n: 20 }], SL, ['n'])).toBe(false);
  });
  it('treats records with no county as a row of their own (never published, so it shields a hidden county)', () => {
    expect(countyHidden([{ county: SL, n: 30 }, { county: IRON, n: 8 }, { county: null, n: 2 }], SL, ['n'])).toBe(false);
  });
});

describe('M4 in county packets cannot be subtracted from the statewide packet', () => {
  it('worked example: the Salt Lake packet no longer gives Iron away; the statewide packet is unchanged', () => {
    const rows = [...eps(SL, 30, 19), ...eps(IRON, 8, 5)];
    expect(m4Sentence(rows)).toBe('Across all income bands, 63% of cases closed in the 12 months to Sep 2026 finished therapy (24 of 38).');
    expect(m4Sentence(rows, SL)).toBe('Completion counts are hidden to protect privacy, so completion rates by income band are not shown.');
    expect(m4Sentence(rows, IRON)).toBe('Fewer than 11 cases closed, so completion rates by income band are hidden.');
    const packet = buildPacket({ variant: 'grant', scope: { county: SL }, now: NOW, period: PERIOD, asOf: 'Aug 2026', need: null, method: null, serviceCounties: [],
      metrics: guardCountyM4(build(rows, SL), rows, SL, PERIOD) } as PacketInput);
    expect(packet.sections.find((s) => s.id === 'fas-results')?.figures.find((x) => x.label.includes('ompletion'))?.value).toBe('hidden');
    expect(renderText(packet).join('\n')).not.toMatch(/\(\d+ of \d+\)/);
    expect(assertPacket(packet)).toEqual([]);
  });
  it('a third county large enough keeps Salt Lake shown, hides the next-smallest, and every county packet set leaves at least two counties unknown', () => {
    const rows = [...eps(SL, 30, 19), ...eps(UTAH, 22, 11), ...eps(IRON, 8, 5), ...eps('49005', 2, 2, '2025-09-30'), ...eps(UTAH, 1, 0, '2025-10-01')];
    const shown = [SL, UTAH, IRON].map((c) => shownClosed(m4Sentence(rows, c)));
    expect(shown).toEqual([30, NaN, NaN]);
    // Utah 23 + Iron 8: two counties, neither recoverable. The 12-month window starts 2025-10-01: Utah's row that day counts, Beaver's a day earlier does not.
    expect(shownClosed(m4Sentence(rows)) - 30).toBe(31);
    expect(m4ByCounty(rows)).toEqual([{ county: SL, completed: 19, closed: 30 }, { county: UTAH, completed: 11, closed: 23 }, { county: IRON, completed: 5, closed: 8 }, { county: '49005', completed: 2, closed: 2 }]);
  });
  it('complement rule: a county whose "(12 of 13)" has 1–10 who did not finish is hidden, and so is the county that would give it away', () => {
    const rows = [...eps(SL, 30, 19), ...eps(UTAH, 13, 12)];
    expect([shownClosed(m4Sentence(rows)), shownClosed(m4Sentence(rows, UTAH)), shownClosed(m4Sentence(rows, SL))]).toEqual([43, NaN, NaN]);
    expect(countyHidden(m4ByCounty(rows), UTAH, ['completed', 'closed'])).toBe(false); // without the pair rule Utah's 12 and 13 are both 11 or more
  });
  it('rows that failed to load hide the county M4 (fail closed); statewide-only metrics are never touched', () => {
    const rows = [...eps(SL, 30, 19), ...eps(UTAH, 22, 11)];
    expect(sentences.m4(guardCountyM4(build(rows, SL), rows, SL, PERIOD).m4)).toContain('(19 of 30)');
    expect(sentences.m4(guardCountyM4(build(rows, SL), null, SL, PERIOD).m4)).toMatch(/^Completion counts are hidden/);
  });
  it('PacketQuery reads every county’s episodes for a county packet only, and applies the guard', async () => {
    const rows = [...eps(SL, 30, 19), ...eps(IRON, 8, 5)], calls: string[] = [];
    const client = { from: (table: string) => {
      const eq: [string, string][] = [], c: Record<string, unknown> = {};
      for (const k of ['select', 'gte', 'lte', 'order', 'limit', 'range', 'single', 'maybeSingle', 'insert']) c[k] = () => c;
      c.eq = (col: string, v: string) => { eq.push([col, v]); return c; };
      c.then = (res: (v: unknown) => void) => { calls.push(`${table}${eq.map(([k, v]) => `.${k}=${v}`).join('')}`);
        return res({ data: table === 'm4_m5_m6_episodes' ? rows.filter((r) => eq.every(([k, v]) => (r as Record<string, unknown>)[k] === v)) : [], error: null }); };
      return c;
    } } as never;
    const county = await PacketQuery.load(client, 'grant', { county: SL }, NOW);
    expect(calls.filter((x) => x.startsWith('m4_'))).toEqual(['m4_m5_m6_episodes.county_fips=49035', 'm4_m5_m6_episodes']);
    expect(county.sections.find((s) => s.id === 'fas-results')?.paragraphs.join(' ')).toContain('Completion counts are hidden to protect privacy');
    calls.length = 0;
    const state = await PacketQuery.load(client, 'grant', {}, NOW);
    expect([calls.filter((x) => x.startsWith('m4_')), state.sections.find((s) => s.id === 'fas-results')?.paragraphs.join(' ')]).toEqual([['m4_m5_m6_episodes'], expect.stringContaining('(24 of 38)')]);
  });
});

describe('aggregate totals (F-303c) in county views cannot be subtracted from the statewide total', () => {
  const row = (county_fips: string | null, value: number, metric_code = 'families_served'): AggregateRow => ({ metric_code, value, county_fips, created_at: '2026-08-02T10:00:00Z' });
  const line = (rows: AggregateRow[], county: string) => aggregateTotals(rows, county).lines.map((l) => [l.code, l.shown, l.suppressed, l.complementary]);
  it('worked example: statewide 46 families stays; Salt Lake 40 is hidden as complementary, Iron 6 as under 11; dollars are never hidden', () => {
    const rows = [row(SL, 40), row(IRON, 6), row(SL, 5000, 'dollars_paid')];
    expect(line(rows, 'all')).toEqual([['families_served', '46', false, false], ['dollars_paid', '$5,000.00', false, false]]);
    expect(line(rows, SL)).toEqual([['families_served', null, true, true], ['dollars_paid', '$5,000.00', false, false]]);
    expect(line(rows, IRON)).toEqual([['families_served', null, true, false]]);
    const packet = buildPacket({ variant: 'grant', scope: { county: SL }, now: NOW, period: PERIOD, asOf: 'Aug 2026', metrics: null, need: null, method: null, serviceCounties: [], aggregates: aggregateTotals(rows, SL) });
    expect(packet.sections.find((s) => s.id === 'fas-results')?.figures.map((x) => x.value)).toEqual(['hidden', '$5,000.00']);
  });
  it('with a third county the smallest shown county is hidden instead, and org-wide entries with no county count as their own hidden row', () => {
    const rows = [row(SL, 40), row(UTAH, 30), row(IRON, 6)];
    expect([line(rows, SL), line(rows, UTAH)]).toEqual([[['families_served', '40', false, false]], [['families_served', null, true, true]]]);
    expect(line([row(SL, 40), row(IRON, 6), row(null, 4)], SL)).toEqual([['families_served', '40', false, false]]);
  });
});

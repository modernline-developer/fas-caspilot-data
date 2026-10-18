import { describe, expect, it } from 'vitest';
import type { DashboardMetrics } from '@/lib/dashboard/metrics-query';
import { sourcesParagraph } from '@/lib/board/sources';
import { footerN, nText, shownN } from './shown-n';

const w = <T>(v: T, n: number) => ({ n, rows: n, viewRows: n, asOf: 'Sep 2026', delta: null, ...v });
const measure = (code: string, n: number, suppressed: boolean) => ({ code, label: code, direction: 'lower_is_better' as const, n, meanChange: suppressed ? null : -1.5, shareImproved: suppressed ? null : 0.75, improved: 0, unchanged: 0, worsened: 0, suppressed });
const group = (g: 'affiliated' | 'other', episodes: number | null) => ({ group: g, episodes, dollars: episodes == null ? null : 1000, avgRatePerUnit: episodes == null ? null : 100 });
const o1 = w({ measures: [measure('PHQ-9', 12, false), measure('GAD-7', 3, true)] }, 15);
const m6 = w({ affiliatedShare: null, groups: [group('affiliated', 17), group('other', null)] }, 21);

describe('shown n (F-306)', () => {
  it('never prints a count of 1–10; zero and 11+ print as is', () => {
    expect([0, 1, 10, 11, 29].map(footerN)).toEqual(['= 0', '< 11', '< 11', '= 11', '= 29']);
    expect(nText(4)).toBe('n < 11');
  });
  it('a total beside a hidden O1 measure or M6 group counts only the shown parts, so the hidden one cannot be worked out', () => {
    expect(shownN('o1', o1 as never)).toEqual({ n: 12, hiddenParts: true });
    expect(shownN('m6', m6 as never)).toEqual({ n: 17, hiddenParts: true });
    expect(shownN('o1', w({ measures: [measure('PHQ-9', 12, false), measure('GAD-7', 14, false)] }, 26) as never)).toEqual({ n: 26, hiddenParts: false });
    expect(shownN('m6', w({ affiliatedShare: null, groups: [group('affiliated', null), group('other', null)] }, 20) as never)).toEqual({ n: 20, hiddenParts: true });
    expect(shownN('m1', w({ median: 20, p25: 10, p75: 30, stillWaitingShare: null }, 12) as never)).toEqual({ n: 12, hiddenParts: false });
  });
  it('the board sources paragraph prints no small count and no total that gives a hidden part away', () => {
    const x = { m1: w({ median: null, p25: null, p75: null, stillWaitingShare: null }, 4), m2: { error: true }, m3: { error: true }, m4: { error: true }, m5: { error: true }, m6, o1, trend: [], trends: {}, filtered: false } as unknown as DashboardMetrics;
    const p = sourcesParagraph(x, '2026-Q3', 'Sep 2026', { version: null } as never);
    expect(p).toContain('first sessions after a court order (n < 11)');
    expect(p).toContain('therapy episodes (n = 17)');
    expect(p).toContain('follow-up scores (n = 12)');
    expect(p).not.toMatch(/n = (4|15|21)\b/);
  });
});

import { describe, expect, it } from 'vitest';
import { complementHidden, countyHidden, pairShown, suppressCount, suppressRate, suppressTable, THRESHOLD } from './suppress';

const bands = (...closed: number[]) => closed.map((n, i) => ({ band: 'abc'[i]!, closed: n, rate: 0.5 }));

describe('unit: suppression edge cases', () => {
  it('hides counts below 11 (0 and 10), shows 11', () => {
    expect(THRESHOLD).toBe(11);
    expect([suppressCount(10), suppressCount(0), suppressCount(11)]).toEqual([
      { value: null, suppressed: true }, { value: null, suppressed: true }, { value: 11, suppressed: false }]);
  });
  it('hides a rate when either side is below 11', () => {
    expect(suppressRate(10, 50)).toEqual({ value: null, suppressed: true });
    expect(suppressRate(50, 10)).toEqual({ value: null, suppressed: true });
    expect(suppressRate(11, 44)).toEqual({ value: 0.25, suppressed: false });
  });
  it('complementary: one hidden band with a shown total also hides the next-smallest band and its rate', () => {
    const out = suppressTable(bands(40, 8, 30), { countKeys: ['closed'], rateKeys: ['rate'], total: { band: 'total', closed: 78, rate: 0.5 } });
    expect(out.rows).toEqual([
      { band: 'a', closed: 40, rate: 0.5, suppressed: false, complementary: false },
      { band: 'b', closed: null, rate: null, suppressed: true, complementary: false },
      { band: 'c', closed: null, rate: null, suppressed: true, complementary: true }]);
    expect(out).toMatchObject({ totalShown: true, includesHiddenBands: true, total: { closed: 78 } });
  });
  it('two bands already hidden: no extra suppression', () => {
    const out = suppressTable(bands(40, 8, 3), { countKeys: ['closed'], total: { closed: 51 } });
    expect(out.rows.map((r) => [r.closed, r.complementary])).toEqual([[40, false], [null, false], [null, false]]);
  });
  it('no total (or a hidden total): no complementary suppression; nothing hidden when all bands are large', () => {
    expect(suppressTable(bands(40, 8, 30), { countKeys: ['closed'] }).rows.map((r) => r.closed)).toEqual([40, null, 30]);
    const small = suppressTable(bands(40, 8, 30), { countKeys: ['closed'], rateKeys: ['rate'], total: { closed: 10, rate: 1 } });
    expect(small.rows.map((r) => r.closed)).toEqual([40, null, 30]);
    expect(small).toMatchObject({ totalShown: false, total: { closed: null, rate: null } });
    expect(suppressTable(bands(11, 12, 13), { countKeys: ['closed'], total: { closed: 36 } })).toMatchObject({ includesHiddenBands: false, totalShown: true });
  });
});

// F-306 complement rule (George, 2026-10-18): in "(12 of 13)" the 1 who did not complete is a count too.
describe('unit: complement rule for part/whole pairs', () => {
  const m4 = (...b: [number, number][]) => b.map(([completed, closed], i) => ({ band: 'abcd'[i]!, completed, closed, rate: completed / closed }));
  const run = (rows: ReturnType<typeof m4>) => {
    const total = rows.reduce((t, r) => ({ ...t, completed: t.completed + r.completed, closed: t.closed + r.closed }), { band: 'total', completed: 0, closed: 0, rate: 0 });
    return suppressTable(rows, { countKeys: ['completed', 'closed'], rateKeys: ['rate'], total, pairs: [['completed', 'closed']] });
  };
  it('a complement of 1–10 hides the pair; 0 and 11 are allowed', () => {
    expect([[12, 13], [20, 30], [30, 30], [19, 30], [10, 10], [11, 11]].map(([p, w]) => [complementHidden(p!, w!), pairShown(p!, w!)]))
      .toEqual([[true, false], [true, false], [false, true], [false, true], [false, false], [false, true]]);
  });
  it('M4 rows and total: 12/13 is hidden with its rate; 30/30 stays; a total with 1–10 not completing is hidden too', () => {
    const out = run(m4([12, 13], [30, 30]));
    expect(out.rows.map((r) => [r.band, r.completed, r.closed, r.rate, r.complementary])).toEqual([['a', null, null, null, false], ['b', 30, 30, 1, false]]);
    expect(out).toMatchObject({ totalShown: false, total: { completed: null, closed: null, rate: null } }); // 42 of 43
  });
  it('complementary suppression still holds: a hidden pair under a shown total also hides the next-smallest row in each column', () => {
    const out = run(m4([12, 13], [30, 41], [40, 51])); // total 82 of 105: 23 did not complete, shown
    expect(out.rows.map((r) => [r.band, r.completed, r.closed, r.complementary])).toEqual([['a', null, null, false], ['b', null, null, true], ['c', 40, 51, false]]);
    expect(out.total).toMatchObject({ completed: 82, closed: 105 });
    for (const k of ['completed', 'closed'] as const) expect(out.rows.filter((r) => r[k] == null).length).not.toBe(1);
  });
  it('countyHidden applies the pair rule to the county row', () => {
    const rows = [{ county: 'x', completed: 12, closed: 13 }, { county: 'y', completed: 30, closed: 41 }, { county: 'z', completed: 40, closed: 51 }];
    expect(['x', 'y', 'z'].map((c) => countyHidden(rows, c, ['completed', 'closed'], [['completed', 'closed']]))).toEqual([true, true, false]);
    expect(countyHidden(rows, 'x', ['completed', 'closed'])).toBe(false);
  });
});

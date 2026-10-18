/**
 * F-306 for the "n" a card, picture or sentence prints next to a metric (docs/PRIVACY_AND_COMPLIANCE.md rule 4).
 * A count under 11 is never printed, and a total is never printed beside a hidden part it would give away:
 * when an M6 group or an O1 measure is hidden, n covers the shown parts only and the caller says some are hidden.
 */
import { THRESHOLD } from '../metrics/suppress';
import type { DashboardMetrics } from './metrics-query';

export type ShownN = { n: number; hiddenParts: boolean };
type Ok<K extends 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'o1'> = Exclude<DashboardMetrics[K], { error: true }>;

/** Sum of the shown parts; with every part hidden nothing can be subtracted, so the total itself is safe to print (footerN still hides it under 11). */
const shownOr = (total: number, parts: (number | null)[]): number => (parts.every((p) => p == null) ? total : parts.reduce<number>((a, p) => a + (p ?? 0), 0));
/** The n that may be printed for a loaded metric: the total, or the sum of the shown parts when an M6 group or O1 measure is hidden. */
export function shownN<K extends 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'o1'>(key: K, m: Ok<K>): ShownN {
  if (key === 'm6') {
    const groups = (m as Ok<'m6'>).groups;
    return groups.some((g) => g.episodes == null) ? { n: shownOr(m.n, groups.map((g) => g.episodes)), hiddenParts: true } : { n: m.n, hiddenParts: false };
  }
  if (key === 'o1') {
    const measures = (m as Ok<'o1'>).measures;
    return measures.some((x) => x.suppressed && x.n > 0) ? { n: shownOr(m.n, measures.map((x) => (x.suppressed ? null : x.n))), hiddenParts: true } : { n: m.n, hiddenParts: false };
  }
  return { n: m.n, hiddenParts: false };
}

/** Footer form after "n": `= 29`, or `< 11` for a count of 1–10 (never the number). Zero stays `= 0`: the card already says there is no data. */
export const footerN = (n: number): string => (n > 0 && n < THRESHOLD ? `< ${THRESHOLD}` : `= ${n}`);
/** Sentence form: `n = 29`, `n = 0`, or `n < 11`. */
export const nText = (n: number): string => `n ${footerN(n)}`;
/** Footer suffix when n leaves out hidden parts. */
export const hiddenPartsNote = (word: 'groups' | 'measures'): string => ` · includes hidden ${word}`;

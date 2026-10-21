import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormulaBlock, InputsTable, LimitsSection, ReliabilitySection, Sec, VersionLine, WeightCards } from '@/components/methodology';
import { flagRows, partialRows } from '@/lib/need-score/reliability';
import type { MethodologyView } from './query';
import { headlines, summary } from './words';

const input = { key: 'uninsured', label: 'Uninsured rate', known: true, source: 'Census SAHIE', vintage: '2023', asOf: 'Oct 2026', status: 'current' as const };
const view: MethodologyView = { version: 'v2-synthetic', approvedLabel: 'Oct 2026', synthetic: true, singleInput: true, draft: null, inputs: [input, { ...input, key: 'mystery', label: 'mystery', known: false, source: '—', vintage: '—', asOf: '—', status: 'not_published' }],
  weights: [{ key: 'uninsured', label: 'Uninsured rate', known: true, weight: '1', share: '100%', points: 100 }], sum: '1', mismatch: null, notPublished: '3 of 29 counties are Not published for this version.', footer: '', scored: 26, counties: 29, params: {}, checked: [], flagged: [],
  partial: [], limits: [] };
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('DS-16b methodology components render on the server', () => {
  it('weight cards read label, points, sentence and source line; the summary and headlines are in words', () => {
    const cards = text(renderToStaticMarkup(createElement(WeightCards, { view })));
    expect(cards).toMatch(/Uninsured rate .*100 of 100 points .*no health insurance.* Census SAHIE 2023 · as of Oct 2026 .*Total 1 of 100 points as stored, across one input\./);
    const line = text(renderToStaticMarkup(createElement(VersionLine, { lines: summary(view), synthetic: true })));
    expect(line).toMatch(/Version v2-synthetic, approved Oct 2026 · 2 inputs, 100 points · 26 of 29 counties scored .*Synthetic data/);
    const sec = renderToStaticMarkup(Sec({ id: 'how', eyebrow: 'How we calculate it', title: headlines(view).how, children: 'body' }));
    expect(sec).toMatch(/<p class="[^"]*uppercase[^"]*">How we calculate it<\/p><h2 id="how" tabindex="-1" class="[^"]*font-serif[^"]*">How we turn 2 public inputs into one county rank<\/h2>/);
  });
  it('inputs table: provenance on a loaded source, a hint on a never-loaded one, five hints in the plain paragraph', () => {
    const table = renderToStaticMarkup(createElement(InputsTable, { caption: 'Inputs', rows: view.inputs }));
    expect(table).toContain('Census SAHIE · 2023 · as of Oct 2026');
    expect(table).toContain('Unlabeled input');
    expect((table.match(/data-slot="hint-trigger"/g) ?? []).length).toBe(3);
    const formula = renderToStaticMarkup(createElement(FormulaBlock, { view }));
    expect((formula.match(/data-stat="/g) ?? []).length).toBe(5);
    expect(text(formula)).not.toMatch(/z_i,c is computed/);
  });
  it('F-210c reliability section: the cap and flag in words with stored params, inputs checked, flagged counties with a marker', () => {
    const flag = { code: 'poverty_rate', value: 8, cv: 42.13, vintage: '2024', source_id: 's', ingest_run_id: 'run-9', label: 'Poverty rate', source: 'Census SAIPE' };
    const on = { ...view, params: { z_cap: 3, cv_flag_pct: 30 }, flagged: [{ fips: '49031', name: 'Piute County', flags: [flag] }],
      checked: [{ key: 'poverty_rate', label: 'Poverty rate', checked: true }, { key: 'uninsured', label: 'Uninsured rate', checked: false }] };
    const out = renderToStaticMarkup(createElement(ReliabilitySection, { view: on }));
    expect(text(out)).toMatch(/caps every z-score at 3 standard deviations.*CV is above 30%.*&quot;Low reliability&quot; marker.*still scored and never hidden/);
    expect(text(out)).toMatch(/Poverty rate: checked \(the source publishes a margin of error\) Uninsured rate: not checked \(no margin of error is stored for this input\)/);
    expect(text(out)).toMatch(/Piute County .*Low reliability · Poverty rate, CV 42.1%/);
    expect(flagRows(flag)).toEqual([['Input', 'Poverty rate'], ['CV', '42.1%'], ['Value', '8'], ['Source row', 'Census SAIPE 2024'], ['Ingest run', 'run-9']]);
    const off = text(renderToStaticMarkup(createElement(ReliabilitySection, { view })));
    expect(off).toMatch(/does not cap z-scores.*does not check how reliable/);
    expect(off).not.toContain('checked (');
    expect(text(renderToStaticMarkup(createElement(ReliabilitySection, { view: { ...on, flagged: [] } })))).toContain('No county is above the threshold in this version.');
  });

  it('D-042: a derived input shows its population row beside the filings row; the limits list adds the version\'s own limits', () => {
    const per = { ...input, key: 'court_filings_juvenile_per_1000', label: 'Juvenile court filings per 1,000 residents', source: 'Utah State Courts', vintage: 'FY2026',
      also: [{ label: 'Population', source: 'Census ACS 5-year', vintage: '2024', asOf: 'Oct 2026' }] };
    const table = text(renderToStaticMarkup(createElement(InputsTable, { caption: 'Inputs', rows: [per] })));
    expect(table).toMatch(/Utah State Courts · FY2026 · as of Oct 2026 .*÷ Population: .*Census ACS 5-year · 2024 · as of Oct 2026/);
    const cards = text(renderToStaticMarkup(createElement(WeightCards, { view: { ...view, inputs: [per], weights: [{ ...view.weights[0]!, key: per.key, label: per.label }] } })));
    expect(cards).toContain('Utah State Courts FY2026 + Census ACS 5-year 2024');
    const limits = renderToStaticMarkup(createElement(LimitsSection, { extra: [['Court filings are juvenile court only.', 'Justice court is left out.']] }));
    expect(limits).toContain('data-testid="limit-7"');
    expect(text(limits)).toMatch(/Placeholder weights may be in use\..* Court filings are juvenile court only\. Justice court is left out\./);
    expect(renderToStaticMarkup(createElement(LimitsSection))).not.toContain('limit-7');
  });

  it('D-042 amendment: the method section lists partial counties with a "Partial score" marker; none, no list', () => {
    const out = text(renderToStaticMarkup(createElement(FormulaBlock, { view: { ...view, partial: [{ fips: '49009', name: 'Daggett County', missing: ['Juvenile court filings per 1,000 residents'] }] } })));
    expect(out).toMatch(/missing only juvenile court filings is scored on the other inputs.*labeled partial\. 1 county has a partial score in this version: Daggett County Partial score/);
    expect(renderToStaticMarkup(createElement(FormulaBlock, { view }))).not.toContain('partial-counties');
    expect(partialRows(['Juvenile court filings per 1,000 residents'])[0]).toEqual(['Missing input', 'Juvenile court filings per 1,000 residents']);
  });
});

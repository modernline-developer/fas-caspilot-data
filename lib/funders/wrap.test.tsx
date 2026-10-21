import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StrategyView } from '@/components/funders/StrategyView';
import { WRAP } from './wrap';

const LONG = `https://example.org/${'a'.repeat(120)}`;
describe('funder detail page wraps long URLs and contact text (QA, 375px)', () => {
  it('the strategy card content can break anywhere', () => {
    const out = renderToStaticMarkup(<StrategyView strategy={{ summary: LONG, sections: [{ heading: 'Links', body_markdown: `See <${LONG}>` }], source_doc: null, updated_at: '2026-10-21T00:00:00Z' } as never} />);
    expect(WRAP).toBe('break-words [overflow-wrap:anywhere]');
    expect(out).toContain(WRAP);
  });
  it('the info (contact, website, notes) and updates cards use it too', () => {
    const page = readFileSync('app/(app)/staff/funders/[slug]/page.tsx', 'utf8');
    expect(page.match(/<CardContent className=\{`text-sm \$\{WRAP\}`\}>/g)).toHaveLength(2);
  });
});

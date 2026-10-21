import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown } from '@/components/markdown/SafeMarkdown';
import { inline, parseMarkdown, safeHref } from './safe';

const html = (md: string) => renderToStaticMarkup(createElement(SafeMarkdown, { source: md }));

describe('safe markdown (issue #503)', () => {
  it('parses headings, paragraphs, lists and inline marks', () => {
    expect(parseMarkdown('# Ask\nWarm **intro** first.\n\n- one\n- *two*\n1. a')).toEqual([
      { t: 'h', level: 3, c: [{ t: 'text', v: 'Ask' }] },
      { t: 'p', c: [{ t: 'text', v: 'Warm ' }, { t: 'strong', v: 'intro' }, { t: 'text', v: ' first.' }] },
      { t: 'ul', items: [[{ t: 'text', v: 'one' }], [{ t: 'em', v: 'two' }]] },
      { t: 'ol', items: [[{ t: 'text', v: 'a' }]] },
    ]);
  });
  it('keeps raw HTML as escaped text, never markup', () => {
    const out = html('<script>alert(1)</script> <img src=x onerror=alert(1)> <b>x</b>');
    expect(out).not.toMatch(/<script|<img|<b>/);
    expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  it('drops unsafe links but keeps their text; safe links open with noopener', () => {
    expect(inline('[x](javascript:alert(1))')).toEqual([{ t: 'text', v: 'x' }, { t: 'text', v: ')' }]);
    expect(inline('[x](data:text/html,hi)')).toEqual([{ t: 'text', v: 'x' }]);
    expect([safeHref('https://a.test/p'), safeHref('mailto:a@b.test'), safeHref('//evil.test'), safeHref('JAVASCRIPT:x')]).toEqual(['https://a.test/p', 'mailto:a@b.test', null, null]);
    expect(html('[site](https://a.test/)')).toBe('<div data-slot="safe-markdown" class="flex flex-col gap-2 text-sm"><p><a href="https://a.test/" target="_blank" rel="noopener noreferrer nofollow" class="underline">site</a></p></div>');
  });
});

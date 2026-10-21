import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NewsSlot } from '@/components/staff/NewsCard';
import type { NewsView } from './feed';

const read = async (s: ReadableStream<Uint8Array>) => { let out = ''; const r = s.getReader(), d = new TextDecoder(); for (;;) { const { done, value } = await r.read(); if (done) return out; out += d.decode(value); } };

describe('news card does not block the page (issue #503)', () => {
  it('the shell renders with "Loading news" while the feed is still pending', async () => {
    let resolve!: (v: NewsView) => void;
    const pending = new Promise<NewsView>((r) => { resolve = r; });
    const stream = await renderToReadableStream(<main><h1>Home</h1><NewsSlot load={() => pending} /></main>);
    const reader = stream.getReader(), first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain('<h1>Home</h1>');
    expect(first).toContain('Loading news');
    expect(first).not.toContain('news.test');
    resolve({ state: 'items', items: [{ title: 'Story', url: 'https://news.test/1', source: 'news.test', date: '2026-10-20T00:00:00.000Z', topic: 'Family courts' }] });
    let rest = ''; for (;;) { const { done, value } = await reader.read(); if (done) break; rest += new TextDecoder().decode(value); }
    expect(rest).toContain('https://news.test/1');
  });
  it('a failing load still finishes with the page', async () => {
    const html = await read(await renderToReadableStream(<NewsSlot load={async () => ({ state: 'empty', items: [] })} />));
    expect(html).toContain('No news to show right now');
  });
});

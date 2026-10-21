import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NewsBody } from '@/lib/ingest/news-http';
import { feedUrl, TOPICS } from './feed';

type Node = { name: string; type: string; parameters: Record<string, unknown>; notes?: string; credentials?: Record<string, { id: string; name: string }> };
const text = readFileSync('n8n/news-daily.json', 'utf8');
const wf = JSON.parse(text) as { active: boolean; nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };
const node = (name: string) => wf.nodes.find((n) => n.name === name)!;
const order = (): string[] => { const out = ['Schedule daily news']; for (let n = wf.connections[out[0]!]; n; n = wf.connections[out.at(-1)!]) out.push(n.main[0]![0]!.node); return out; };
type Item = { json: Record<string, unknown> };
/** Runs a Code node's jsCode the way n8n does, with `$input`, `$(name)` and (per-item mode) `$json`. Synthetic data only. */
const run = (name: string, input: Item[], bodies: Record<string, string> = {}): Item[] => {
  const n = node(name), fn = new Function('$input', '$', '$json', String(n.parameters.jsCode));
  const $ = (k: string) => ({ first: () => ({ json: { data: bodies[k] } }) });
  return n.parameters.mode === 'runOnceForEachItem' ? input.map((i) => fn({ all: () => [i] }, $, i.json) as Item) : (fn({ all: () => input }, $, undefined) as Item[]);
};
const art = (title: string, url: string, seendate = '20261020T150000Z', domain = 'news.example.test') => ({ title, url, seendate, domain });

describe('n8n news-daily', () => {
  it('is inactive and daily', () => {
    expect(wf.active).toBe(false);
    const rule = node('Schedule daily news').parameters.rule as { interval: { expression: string }[] };
    expect(rule.interval[0]?.expression).toMatch(/^\d+ \d+ \* \* \*$/);
  });

  it('runs the lib/news topic queries one after another, at least 6 s apart', () => {
    const steps = order(), gdelt = steps.filter((s) => s.startsWith('GDELT ') || s.startsWith('Wait '));
    expect(gdelt).toEqual(['GDELT 1', 'Wait before GDELT 2', 'GDELT 2', 'Wait before GDELT 3', 'GDELT 3', 'Wait before GDELT 4', 'GDELT 4', 'Wait before GDELT 5', 'GDELT 5']);
    TOPICS.forEach((t, i) => {
      const p = node(`GDELT ${i + 1}`).parameters as { url: string; queryParameters: { parameters: { name: string; value: string }[] } };
      const want = new URL(feedUrl(t));
      expect([node(`GDELT ${i + 1}`).notes, p.url, p.queryParameters.parameters.map((q) => [q.name, q.value])]).toEqual([t.topic, want.origin + want.pathname, [...want.searchParams]]);
      if (i > 0) expect(node(`Wait before GDELT ${i + 1}`).parameters).toEqual({ amount: expect.any(Number), unit: 'seconds' });
      if (i > 0) expect(node(`Wait before GDELT ${i + 1}`).parameters.amount).toBeGreaterThanOrEqual(6);
    });
    expect(String(node('Topic headline filter').parameters.jsCode)).toContain(`[${TOPICS.map((t) => String(t.title)).join(',')}]`);
  });

  it('maps GDELT responses to items the ingest route accepts, dropping bad and off-topic rows', () => {
    const bodies = {
      'GDELT 1': JSON.stringify({ articles: [art('Utah judge rules on custody', 'https://news.example.test/a'), art('Utah Jazz win again', 'https://news.example.test/b'), art('Court date', 'javascript:x')] }),
      'GDELT 2': 'Please limit requests to one every 5 seconds',
      'GDELT 3': JSON.stringify({ articles: [art('Court-ordered therapy rules', 'https://news.example.test/c', 'bad')] }),
      'GDELT 4': '{}',
      'GDELT 5': JSON.stringify({ articles: [art('  Youth mental health study  ', 'http://news.example.test/d', '20261019T010203Z')] }),
    };
    let items = run('Collect GDELT responses', [], bodies);
    for (const step of ['Parse articles', 'Topic headline filter', 'Drop incomplete rows', 'Shape news item', 'Wrap items']) items = run(step, items);
    const body = items[0]!.json;
    expect(body).toEqual({ items: [
      { url: 'https://news.example.test/a', title: 'Utah judge rules on custody', source: 'news.example.test', topic: 'Family courts', published_at: '2026-10-20T15:00:00Z' },
      { url: 'http://news.example.test/d', title: 'Youth mental health study', source: 'news.example.test', topic: 'Mental health', published_at: '2026-10-19T01:02:03Z' },
    ] });
    expect(NewsBody.safeParse(body).success).toBe(true);
  });

  it('POSTs the production ingest path with the ingest-token credential, never an inlined secret', () => {
    const post = node('POST ingest news');
    expect(order().at(-1)).toBe('POST ingest news');
    expect(post.parameters).toMatchObject({ method: 'POST', url: 'https://fas-evidence.vercel.app/api/ingest/news', authentication: 'predefinedCredentialType', nodeCredentialType: 'httpHeaderAuth' });
    expect(post.credentials?.httpHeaderAuth).toEqual({ id: 'hJd3gjSOX9o2ITvB', name: 'FAS ingest token' });
    expect(text).not.toMatch(/\$env\.|Bearer|authorization|INGEST_TOKEN/i);
  });
});

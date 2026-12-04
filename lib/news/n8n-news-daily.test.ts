import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NewsBody } from '@/lib/ingest/news-http';
import { feedUrl, TOPICS } from './feed';

type Node = { name: string; type: string; parameters: Record<string, unknown>; notes?: string; credentials?: Record<string, { id: string; name: string }> };
const text = readFileSync('n8n/news-daily.json', 'utf8');
const wf = JSON.parse(text) as { active: boolean; nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };
const node = (name: string) => wf.nodes.find((n) => n.name === name)!;
/** The happy path: follows output 0, except a "Retry GDELT n?" IF, whose output 1 (no retry) is the way on. */
const order = (): string[] => { const out = ['Schedule daily news']; for (let n = wf.connections[out[0]!]; n; n = wf.connections[out.at(-1)!]) out.push(n.main[out.at(-1)!.startsWith('Retry ') ? 1 : 0]![0]!.node); return out; };
type Item = { json: Record<string, unknown> };
/** Runs a Code node's jsCode the way n8n does, with `$input`, `$(name)` and (per-item mode) `$json`. Synthetic data only. */
const run = (name: string, input: Item[], bodies: Record<string, string> = {}): Item[] => {
  const n = node(name), fn = new Function('$input', '$', '$json', String(n.parameters.jsCode));
  const $ = (k: string) => ({ last: () => ({ json: { statusCode: bodies[k] === undefined ? 429 : 200, body: bodies[k] } }) });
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
    expect(steps.filter((s) => s.startsWith('Retry '))).toEqual([1, 2, 3, 4, 5].map((i) => `Retry GDELT ${i}?`));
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
      // GDELT 2 left out: still rate-limited (429) after its retries, so that topic is skipped.
      'GDELT 3': JSON.stringify({ articles: [art('Court-ordered therapy rules', 'https://news.example.test/c', 'bad')] }),
      'GDELT 4': '{}',
      'GDELT 5': JSON.stringify({ articles: [art('  Youth mental health study  ', 'http://news.example.test/d', '20261019T010203Z')] }),
    };
    let items = run('Collect GDELT responses', [], bodies);
    for (const step of ['Any GDELT answer?', 'Parse articles', 'Topic headline filter', 'Drop incomplete rows', 'Shape news item', 'Wrap items']) items = run(step, items);
    const body = items[0]!.json;
    expect(body).toEqual({ items: [
      { url: 'https://news.example.test/a', title: 'Utah judge rules on custody', source: 'news.example.test', topic: 'Family courts', published_at: '2026-10-20T15:00:00Z' },
      { url: 'http://news.example.test/d', title: 'Youth mental health study', source: 'news.example.test', topic: 'Mental health', published_at: '2026-10-19T01:02:03Z' },
    ] });
    expect(NewsBody.safeParse(body).success).toBe(true);
  });

  it('retries a 429, plain-text or non-JSON answer after a backoff, at most 3 tries per query', () => {
    // Evaluates the IF expression the way n8n does: `$json` is the full HTTP response, `$runIndex` counts earlier tries of this IF.
    const expr = (i: number) => String((node(`Retry GDELT ${i}?`).parameters as { conditions: { conditions: { leftValue: string }[] } }).conditions.conditions[0]!.leftValue).replace(/^=\{\{|\}\}$/g, '');
    for (let i = 1; i <= 5; i++) {
      const retry = (json: Record<string, unknown>, run: number) => new Function('$json', '$runIndex', `return (${expr(i)})`)(json, run) as boolean;
      const limit = { statusCode: 429, body: 'Please limit requests to one every 5 seconds or contact ...' };
      expect([retry(limit, 0), retry(limit, 1), retry(limit, 2)]).toEqual([true, true, false]);
      expect(retry({ statusCode: 200, body: 'Please limit requests to one every 5 seconds' }, 0)).toBe(true);
      expect(retry({ statusCode: 200, body: '<html>busy</html>' }, 0)).toBe(true);
      expect(retry({ statusCode: 200, body: '[]' }, 0)).toBe(true); // same rule as Collect: GDELT answers an object with "articles"
      expect(run('Collect GDELT responses', [], { 'GDELT 1': '[]' })[0]!.json.ok).toBe(false);
      expect([retry({ statusCode: 200, body: '{"articles":[]}' }, 0), retry({ statusCode: 200, body: '{}' }, 0)]).toEqual([false, false]);
      // Live n8n (synced 2026-12-04) puts a text body under `data`; `body` still works.
      expect([retry({ statusCode: 200, data: '{"articles":[]}' }, 0), retry({ statusCode: 200, data: 'busy' }, 0)]).toEqual([false, true]);
      expect(node(`Backoff GDELT ${i}`).parameters.unit).toBe('seconds');
      expect(wf.connections[`Retry GDELT ${i}?`]!.main[0]![0]!.node).toBe(`Backoff GDELT ${i}`);
      expect(wf.connections[`Backoff GDELT ${i}`]!.main[0]![0]!.node).toBe(`GDELT ${i}`);
      expect(node(`GDELT ${i}`).parameters.options).toMatchObject({ response: { response: { fullResponse: true, neverError: true } } });
      // A network timeout (ECONNABORTED) is not an HTTP answer, so neverError does not catch it; continueRegularOutput turns it into an item the retry IF sees.
      expect((node(`GDELT ${i}`) as Node & { onError?: string }).onError).toBe('continueRegularOutput');
      expect(retry({ error: { message: 'The connection was aborted, perhaps the server is offline', code: 'ECONNABORTED' } }, 0)).toBe(true);
    }
  });

  it('backs off for Retry-After (seconds or HTTP date) clamped to 15-60 s, else 20 s', () => {
    const now = Date.parse('2026-10-21T21:00:00Z'), realNow = Date.now;
    Date.now = () => now;
    try {
      for (let i = 1; i <= 5; i++) {
        const amount = String(node(`Backoff GDELT ${i}`).parameters.amount).replace(/^=\{\{|\}\}$/g, '');
        const wait = (headers?: Record<string, string>) => new Function('$json', `return (${amount})`)({ statusCode: 429, headers }) as number;
        expect(wait({ 'retry-after': '25' })).toBe(25);
        expect(wait({ 'retry-after': new Date(now + 40_000).toUTCString() })).toBe(40);
        expect([wait({ 'retry-after': '3' }), wait({ 'retry-after': new Date(now - 5_000).toUTCString() })]).toEqual([15, 15]);
        expect([wait({ 'retry-after': '600' }), wait({ 'retry-after': new Date(now + 3_600_000).toUTCString() })]).toEqual([60, 60]);
        expect([wait(), wait({}), wait({ 'retry-after': 'soon' }), wait({ 'retry-after': '' })]).toEqual([20, 20, 20, 20]);
      }
    } finally { Date.now = realNow; }
  });

  it('errors the run and alerts when every query still fails, so nothing is POSTed to ingest', () => {
    const check = (bodies: Record<string, string>) => run('Any GDELT answer?', run('Collect GDELT responses', [], bodies));
    expect(() => check({})).toThrow(/all queries failed/);
    expect(() => check({ 'GDELT 3': 'Please limit requests to one every 5 seconds' })).toThrow(/all queries failed/);
    expect(check({ 'GDELT 4': '{}' }).map((i) => i.json.ok)).toEqual([false, false, false, true, false]);
    expect((node('Any GDELT answer?') as Node & { onError?: string }).onError).toBe('continueErrorOutput');
    expect(wf.connections['Any GDELT answer?']!.main[1]![0]!.node).toBe('POST ingest failure alert');
    expect(wf.connections['POST ingest failure alert']!.main[0]![0]!.node).toBe('Fail the run');
    expect(node('Fail the run').type).toBe('n8n-nodes-base.stopAndError');
    const alert = node('POST ingest failure alert');
    expect(alert.parameters).toMatchObject({ method: 'POST', url: 'https://n8n.casepilot.io/webhook/ingest-failure-alert', authentication: 'predefinedCredentialType' });
    expect(alert.credentials?.httpHeaderAuth).toEqual({ id: 'XYit0wFy8TngKt2F', name: 'FAS ingest alert secret' });
    expect(String(alert.parameters.jsonBody)).toContain("source: 'news'");
  });

  it('POSTs the production ingest path with the ingest-token credential, never an inlined secret', () => {
    const post = node('POST ingest news');
    expect(order().at(-1)).toBe('POST ingest news');
    expect(post.parameters).toMatchObject({ method: 'POST', url: 'https://fas-evidence.vercel.app/api/ingest/news', authentication: 'predefinedCredentialType', nodeCredentialType: 'httpHeaderAuth' });
    expect(post.credentials?.httpHeaderAuth).toEqual({ id: 'hJd3gjSOX9o2ITvB', name: 'FAS ingest token' });
    expect(text).not.toMatch(/\$env\.|Bearer|authorization|INGEST_TOKEN/i);
  });
});

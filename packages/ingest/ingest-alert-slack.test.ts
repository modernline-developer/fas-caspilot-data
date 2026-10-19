import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IngestAlert, type IngestAlertPayload } from './ingest-alert';

type Node = {
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  credentials?: Record<string, { id: string; name: string }>;
  onError?: string;
  maxTries?: number;
  waitBetweenTries?: number;
};
type Workflow = { active: boolean; nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };

const read = (f: string) => JSON.parse(readFileSync(`n8n/${f}`, 'utf8')) as Workflow;
const wf = read('ingest-failure-alert.json');
const node = (name: string) => wf.nodes.find((n) => n.name === name)!;
const next = (name: string) => (wf.connections[name]?.main ?? []).flat().map((c) => c.node);
const slack = node('Post Slack alert');
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

/** Evaluates an n8n `={{ ... }}` expression with stand-ins for `$()`, `$json` and `$env`. */
function evalExpr(expr: string, scope: { body: IngestAlertPayload; json: Record<string, unknown> }): string {
  const code = expr.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
  const $ = () => ({ item: { json: { body: scope.body } } });
  return new Function('$', '$json', '$env', `return (${code});`)($, scope.json, {}) as string;
}

/** Runs Format Slack alert (Set node) on the GitHub node's output, then the Slack node's body expression. */
function slackText(body: IngestAlertPayload, github: Record<string, unknown>): string {
  const set = node('Format Slack alert').parameters.assignments as { assignments: { name: string; value: string }[] };
  const fields = Object.fromEntries(set.assignments.map((a) => [a.name, evalExpr(a.value, { body, json: github })]));
  return (JSON.parse(evalExpr(String(slack.parameters.jsonBody), { body, json: fields })) as { text: string }).text;
}

describe('n8n ingest-failure-alert Slack path (F-201 AC2)', () => {
  it('posts to Slack after the GitHub issue, via $env.SLACK_ALERT_WEBHOOK_URL, and ships inactive', () => {
    expect(wf.active).toBe(false);
    expect(next('Ingest failure webhook')).toEqual(['Open GitHub issue']);
    expect(next('Open GitHub issue')).toEqual(['Format Slack alert']);
    expect(next('Format Slack alert')).toEqual(['Post Slack alert']);
    expect(slack.type).toBe('n8n-nodes-base.httpRequest');
    expect(slack.parameters).toMatchObject({ method: 'POST', url: '={{ $env.SLACK_ALERT_WEBHOOK_URL }}', specifyBody: 'json' });
  });

  it('still posts to Slack when the GitHub node fails', () => {
    expect(node('Open GitHub issue').onError).toBe('continueRegularOutput');
  });

  it('a Slack post that fails every retry marks the issue, so the nightly audit sees it (Delivered-by is no longer n8n)', () => {
    expect(slack.onError).toBe('continueErrorOutput');
    const [ok, failed] = wf.connections['Post Slack alert']!.main;
    expect(ok).toEqual([]);
    expect(failed!.map((c) => c.node)).toEqual(['Mark Slack failure on issue']);
    const mark = node('Mark Slack failure on issue');
    expect(mark.type).toBe('n8n-nodes-base.github');
    expect(mark.parameters).toMatchObject({ resource: 'issue', operation: 'edit', issueNumber: "={{ $('Open GitHub issue').item.json.number }}" });
    const edit = mark.parameters.editFields as { body: string; labels: { label: string }[] };
    expect(edit.labels.map((l) => l.label)).toEqual(['ingest-alert', 'slack-failed']);
    const body: IngestAlertPayload = { source: 'census-saipe', status: 'error', error: 'boom', ingestRunId: 'run-synth-9', at: '2099-01-01T00:00:00.000Z' };
    const text = edit.body.replace(/^=/, '').replace(/\{\{([\s\S]*?)\}\}/g, (_, e: string) => evalExpr(`={{${e}}}`, { body, json: {} }));
    expect(text).toBe('Source: census-saipe\nAt: 2099-01-01T00:00:00.000Z\nIngest run: run-synth-9\nError: boom\nDelivered-by: slack-failed');
    expect(text).not.toContain('Delivered-by: n8n');
    const opened = String(node('Open GitHub issue').parameters.body).replace(/^=/, '');
    expect(opened.split('\n').slice(0, 4).map((l) => l.split(':')[0])).toEqual(text.split('\n').slice(0, 4).map((l) => l.split(':')[0]));
  });

  it('no n8n export holds a literal Slack webhook URL or token', () => {
    for (const f of readdirSync('n8n').filter((x) => x.endsWith('.json'))) {
      const text = readFileSync(`n8n/${f}`, 'utf8');
      expect(text, f).not.toMatch(/hooks\.slack\.com|xox[abposr]-/);
    }
  });

  it('message carries source, error, run id, time and the GitHub issue link, escaped for Slack', () => {
    const body: IngestAlertPayload = {
      source: 'census-saipe', status: 'error', error: 'upstream <503> & retry', ingestRunId: 'run-synth-9', at: '2099-01-01T00:00:00.000Z',
    };
    const text = slackText(body, { html_url: 'https://github.com/syn/repo/issues/42' });
    expect(text).toContain('Ingest failed: census-saipe');
    expect(text).toContain('Error: upstream &lt;503&gt; &amp; retry');
    expect(text).toContain('Ingest run: run-synth-9');
    expect(text).toContain('At: 2099-01-01T00:00:00.000Z');
    expect(text).toContain('Issue: https://github.com/syn/repo/issues/42');
    const noIssue = slackText({ ...body, ingestRunId: null }, {});
    expect(noIssue).toContain('Ingest run: none');
    expect(noIssue).toContain('Issue: not opened');
  });
});

describe('15-minute alert window (F-201 AC2)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('the alert workflow is push-only: one webhook trigger, no schedule, poll or wait nodes', () => {
    const triggers = wf.nodes.filter((n) => /trigger|webhook/i.test(n.type));
    expect(triggers.map((n) => n.type)).toEqual(['n8n-nodes-base.webhook']);
    expect(wf.nodes.some((n) => /wait|schedule|cron|interval/i.test(n.type))).toBe(false);
    expect(node('Ingest failure webhook').parameters.responseMode).toBe('onReceived');
  });

  it("the Slack node's worst-case retries fit well inside 15 minutes", () => {
    const timeout = (slack.parameters.options as { timeout: number }).timeout;
    const tries = slack.maxTries ?? 1;
    const worst = tries * timeout + (tries - 1) * (slack.waitBetweenTries ?? 0);
    expect(worst).toBeLessThan(FIFTEEN_MIN_MS / 10);
  });

  it('a hung n8n webhook falls back to the GitHub issue after WEBHOOK_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    expect(IngestAlert.WEBHOOK_TIMEOUT_MS).toBeLessThan(FIFTEEN_MIN_MS);
    const urls: string[] = [];
    const f = (async (url: string) => {
      urls.push(url);
      if (url.includes('127.0.0.1')) return new Promise<Response>(() => {});
      return Response.json({ number: 3 }, { status: 201 });
    }) as unknown as typeof fetch;
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const env = { INGEST_ALERT_WEBHOOK_URL: 'http://127.0.0.1/hook', INGEST_ALERT_GITHUB_TOKEN: 'synth-gh' };
    const sent = IngestAlert.notify(IngestAlert.payload('synthetic-source', new Error('boom'), {}, 'run-1'), env, f);
    await vi.advanceTimersByTimeAsync(IngestAlert.WEBHOOK_TIMEOUT_MS - 1);
    expect(urls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await sent).toBe(true);
    expect(urls[1]).toContain('api.github.com');
  });
});

describe('alert webhook secret (F-201 AC4)', () => {
  const hook = node('Ingest failure webhook');
  const secretId = hook.credentials?.httpHeaderAuth?.id;

  it('the webhook node enforces header auth with the shared alert-secret credential', () => {
    expect(hook.parameters.authentication).toBe('headerAuth');
    expect(secretId).toMatch(/^\w+$/);
  });

  it('every n8n workflow that calls the alert webhook sends that same credential', () => {
    const callers = readdirSync('n8n')
      .filter((x) => x.endsWith('.json'))
      .flatMap((f) => read(f).nodes.filter((n) => String(n.parameters.url ?? '').includes('/webhook/ingest-failure-alert')));
    expect(callers.length).toBeGreaterThan(0);
    for (const c of callers) expect(c.credentials?.httpHeaderAuth?.id, c.name).toBe(secretId);
  });

  it('the app sends X-FAS-Alert-Secret only when configured, so an unset secret is rejected by n8n', () => {
    expect(IngestAlert.webhookHeaders({})).not.toHaveProperty('x-fas-alert-secret');
    expect(IngestAlert.webhookHeaders({ INGEST_ALERT_SECRET: 'synth-s1' })['x-fas-alert-secret']).toBe('synth-s1');
  });
});

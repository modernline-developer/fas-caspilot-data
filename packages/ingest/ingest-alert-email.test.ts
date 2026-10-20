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
const email = node('Send alert email');
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

/** Evaluates an n8n `={{ ... }}` expression with stand-ins for `$()`, `$json` and `$env`. */
function evalExpr(expr: string, scope: { body: IngestAlertPayload; json: Record<string, unknown> }): string {
  const code = expr.replace(/^=\{\{\s*/, '').replace(/\s*\}\}$/, '');
  const $ = () => ({ item: { json: { body: scope.body } } });
  return new Function('$', '$json', '$env', `return (${code});`)($, scope.json, {}) as string;
}
/** Fills an n8n `=` template (text with `{{ ... }}` parts). */
const fill = (tpl: string, scope: { body: IngestAlertPayload; json: Record<string, unknown> }) =>
  tpl.replace(/^=/, '').replace(/\{\{([\s\S]*?)\}\}/g, (_, e: string) => evalExpr(`={{${e}}}`, scope));

/** Runs Format email alert (Set node) on the GitHub node's output, then the email node's subject and text. */
function emailOut(body: IngestAlertPayload, github: Record<string, unknown>): { subject: string; text: string } {
  const set = node('Format email alert').parameters.assignments as { assignments: { name: string; value: string }[] };
  const fields = Object.fromEntries(set.assignments.map((a) => [a.name, evalExpr(a.value, { body, json: github })]));
  return { subject: fill(String(email.parameters.subject), { body, json: fields }), text: fill(String(email.parameters.text), { body, json: fields }) };
}

describe('n8n ingest-failure-alert email path (F-201 AC2, D-047)', () => {
  it('emails George after the GitHub issue, addresses from n8n env only, and ships inactive', () => {
    expect(wf.active).toBe(false);
    expect(next('Ingest failure webhook')).toEqual(['List open alert issues']);
    expect(next('List open alert issues')).toEqual(['Skip if streak open']);
    expect(next('Skip if streak open')).toEqual(['Open GitHub issue']);
    expect(next('Open GitHub issue')).toEqual(['Format email alert']);
    expect(next('Format email alert')).toEqual(['Send alert email']);
    expect(email.type).toBe('n8n-nodes-base.emailSend');
    expect(email.parameters).toMatchObject({ toEmail: '={{ $env.ALERT_EMAIL_TO }}', fromEmail: '={{ $env.ALERT_EMAIL_FROM }}', emailFormat: 'text' });
    // Send Email v2.1+ appends "This email was sent automatically with n8n" unless appendAttribution is false (George, 2026-10-19).
    expect(email.parameters.options).toMatchObject({ appendAttribution: false });
    // Reuses the SMTP credential George already has on n8n (the one the weekly grant digest sends with), so import links it.
    expect(email.credentials?.smtp).toEqual(read('grants-digest-weekly.json').nodes.find((n) => n.type === 'n8n-nodes-base.emailSend')?.credentials?.smtp);
    expect(wf.nodes.some((n) => /slack/i.test(n.name) || String(n.parameters.url ?? '').includes('SLACK'))).toBe(false);
  });

  it('still emails when the GitHub node fails', () => {
    expect(node('Open GitHub issue').onError).toBe('continueRegularOutput');
  });

  it('an email that fails every retry marks the issue, so the nightly audit sees it (Delivered-by is no longer n8n)', () => {
    expect(email.onError).toBe('continueErrorOutput');
    expect(email.maxTries).toBe(3);
    const [ok, failed] = wf.connections['Send alert email']!.main;
    expect(ok).toEqual([]);
    expect(failed!.map((c) => c.node)).toEqual(['Mark email failure on issue']);
    const mark = node('Mark email failure on issue');
    expect(mark.type).toBe('n8n-nodes-base.github');
    expect(mark.parameters).toMatchObject({ resource: 'issue', operation: 'edit', issueNumber: "={{ $('Open GitHub issue').item.json.number }}" });
    const edit = mark.parameters.editFields as { body: string; labels: { label: string }[] };
    expect(edit.labels.map((l) => l.label)).toEqual(['ingest-alert', 'email-failed']);
    const body: IngestAlertPayload = { source: 'census-saipe', status: 'error', error: 'boom', ingestRunId: 'run-synth-9', at: '2099-01-01T00:00:00.000Z' };
    const text = fill(edit.body, { body, json: {} });
    expect(text).toBe('Source: census-saipe\nAt: 2099-01-01T00:00:00.000Z\nIngest run: run-synth-9\nError: boom\nDelivered-by: email-failed');
    expect(text).not.toContain('Delivered-by: n8n');
    const opened = String(node('Open GitHub issue').parameters.body).replace(/^=/, '');
    expect(opened.split('\n').slice(0, 4).map((l) => l.split(':')[0])).toEqual(text.split('\n').slice(0, 4).map((l) => l.split(':')[0]));
  });

  it('no n8n export holds a Slack webhook URL or token, and the alert workflow holds no literal email address', () => {
    for (const f of readdirSync('n8n').filter((x) => x.endsWith('.json'))) {
      expect(readFileSync(`n8n/${f}`, 'utf8'), f).not.toMatch(/hooks\.slack\.com|xox[abposr]-/);
    }
    expect(readFileSync('n8n/ingest-failure-alert.json', 'utf8')).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it('email carries source, error, run id, time and the GitHub issue link; the subject cannot carry a line break', () => {
    const body: IngestAlertPayload = {
      source: 'census-saipe', status: 'error', error: 'upstream <503> & retry', ingestRunId: 'run-synth-9', at: '2099-01-01T00:00:00.000Z',
    };
    const { subject, text } = emailOut(body, { html_url: 'https://github.com/syn/repo/issues/42' });
    expect(subject).toBe('FAS Evidence: ingest failed (census-saipe)');
    expect(text).toContain('Ingest failed: census-saipe');
    expect(text).toContain('Error: upstream <503> & retry');
    expect(text).toContain('Ingest run: run-synth-9');
    expect(text).toContain('At: 2099-01-01T00:00:00.000Z');
    expect(text).toContain('Issue: https://github.com/syn/repo/issues/42');
    const noIssue = emailOut({ ...body, ingestRunId: null }, {});
    expect(noIssue.text).toContain('Ingest run: none');
    expect(noIssue.text).toContain('Issue: not opened');
    expect(emailOut({ ...body, source: 'a\r\nBcc: x' }, {}).subject).toBe('FAS Evidence: ingest failed (a Bcc: x)');
  });
});

/** Runs the `Skip if streak open` Code node's own JS on the listing's items, with a stand-in for `$()`. */
function streak(source: string, listed: Record<string, unknown>[]): unknown[] {
  const code = String(node('Skip if streak open').parameters.jsCode);
  const $ = () => ({ first: () => ({ json: { body: { source } } }) });
  const $input = { all: () => listed.map((json) => ({ json })) };
  return new Function('$', '$input', code)($, $input) as unknown[];
}

describe('one alert per failure streak (TP-0013)', () => {
  const list = node('List open alert issues');

  it('lists open ingest-alert issues, and an empty or failed listing still reaches the issue and email nodes', () => {
    expect(list.type).toBe('n8n-nodes-base.github');
    expect(list.parameters).toMatchObject({ resource: 'repository', operation: 'getIssues', returnAll: true, getRepositoryIssuesFilters: { labels: 'ingest-alert', state: 'open' } });
    expect(list.credentials?.githubApi).toEqual(node('Open GitHub issue').credentials?.githubApi);
    expect(list.onError).toBe('continueRegularOutput');
    expect((list as Node & { alwaysOutputData?: boolean }).alwaysOutputData).toBe(true);
    expect(node('Skip if streak open').parameters.mode).toBe('runOnceForAllItems');
  });

  it('first failure (no open issue for the source) → one item on to Open GitHub issue and the email', () => {
    expect(streak('census-saipe', [{}])).toHaveLength(1);
    expect(streak('census-saipe', [{ number: 3, state: 'open', title: 'Ingest failed: census-sahie' }])).toHaveLength(1);
  });

  it('repeat failure (open issue for the same source) → no items, so no new issue and no email', () => {
    expect(streak('census-saipe', [{ number: 3, state: 'open', title: 'Ingest failed: census-sahie' }, { number: 9, state: 'open', title: 'Ingest failed: census-saipe' }])).toEqual([]);
  });

  it('a listing error, a closed issue or a pull request with the same title does not suppress the alert', () => {
    expect(streak('census-saipe', [{ error: 'GitHub 502' }])).toHaveLength(1);
    expect(streak('census-saipe', [{ number: 9, state: 'closed', title: 'Ingest failed: census-saipe' }])).toHaveLength(1);
    expect(streak('census-saipe', [{ number: 9, state: 'open', title: 'Ingest failed: census-saipe', pull_request: {} }])).toHaveLength(1);
  });

  it('Open GitHub issue reads the alert from the webhook node, not from the Code node item it receives', () => {
    const body: IngestAlertPayload = { source: 'census-saipe', status: 'error', error: 'boom', ingestRunId: 'run-synth-9', at: '2099-01-01T00:00:00.000Z' };
    const open = node('Open GitHub issue').parameters;
    expect(fill(String(open.title), { body, json: {} })).toBe('Ingest failed: census-saipe');
    expect(fill(String(open.body), { body, json: {} })).toBe('Source: census-saipe\nAt: 2099-01-01T00:00:00.000Z\nIngest run: run-synth-9\nError: boom\nDelivered-by: n8n');
  });

  it('the item it passes on keeps its pairing with the webhook item, so later $().item lookups resolve', () => {
    expect(streak('census-saipe', [{}, {}])).toEqual([{ json: {}, pairedItem: { item: 0 } }]);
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

  it("the email node's worst-case retries fit inside 15 minutes", () => {
    // n8n's Send Email node uses nodemailer, whose SMTP connection timeout defaults to 2 minutes; the node has no timeout option.
    const SMTP_CONNECT_TIMEOUT_MS = 2 * 60 * 1000;
    const tries = email.maxTries ?? 1;
    const worst = tries * SMTP_CONNECT_TIMEOUT_MS + (tries - 1) * (email.waitBetweenTries ?? 0);
    expect(worst).toBeLessThan(FIFTEEN_MIN_MS / 2);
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

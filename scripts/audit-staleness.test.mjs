import { readFileSync } from 'fs';
import { describe, it, expect, vi } from 'vitest';
import { spawnSync } from 'child_process';
import { evaluateStaleness, main, FETCH_TIMEOUT_MS } from './audit-staleness.mjs';

function abortOnSignal(signal) {
  return new Promise((_, reject) => {
    if (!signal) return;
    const onAbort = () => reject(signal.reason instanceof Error ? signal.reason : new Error('aborted'));
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

const NOW = Date.parse('2026-10-10T12:00:00.000Z');
const FRESH = '2026-10-10T06:00:00.000Z';

function body(runs) {
  return { total_count: runs.length, workflow_runs: runs };
}
function run(over = {}) {
  return {
    event: 'schedule',
    head_branch: 'main',
    conclusion: 'success',
    status: 'completed',
    created_at: FRESH,
    ...over,
  };
}

describe('evaluateStaleness', () => {
  it('fresh success passes', () => {
    expect(evaluateStaleness(body([run()]), NOW)).toMatchObject({ ok: true });
  });
  it('stale fails', () => {
    expect(evaluateStaleness(body([run({ created_at: '2026-10-08T12:00:00.000Z' })]), NOW).ok).toBe(false);
  });
  it('no runs fails', () => {
    expect(evaluateStaleness(body([]), NOW).ok).toBe(false);
    expect(evaluateStaleness({ total_count: 0, workflow_runs: [] }, NOW).ok).toBe(false);
  });
  it.each([
    [null],
    [undefined],
    [''],
    ['not json'],
    ['{}'],
    [{ message: 'Bad credentials' }],
    [{ documentation_url: 'https://docs.github.com' }],
    [{ workflow_runs: null }],
    [{ workflow_runs: 'x' }],
    [body([run({ created_at: 'not-a-date' })])],
  ])('malformed or error %j fails', (payload) => {
    expect(evaluateStaleness(payload, NOW).ok).toBe(false);
  });
  it('only pull_request, failed, cancelled, or off-main runs fails', () => {
    const json = body([
      run({ event: 'pull_request' }),
      run({ conclusion: 'failure' }),
      run({ conclusion: 'cancelled', status: 'completed' }),
      run({ head_branch: 'feat' }),
      run({ event: 'workflow_dispatch', conclusion: 'failure' }),
    ]);
    expect(evaluateStaleness(json, NOW).ok).toBe(false);
  });
  it('a successful workflow_dispatch on main counts as a fresh audit', () => {
    const json = body([
      run({ event: 'workflow_dispatch' }),
      run({ conclusion: 'failure', created_at: '2026-10-08T12:00:00.000Z' }),
    ]);
    expect(evaluateStaleness(json, NOW)).toMatchObject({ ok: true });
  });
  it('schedule success 27h20m old passes (cron delay, run 38274598973)', () => {
    const now = Date.parse('2026-10-12T16:02:30.000Z');
    const json = body([run({ created_at: '2026-10-11T15:47:30.000Z' })]);
    expect(evaluateStaleness(json, now).ok).toBe(true);
  });
  it('future-dated created_at more than 5 minutes after now fails', () => {
    expect(evaluateStaleness(body([run({ created_at: '2026-10-10T12:06:00.000Z' })]), Date.parse('2026-10-10T12:00:00.000Z')).ok).toBe(false);
  });
  it('old created_at with a fresh updated_at fails', () => {
    expect(evaluateStaleness(body([run({
      created_at: '2026-10-08T12:00:00.000Z',
      updated_at: '2026-10-10T11:55:00.000Z',
    })]), Date.parse('2026-10-10T12:00:00.000Z')).ok).toBe(false);
  });
  it('23h59m59s old created_at passes', () => {
    expect(evaluateStaleness(body([run({ created_at: '2026-10-09T12:00:01.000Z' })]), Date.parse('2026-10-10T12:00:00.000Z')).ok).toBe(true);
  });
  it('exactly 24h old created_at passes inside the cron-delay window', () => {
    expect(evaluateStaleness(body([run({ created_at: '2026-10-09T12:00:00.000Z' })]), Date.parse('2026-10-10T12:00:00.000Z')).ok).toBe(true);
  });
  it('exactly 30h old created_at fails and names how old the last success is', () => {
    const r = evaluateStaleness(body([run({ created_at: '2026-10-09T06:00:00.000Z' })]), Date.parse('2026-10-10T12:00:00.000Z'));
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('stale (last successful schedule run 30h ago)');
  });
});

describe('nightly-audit.yml trigger (#404)', () => {
  const yaml = readFileSync('.github/workflows/nightly-audit.yml', 'utf8');
  it('does not run on pull_request, keeps the nightly schedule, and cancels a superseded run', () => {
    expect(yaml).not.toMatch(/^\s*pull_request:/m);
    expect(yaml).toMatch(/cron:\s*'23 9 \* \* \*'/);
    expect(yaml).toMatch(/workflow_dispatch:/);
    expect(yaml).toMatch(/cancel-in-progress:\s*true/);
  });
});

describe('main fail-closed', () => {
  it.each([
    ['API error', { token: 'x', repo: 'o/r', fetch: async () => { throw new Error('net'); } }],
    ['non-200', { token: 'x', repo: 'o/r', fetch: async () => ({ status: 403, text: async () => '{"message":"no"}' }) }],
    ['malformed JSON', { token: 'x', repo: 'o/r', fetch: async () => ({ status: 200, text: async () => 'not json' }) }],
    ['missing token', { token: '', repo: 'o/r', fetch: async () => ({ status: 200, text: async () => '{"workflow_runs":[]}' }) }],
  ])('%s exits non-zero', async (_name, opts) => {
    expect(await main(opts)).not.toBe(0);
  });
  it('exits 1 when reading the response body throws', async () => {
    const code = await main({
      token: 'x',
      repo: 'o/r',
      fetch: async () => ({ status: 200, text: async () => { throw new Error('read'); } }),
    });
    expect(code).toBe(1);
  });
  it('timeoutMs abort exits 1 within 1s', async () => {
    const t0 = Date.now();
    const code = await main({
      token: 'x',
      repo: 'o/r',
      timeoutMs: 50,
      fetch: (_u, init) => abortOnSignal(init?.signal),
    });
    expect(code).toBe(1);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('main without timeoutMs uses FETCH_TIMEOUT_MS', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    try {
      await main({
        token: 'x',
        repo: 'o/r',
        now: NOW,
        fetch: async () => ({ status: 200, text: async () => JSON.stringify(body([run()])) }),
      });
      expect(spy).toHaveBeenCalledWith(FETCH_TIMEOUT_MS);
    } finally {
      spy.mockRestore();
    }
  });
  it('timeout signal covers body read', async () => {
    const t0 = Date.now();
    const code = await main({
      token: 'x',
      repo: 'o/r',
      timeoutMs: 50,
      fetch: async () => ({
        status: 200,
        text: (signal) => abortOnSignal(signal),
      }),
    });
    expect(code).toBe(1);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('default fetch timeout is under the job timeout-minutes', () => {
    expect(FETCH_TIMEOUT_MS).toBeLessThan(5 * 60 * 1000);
  });
  it('query URL keeps branch=main and status=success and does not lock event to schedule', async () => {
    let url = '';
    const code = await main({
      token: 'x',
      repo: 'o/r',
      now: NOW,
      fetch: async (u) => {
        url = String(u);
        return { status: 200, text: async () => JSON.stringify(body([run({ event: 'workflow_dispatch', created_at: FRESH })])) };
      },
    });
    expect(code).toBe(0);
    expect(url).not.toMatch(/[?&]event=schedule\b/);
    expect(url).toMatch(/[?&]branch=main\b/);
    expect(url).toMatch(/[?&]status=success\b/);
  });
});

describe('entry point', () => {
  it('exits non-zero so the alert fires when the latest success is stale', () => {
    const r = spawnSync(process.execPath, ['scripts/audit-staleness.mjs'], {
      env: { ...process.env, AUDIT_STALENESS_FIXTURE: 'stale' },
      encoding: 'utf8',
      timeout: 10000,
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/stale/i);
  });
});

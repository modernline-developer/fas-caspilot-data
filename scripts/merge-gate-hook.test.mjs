import { describe, expect, it } from 'vitest';
import { check, evaluate, mergeTarget } from './merge-gate-hook.mjs';

const HEAD = '5ee908582411372628b7b9e2c42fdfd23b1a1955';
const green = [
  { name: 'ci', status: 'completed', conclusion: 'success' },
  { name: 'secret-scan', status: 'completed', conclusion: 'success' },
];
const pass = (sha = '5ee9085') => ({ body: `## QA PASS @ ${sha} (engineer self-QA)\n\n| # | Criterion |` });

describe('mergeTarget', () => {
  it('matches the MCP merge tool and gh api merge calls on this repo only', () => {
    expect(mergeTarget({ tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'aimogga', repo: 'fas-caspilot-data', pullNumber: 333 } })).toBe(333);
    expect(mergeTarget({ tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'x', repo: 'y', pullNumber: 1 } })).toBeNull();
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh api -X PUT repos/aimogga/fas-caspilot-data/pulls/12/merge -f merge_method=squash' } })).toBe(12);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh api repos/aimogga/fas-caspilot-data/pulls/12' } })).toBeNull();
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'git push' } })).toBeNull();
  });

  it('gates the modernline-developer repo, including gh pr merge (repo moved 2026-12-03)', () => {
    expect(mergeTarget({ tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'modernline-developer', repo: 'fas-caspilot-data', pullNumber: 4 } })).toBe(4);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh api -X PUT repos/modernline-developer/fas-caspilot-data/pulls/4/merge' } })).toBe(4);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr merge 4 --squash' } })).toBe(4);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr merge --squash -R modernline-developer/fas-caspilot-data #5' } })).toBe(5);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr merge --repo=https://github.com/modernline-developer/fas-caspilot-data 6' } })).toBe(6);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr merge --squash' } })).toBe(0);
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr merge 4 -R someone/other' } })).toBeNull();
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh pr view 4' } })).toBeNull();
  });

  it('gates the renamed repo and its old name, and nothing else', () => {
    for (const repo of ['fas-evidence', 'fas-caspilot-data']) {
      expect(mergeTarget({ tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'aimogga', repo, pullNumber: 7 } }), repo).toBe(7);
      expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: `gh api -X PUT repos/aimogga/${repo}/pulls/7/merge` } }), repo).toBe(7);
    }
    expect(mergeTarget({ tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'aimogga', repo: 'other-repo', pullNumber: 7 } })).toBeNull();
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh api -X PUT repos/aimogga/other-repo/pulls/7/merge' } })).toBeNull();
    expect(mergeTarget({ tool_name: 'Bash', tool_input: { command: 'gh api -X PUT repos/someone/fas-evidence/pulls/7/merge' } })).toBeNull();
  });
});

describe('evaluate (D-013)', () => {
  it('passes with QA PASS at head and green required checks', () => {
    expect(evaluate({ headSha: HEAD, comments: [pass()], checkRuns: green })).toEqual([]);
  });

  it('blocks without a QA verdict, with a stale PASS, or when FAIL is newest', () => {
    expect(evaluate({ headSha: HEAD, comments: [], checkRuns: green })).toEqual(['no "## QA PASS @ <sha>" or "QA VERDICT PASS @ <sha>" comment on the PR']);
    expect(evaluate({ headSha: HEAD, comments: [pass('abc1234')], checkRuns: green })[0]).toContain('QA must re-check the new head');
    expect(evaluate({ headSha: HEAD, comments: [pass(), { body: '## QA FAIL @ 5ee9085' }], checkRuns: green })[0]).toContain('latest QA verdict is FAIL');
  });

  it('accepts the "QA VERDICT PASS|FAIL @ <sha>" form QA posts, at the start of a line only', () => {
    expect(evaluate({ headSha: HEAD, comments: [{ body: 'QA VERDICT PASS @ 5ee9085\n\n- PASS: ci green' }], checkRuns: green })).toEqual([]);
    expect(evaluate({ headSha: HEAD, comments: [pass(), { body: 'QA VERDICT FAIL @ 5ee9085' }], checkRuns: green })[0]).toContain('latest QA verdict is FAIL');
    expect(evaluate({ headSha: HEAD, comments: [{ body: 'The earlier `QA VERDICT PASS @ 5ee9085` wording' }], checkRuns: green })[0]).toContain('no "## QA PASS @ <sha>"');
  });

  it('blocks on any other QA VERDICT word after a PASS, such as INCONCLUSIVE', () => {
    expect(evaluate({ headSha: HEAD, comments: [pass(), { body: 'QA VERDICT INCONCLUSIVE @ 5ee9085\n\npreview down' }], checkRuns: green })[0]).toBe('latest QA verdict is INCONCLUSIVE @ 5ee9085');
    expect(evaluate({ headSha: HEAD, comments: [{ body: 'QA VERDICT INCONCLUSIVE @ 5ee9085' }, { body: 'QA VERDICT PASS @ 5ee9085' }], checkRuns: green })).toEqual([]);
    expect(evaluate({ headSha: HEAD, comments: [pass(), { body: '## QA requested @ 5ee9085' }, { body: '## QA re-requested @ 5ee9085' }], checkRuns: green })).toEqual([]);
  });

  it('blocks when a required check is missing, pending or red, or any other check failed', () => {
    expect(evaluate({ headSha: HEAD, comments: [pass()], checkRuns: green.slice(0, 1) })).toEqual(['required check "secret-scan" has not run on 5ee9085']);
    expect(evaluate({ headSha: HEAD, comments: [pass()], checkRuns: [green[0], { name: 'secret-scan', status: 'in_progress', conclusion: null }] })).toHaveLength(1);
    expect(evaluate({ headSha: HEAD, comments: [pass()], checkRuns: [...green, { name: 'Vercel', status: 'completed', conclusion: 'failure' }] })).toEqual(['check "Vercel" concluded failure']);
  });
});

describe('check', () => {
  it('reads the PR head, comments and check runs through the api', () => {
    const api = (path) => {
      if (path.endsWith('/pulls/333')) return [{ head: { sha: HEAD } }];
      if (path.includes('/comments')) return [[pass()]];
      return [{ check_runs: green }];
    };
    expect(check(333, api)).toEqual([]);
  });
});

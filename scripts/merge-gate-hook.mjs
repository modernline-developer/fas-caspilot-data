#!/usr/bin/env node
// Claude Code PreToolUse hook (D-013): blocks a PR merge unless QA posted PASS at the PR's current head sha and CI is green there.
// Matches mcp__github__merge_pull_request, `gh api ... pulls/<n>/merge` and `gh pr merge <n>` (this repo by cwd or -R/--repo). Fails closed: if GitHub can't be read, the merge is blocked.
// Input: hook JSON on stdin ({tool_name, tool_input}). Exit 2 = block (stderr goes back to the model).
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Moved from aimogga to modernline-developer on 2026-12-03 (the aimogga account was lost).
export const REPO = 'modernline-developer/fas-caspilot-data';
// Earlier names: still gated, so a merge named that way is blocked rather than let through.
export const LEGACY_REPOS = ['aimogga/fas-evidence', 'aimogga/fas-caspilot-data'];
const GATED = new Set([REPO, ...LEGACY_REPOS]);
export const REQUIRED_CHECKS = ['ci', 'secret-scan'];
const OK = new Set(['success', 'neutral', 'skipped']);
// Accepts `## QA PASS|FAIL @ <sha>` and QA's `QA VERDICT <WORD> @ <sha>` (D-053); any VERDICT word but PASS blocks
// (e.g. INCONCLUSIVE). The verdict must start a line.
const VERDICT = /^(?:##\s*QA (PASS|FAIL)|QA VERDICT ([A-Z]+))\s*@\s*([0-9a-f]{7,40})\b/im;

// Returns the PR number the tool call would merge, or null when the call is not a merge.
export function mergeTarget(input) {
  const { tool_name: tool, tool_input: args = {} } = input;
  if (tool === 'mcp__github__merge_pull_request') {
    const name = `${args.owner}/${args.repo}`;
    return GATED.has(name) ? Number(args.pullNumber) : null;
  }
  if (tool === 'Bash') {
    const m = /\bgh\s+api\b.*\brepos\/([\w.-]+\/[\w.-]+)\/pulls\/(\d+)\/merge\b/.exec(args.command ?? '');
    if (m) return GATED.has(m[1]) ? Number(m[2]) : null;
    const cmd = args.command ?? '';
    const pr = /\bgh\s+pr\s+merge\b(.*)/.exec(cmd);
    if (!pr) return null;
    const repo = /(?:-R|--repo)[=\s]+(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)/.exec(pr[1])?.[1];
    if (repo && !GATED.has(repo)) return null;
    const n = /(?:^|\s)#?(\d+)(?=\s|$)/.exec(pr[1].replace(/(?:-R|--repo)[=\s]+\S+/, ''));
    // No number means gh merges the current branch's PR; block it so the gate never sees an unknown PR.
    return n ? Number(n[1]) : 0;
  }
  return null;
}

// Pure verdict: the newest QA comment must be PASS at the head sha, and every required check must have passed at the head.
export function evaluate({ headSha, comments, checkRuns }) {
  const problems = [];
  const verdicts = comments.map((c) => VERDICT.exec(c.body ?? '')).filter(Boolean).map((m) => ({ word: (m[1] ?? m[2]).toUpperCase(), sha: m[3] }));
  const last = verdicts.at(-1);
  if (!last) problems.push('no "## QA PASS @ <sha>" or "QA VERDICT PASS @ <sha>" comment on the PR');
  else if (last.word !== 'PASS') problems.push(`latest QA verdict is ${last.word} @ ${last.sha}`);
  else if (!headSha.startsWith(last.sha.toLowerCase())) problems.push(`QA PASS is @ ${last.sha}, but the head is ${headSha.slice(0, 7)}; QA must re-check the new head`);
  for (const name of REQUIRED_CHECKS) {
    const runs = checkRuns.filter((r) => r.name === name);
    if (!runs.length) problems.push(`required check "${name}" has not run on ${headSha.slice(0, 7)}`);
    else if (!runs.every((r) => r.status === 'completed' && OK.has(r.conclusion))) problems.push(`required check "${name}" is not green on ${headSha.slice(0, 7)}`);
  }
  for (const r of checkRuns) {
    if (r.status === 'completed' && !OK.has(r.conclusion) && !REQUIRED_CHECKS.includes(r.name)) problems.push(`check "${r.name}" concluded ${r.conclusion}`);
  }
  return problems;
}

function gh(path) {
  const r = spawnSync('gh', ['api', '--paginate', '--slurp', path], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`gh api ${path} failed: ${(r.stderr || r.stdout).trim()}`);
  return JSON.parse(r.stdout);
}

export function check(pr, api = gh) {
  const [head] = api(`repos/${REPO}/pulls/${pr}`);
  const headSha = head.head.sha;
  const comments = api(`repos/${REPO}/issues/${pr}/comments?per_page=100`).flat();
  const checkRuns = api(`repos/${REPO}/commits/${headSha}/check-runs?per_page=100`).flatMap((p) => p.check_runs);
  return evaluate({ headSha, comments, checkRuns });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { raw += chunk; });
  process.stdin.on('end', () => {
    let pr;
    try {
      pr = mergeTarget(JSON.parse(raw));
    } catch {
      process.exit(0);
    }
    if (pr === null) process.exit(0);
    let problems;
    try {
      problems = pr ? check(pr) : ['`gh pr merge` without a PR number: name the PR so the gate can check its QA verdict and CI'];
    } catch (e) {
      problems = [`could not verify the gate (${e.message})`];
    }
    if (!problems.length) process.exit(0);
    process.stderr.write(`merge-gate blocked the merge of PR ${pr ? `#${pr}` : "(no number given)"}:\n${problems.map((p) => `- ${p}`).join('\n')}\n`);
    process.exit(2);
  });
}

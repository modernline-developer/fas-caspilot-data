import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import {
  worst,
  generateReport,
  matchSecretLine,
  checkProgressLog,
  changedFiles,
  readProgressLog,
  parseAgentsCommands,
  parseAudit,
  checkBuild,
  checkSecretScan,
  checkSecretScanTree,
  scanFileContents,
  secretsOnlyExit,
  localServiceRoleJwts,
  checkDocRefs,
  auditExitCode,
  writeAndPrintReport,
  checkDeps,
  main,
  runPnpmAudit,
  supabaseRest,
  evalFreshness,
  evalSanity,
  checkData, evalGrants, evalRls, checkGrantsAndRls, pingGrantsGovKey, checkMainCi, checkDeploys,
  classifyProbe, unmatchedAlertIssues, checkIngestAlerts, N8N_MARKER, staleAlertActions, checkStaleAlerts, checkSuppression, evalSuppression,
  evalAgentsCommands, findingKey, plannedIssues, canClear, syncAuditIssues, evalRuntime, RUNTIME_LIMIT_MS,
  readOpenRouterSpend, checkCostCaps, checkAdvisors, evalAdvisors, FAS_DEV_REF, testEnv, API_KEYS, SERVICE_CREDENTIALS,
} from './nightly-audit.mjs';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Unit tests never use real credentials: blank every audit key, so a developer shell with e.g. OPENROUTER_API_KEY exported (as the
// cloud environment now has) can't turn an unstubbed check into a live call. Same set testEnv() strips inside the audit job.
beforeEach(() => { for (const k of [...API_KEYS, ...SERVICE_CREDENTIALS]) vi.stubEnv(k, ''); });
afterEach(() => { vi.unstubAllEnvs(); });
// Every main() call stubs the suppression suite, so a test run with Supabase env set (the audit job) never builds packets against a database.
const SUP_OK = async () => ({status: 'GREEN', findings: [], details: []});
const GHSA_IG = {id: 'GHSA-vfj7-8cjw-p6xm', package: 'braces', reason: 'CVE-2026-93687; dev-only lint toolchain transitive dep, no patched release', reviewer: 'QA bot', expires: '2026-11-08', severity: 'high'};
const STALE_IG = {...GHSA_IG, id: 'GHSA-aaaa-bbbb-cccc', package: 'nope'};
const BRACES_JSON = JSON.stringify({advisories: {'1240992': {severity: 'high', module_name: 'braces', cves: ['CVE-2026-93687'], github_advisory_id: 'GHSA-vfj7-8cjw-p6xm'}}, metadata: {vulnerabilities: {critical: 0, high: 1, moderate: 0, low: 0}}});
describe('worst', () => {
  it('ranks RED > YELLOW > GREEN > SKIPPED', () => {
    expect(worst('GREEN', 'RED')).toBe('RED');
    expect(worst('GREEN', 'YELLOW')).toBe('YELLOW');
    expect(worst('SKIPPED', 'GREEN')).toBe('GREEN');
  });
});
describe('generateReport', () => {
  it('prints no heading for an empty list (no bare "Not Yet Implemented:" or "Findings:")', () => {
    const md = generateReport({date: '2026-10-19', overall: 'GREEN', checks: {buildHealth: {status: 'GREEN', impl: ['Lint'], todo: [], findings: [], details: ['lint passed']}}});
    expect(md).not.toContain('Not Yet Implemented');
    expect(md).not.toContain('**Findings:**');
    expect(md).toContain('**Implemented:** Lint');
    expect(md).toContain('**Details:** \n- lint passed');
  });
  it('includes template lines', () => {
    const md = generateReport({date: '2026-10-08', overall: 'GREEN', checks: {}});
    ['Overall:', 'Critical:', 'High:', 'Medium:', 'Ignored:', 'Stale:', 'Data freshness:', 'Spend:', 'Doc-drift PR:'].forEach(k => expect(md).toContain(k));
  });
  it('maps privacy RED to Critical', () => {
    const md = generateReport({date: '2026-10-08', overall: 'RED', checks: {privacy: {status: 'RED', findings: ['Secret'], details: []}, other: {status: 'RED', findings: ['Issue'], details: []}}});
    expect(md).toContain('Critical: [privacy] Secret');
    expect(md).toContain('High: [other] Issue');
  });
  it('lists ignored and stale with literal report text', () => {
    const md = generateReport({date: '2026-10-09', overall: 'YELLOW', checks: {}, ignored: [GHSA_IG], stale: [STALE_IG]});
    expect(md).toContain('Ignored: GHSA-vfj7-8cjw-p6xm (braces, high): CVE-2026-93687; dev-only lint toolchain transitive dep, no patched release, reviewer QA bot, re-review by 2026-11-08');
    expect(md).toContain('Stale: GHSA-aaaa-bbbb-cccc (nope, high): CVE-2026-93687; dev-only lint toolchain transitive dep, no patched release, reviewer QA bot, re-review by 2026-11-08');
  });
});
describe('auditExitCode', () => {
  it.each([
    [{overall: 'RED', checks: {buildHealth: {status: 'RED', findings: ['x']}}}, false],
    [{overall: 'YELLOW', checks: {privacy: {status: 'RED', findings: ['Secret']}}}, false],
    [{overall: 'GREEN', checks: {}}, true],
    [{overall: 'YELLOW', checks: {harnessIntegrity: {status: 'YELLOW', findings: ['x']}}}, true],
  ])('exit zero? %j', (res, zero) => expect(auditExitCode(res) === 0).toBe(zero));
});
describe('writeAndPrintReport', () => {
  it('prints the full markdown report', () => {
    const logs = [], files = {};
    const res = {date: '2026-10-09', overall: 'RED', checks: {buildHealth: {status: 'RED', findings: ['0 critical, 1 high'], details: []}}};
    const {md, exitCode} = writeAndPrintReport(res, {mkdirSync() {}, writeFileSync(p, c) { files[p] = c; }, log: s => logs.push(s)});
    expect(exitCode).not.toBe(0);
    expect(logs.join('\n')).toBe(md);
    expect(md).toContain('# Nightly Audit — 2026-10-09');
    expect(md).toContain('Overall: RED');
    expect(files['harness/audits/2026-10-09.md']).toBe(md);
  });
});
function gh(p) { return p + '_' + 'A'.repeat(36); }
function pat() { return ['github', 'pat', 'A'.repeat(22), 'B'.repeat(59)].join('_'); }
function sb() { return 'sb' + '_secret_' + 'x'.repeat(24); }
function srJwt() {
  const h = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
  const p = Buffer.from('{"role":"service_role","iss":"plant"}').toString('base64url');
  return h + '.' + p + '.sig';
}
function akia() { return 'AKIA' + '0123456789ABCDEF'; }
describe('matchSecretLine', () => {
  it('ignores env(...) placeholders', () => expect(matchSecretLine('+ api_key = "env(API_KEY)"')).toBe(false));
  it('flags fake secrets and PEM keys', () => {
    expect(matchSecretLine('+ ' + 'api' + '_key = "' + 'supersecret12345' + '"')).toBe(true);
    expect(matchSecretLine('+ ' + '-----BEGIN ' + 'RSA PRIVATE' + ' KEY-----')).toBe(true);
    expect(matchSecretLine('+ ' + '-----BEGIN ' + 'EC PRIVATE' + ' KEY-----')).toBe(true);
    expect(matchSecretLine('+ ' + '-----BEGIN ' + 'OPENSSH PRIVATE' + ' KEY-----')).toBe(true);
    expect(matchSecretLine('+ -----' + 'BEGIN PRIVATE KEY-----')).toBe(true);
    expect(matchSecretLine('+ -----' + 'BEGIN ENCRYPTED PRIVATE KEY-----')).toBe(true);
  });
  it.each([
    ['ghp', () => gh('ghp')],
    ['gho', () => gh('gho')],
    ['ghu', () => gh('ghu')],
    ['ghs', () => gh('ghs')],
    ['ghr', () => gh('ghr')],
    ['github_pat', pat],
    ['sb_secret', sb],
    ['service_role jwt bare', srJwt],
    ['service_role jwt quoted', () => '"' + srJwt() + '"'],
    ['SUPABASE_SERVICE_ROLE_KEY', () => 'SUPABASE_SERVICE_ROLE_KEY=' + srJwt()],
    ['postgres url', () => 'postgres://u:' + 'p@' + 'evil.test/db'],
    ['postgresql url', () => 'postgresql://u:' + 'p@' + 'evil.test/db'],
    ['AKIA with example', () => 'example cred ' + akia()],
    ['AWS_SECRET_ACCESS_KEY', () => 'AWS_SECRET_ACCESS_KEY=' + 'A'.repeat(40)],
  ])('flags planted %s', (_n, make) => {
    expect(matchSecretLine(make())).toBe(true);
    expect(scanFileContents({'lock.yaml': make()}).status).toBe('RED');
  });
  it('exempts local supabase defaults by exact value', () => {
    expect(matchSecretLine('postgresql://postgres:postgres@127.0.0.1:54322/postgres')).toBe(false);
    expect(matchSecretLine('postgresql://postgres:postgres@localhost:54322/postgres')).toBe(false);
    for (const j of localServiceRoleJwts()) {
      expect(matchSecretLine(j)).toBe(false);
      expect(matchSecretLine('SUPABASE_SERVICE_ROLE_KEY=' + j)).toBe(false);
    }
  });
  it('allows listed placeholders only', () => {
    expect(matchSecretLine('api_key = "your_api_key_here"')).toBe(false);
    expect(matchSecretLine('api_key = "' + 'supersecret12345' + '"')).toBe(true);
  });
});
describe('checkProgressLog', () => {
  it('finds documented PRs and flags missing', () => {
    expect(checkProgressLog(['Fix (#3)', 'Merge pull request #4 from'], 'PR #3\nPR #4')).toEqual({found: ['3', '4'], missing: []});
    expect(checkProgressLog(['Add (#5)'], 'PR #3')).toEqual({found: [], missing: ['5']});
  });
  it('D-041: a PR whose merge commit adds a harness/progress/*.md entry, or updates progress.md (before D-041), is documented without naming the PR', () => {
    const commits = [
      {subject: 'F-303b: aggregate totals (#315)', changed: ['lib/dashboard/aggregates.ts', 'harness/progress/2026-10-17T0742Z-f504d-fit-bands.md']},
      {subject: 'DS-21a: sidebar (#289)', changed: ['components/x.tsx', 'harness/progress.md']},
      {subject: 'Tooling fix (#320)', changed: ['scripts/x.mjs', 'harness/progress/sub/deep.md', 'docs/harness/progress.md']},
      {subject: 'Old style (#3)', changed: []},
    ];
    expect(checkProgressLog(commits, 'PR #3 legacy entry')).toEqual({found: ['315', '289', '3'], missing: ['320']});
  });
  it('changedFiles lists what a commit adds or modifies against its first parent, and is empty when git fails', () => {
    const seen = [];
    expect(changedFiles('abc', (cmd) => { seen.push(cmd); return 'harness/progress/a.md\nlib/x.ts\n'; })).toEqual(['harness/progress/a.md', 'lib/x.ts']);
    expect(seen).toEqual(['git diff --name-only --diff-filter=AM abc^1 abc']);
    expect(changedFiles('abc', () => { throw new Error('no parent'); })).toEqual([]);
  });
});
describe('readProgressLog (D-041)', () => {
  it('joins the frozen progress.md with each entry file in filename order', () => {
    const files = {'harness/progress.md': 'PR #1', 'd/2026-10-16T0400Z-b.md': 'PR #3', 'd/2026-10-16T0358Z-a.md': 'PR #2'};
    const log = readProgressLog('d', (p) => p === 'd' || p in files, (p) => files[p], () => ['2026-10-16T0400Z-b.md', 'x.txt', '2026-10-16T0358Z-a.md']);
    expect(log).toBe('PR #1\nPR #2\nPR #3');
    expect(checkProgressLog(['Add (#3)'], log).missing).toEqual([]);
  });
});
describe('parseAgentsCommands', () => {
  it('parses pnpm scripts, skips builtins and non-pnpm', () => {
    expect(parseAgentsCommands(`## Commands\n> Phase 1 finalizes these.\n\`\`\`\npnpm install\npnpm dev\npnpm lint\npnpm typecheck\npnpm test\npnpm test:db\npnpm test:e2e\npnpm seed:synthetic\nsupabase start\n\`\`\``))
      .toEqual(['dev', 'lint', 'typecheck', 'test', 'test:db', 'test:e2e', 'seed:synthetic']);
  });
  it('returns empty when no fence', () => expect(parseAgentsCommands('## Commands\nNo code')).toEqual([]));
  it('stops at next heading', () => expect(parseAgentsCommands('## Commands\ntext\n## Other\n```\npnpm dev\n```')).toEqual([]));
});
function expectFailClosed(out) {
  const r = parseAudit(out);
  expect(r.status).toBe('RED');
  expect(auditExitCode({overall: r.status, checks: {buildHealth: {status: r.status, findings: [r.finding]}}})).not.toBe(0);
}
describe('parseAudit', () => {
  it.each(['', 'not json', '{}'])('RED could not run %j', s => expect(parseAudit(s)).toMatchObject({status: 'RED', finding: 'audit could not run'}));
  it('returns RED on high', () => expect(parseAudit('{"metadata":{"vulnerabilities":{"high":1}}}')).toMatchObject({status: 'RED', finding: '0 critical, 1 high'}));
  it('returns GREEN on no high/critical', () => expect(parseAudit('{"metadata":{"vulnerabilities":{"low":2}}}')).toMatchObject({status: 'GREEN', finding: 'No high/critical (2 low)'}));
  it.each([
    '{"advisories":{}}', '[]', '{"advisories":[],"metadata":{"vulnerabilities":{"high":1}}}',
    '{"advisories":{},"metadata":{}}', '{"advisories":{},"metadata":{"vulnerabilities":{"critical":3,"high":2}}}',
    '{"advisories":{},"metadata":{"vulnerabilities":{"moderate":2}}}',
    '{"advisories":[],"metadata":{"vulnerabilities":{"critical":0,"high":0,"moderate":0,"low":0}}}',
  ])('fail-closed %s', expectFailClosed);
  it.each([
    '{"advisories":{"1":{"severity":"severe","module_name":"x"}},"metadata":{"vulnerabilities":{"low":1}}}',
    '{"advisories":{"1":{"module_name":"x"}},"metadata":{"vulnerabilities":{"low":1}}}',
  ])('unknown severity is an error not low %s', out => expect(parseAudit(out)).toMatchObject({status: 'RED', finding: 'unknown severity'}));
  it('unexpired ignore is GREEN and listed', () => {
    const r = parseAudit(BRACES_JSON, {ignores: [GHSA_IG], today: '2026-10-09'});
    expect(r.status).toBe('GREEN');
    expect(r.ignored[0]).toMatchObject({id: 'GHSA-vfj7-8cjw-p6xm', package: 'braces', severity: 'high', reviewer: 'QA bot', expires: '2026-11-08'});
  });
  it('expired ignore is RED', () => {
    expect(parseAudit(BRACES_JSON, {ignores: [GHSA_IG], today: '2026-11-09'})).toMatchObject({status: 'RED', finding: '0 critical, 1 high', ignored: []});
  });
  it.each([
    [{expires: undefined}, 'expiry missing'], [{expires: 'never'}, 'never'], [{expires: '2026/11/08'}, 'slash date'],
    [{expires: 20261108}, 'numeric expires'], [{reviewer: undefined}, 'missing reviewer'], [{reason: undefined}, 'missing reason'],
    [{package: undefined}, 'missing package'], [{id: ''}, 'empty id'],
    [{reviewer: '   '}, 'whitespace reviewer'], [{expires: '2026-02-30'}, 'Feb 30'],
    [{id: 'CVE-2026-93687'}, 'CVE id'], [{expires: '2027-01-08'}, 'over 90 days'],
  ])('invalid ignore %s is RED', (over) => {
    const r = parseAudit(BRACES_JSON, {ignores: [{...GHSA_IG, ...over}], today: '2026-10-09'});
    expect(r.status).toBe('RED');
    expect(r.finding).toMatch(/^invalid ignore/);
  });
  it('ignore requires GHSA id and package match', () => {
    expect(parseAudit(BRACES_JSON, {ignores: [{...GHSA_IG, package: 'left-pad'}], today: '2026-10-09'})).toMatchObject({status: 'RED', finding: '0 critical, 1 high', ignored: []});
  });
  it('severity upgrade is RED and downgrade is not silent GREEN', () => {
    expect(parseAudit(BRACES_JSON, {ignores: [{...GHSA_IG, severity: 'moderate'}], today: '2026-10-09'})).toMatchObject({status: 'RED', ignored: []});
    const down = JSON.stringify({advisories: {'1': {severity: 'moderate', module_name: 'braces', github_advisory_id: GHSA_IG.id}}, metadata: {vulnerabilities: {moderate: 1}}});
    const r = parseAudit(down, {ignores: [GHSA_IG], today: '2026-10-09'});
    expect(r.status).toBe('YELLOW');
    expect(r.ignored).toEqual([]);
  });
  it('reports stale ignores as YELLOW', () => {
    const r = parseAudit(BRACES_JSON, {ignores: [GHSA_IG, STALE_IG], today: '2026-10-09'});
    expect(r.status).toBe('YELLOW');
    expect(r.stale.map(s => s.id)).toContain('GHSA-aaaa-bbbb-cccc');
  });
  it.each([[{...GHSA_IG, expires: '2026-11-09'}], [{...GHSA_IG, package: 'left-pad'}]])('duplicate GHSA is RED %j', extra => {
    expect(parseAudit(BRACES_JSON, {ignores: [GHSA_IG, extra], today: '2026-10-09'}).status).toBe('RED');
  });
  it.each([undefined, null, ''])('missing github_advisory_id %j is counted not ignored', gid => {
    const a = {severity: 'high', module_name: 'braces'};
    if (gid !== undefined) a.github_advisory_id = gid;
    expect(parseAudit(JSON.stringify({advisories: {1: a}, metadata: {vulnerabilities: {high: 1}}}), {ignores: [GHSA_IG], today: '2026-10-09'})).toMatchObject({status: 'RED', ignored: [], finding: '0 critical, 1 high'});
  });
  it('second braces GHSA is counted', () => {
    const r = parseAudit(JSON.stringify({advisories: {a: {severity: 'high', module_name: 'braces', github_advisory_id: GHSA_IG.id}, b: {severity: 'high', module_name: 'braces', github_advisory_id: 'GHSA-xxxx-yyyy-zzzz'}}, metadata: {vulnerabilities: {high: 2}}}),
      {ignores: [GHSA_IG], today: '2026-10-09'});
    expect(r).toMatchObject({status: 'RED', finding: '0 critical, 1 high'});
    expect(r.ignored).toHaveLength(1);
  });
  it('reports moderate and stale together', () => {
    const r = parseAudit(JSON.stringify({advisories: {1: {severity: 'moderate', module_name: 'x', github_advisory_id: 'GHSA-xxxx-yyyy-zzzz'}}, metadata: {vulnerabilities: {moderate: 1}}}), {ignores: [STALE_IG], today: '2026-10-09'});
    expect(r.status).toBe('YELLOW');
    expect(r.finding).toMatch(/moderate/);
    expect(r.finding).toMatch(/stale/);
  });
});
describe('checkSecretScan', () => {
  it('returns RED on git missing', () => {
    const failGit = () => { throw new Error('Command failed: git log'); };
    expect(checkSecretScan(failGit)).toEqual({status: 'RED', findings: ['secret scan could not run'], details: []});
  });
});
describe('checkSecretScanTree', () => {
  const planted = 'api_key = "' + 'supersecret12345' + '"';
  it('fails on a planted secret', () => {
    const r = checkSecretScanTree({listFiles: () => ['app/config.ts'], readFile: () => planted});
    expect(r.status).toBe('RED');
    expect(r.findings[0]).toMatch(/secret/);
    expect(secretsOnlyExit(r)).not.toBe(0);
  });
  it('scanFileContents flags a planted secret fixture', () => {
    expect(scanFileContents({'cfg.ts': planted}).status).toBe('RED');
    expect(secretsOnlyExit(scanFileContents({'cfg.ts': planted}))).toBe(1);
  });
  it('scans lock.* paths', () => {
    expect(scanFileContents({'pnpm-lock.yaml': gh('ghp')}).status).toBe('RED');
  });
  it('passes a clean tree', () => {
    const r = checkSecretScanTree({listFiles: () => ['app/ok.ts'], readFile: () => 'export const x = 1;'});
    expect(r.status).toBe('GREEN');
    expect(secretsOnlyExit(r)).toBe(0);
  });
  it('cannot-run is RED', () => {
    expect(checkSecretScanTree({listFiles: () => { throw new Error('no git'); }})).toEqual({
      status: 'RED', findings: ['secret scan could not run'], details: [],
    });
  });
  // Same full-tree scan as the pr-gate CLI test: the vitest timeout matches the spawn budget, not the 5 s default.
  it('CLI --secrets-only exits 0 on this repo', () => {
    const r = spawnSync(process.execPath, ['scripts/nightly-audit.mjs', '--secrets-only'], {encoding: 'utf8', timeout: 15000});
    expect(r.status).toBe(0);
  }, 15000);
});
describe('checkDeps', () => {
  it.each([
    [() => { throw new Error('crash'); }],
    [() => { throw new Error('getaddrinfo ENOTFOUND registry.npmjs.org'); }],
    [() => 'not json'],
    [() => '{}'],
  ])('scanner fault is RED', run => expect(checkDeps({run, ignores: []}).status).toBe('RED'));
  it('pnpm runner propagates scanner errors', () => {
    const boom = () => { throw Object.assign(new Error('crash'), {stdout: ''}); };
    expect(() => runPnpmAudit(boom)).toThrow();
    expect(checkDeps({run: () => runPnpmAudit(boom)}).status).toBe('RED');
  });
  it('passes pnpm audit timeout', () => {
    let opts;
    runPnpmAudit((_c, o) => { opts = o; return '{}'; });
    expect(opts.timeout).toBe(90000);
  });
});
const greenStub = () => ({status: 'GREEN', findings: [], details: [], ignored: []});
describe('main', () => {
  it("returns non-zero when a check is RED", async () => {
    const code = await main({
      secretScan: greenStub, build: greenStub,
      deps: () => ({status: 'RED', findings: ['0 critical, 1 high'], details: [], ignored: []}),
      harness: greenStub, emit: (res) => ({path: 'x', md: '', exitCode: auditExitCode(res)}), log: () => {}, suppression: SUP_OK,
    });
    expect(code).not.toBe(0);
  });
  it("returns 0 when checks are GREEN", async () => {
    const code = await main({
      secretScan: greenStub, build: greenStub, deps: greenStub, harness: greenStub,
      emit: (res) => ({path: 'x', md: '', exitCode: auditExitCode(res)}), log: () => {}, suppression: SUP_OK,
    });
    expect(code).toBe(0);
  });
  it('main passes ignored and stale into the report', async () => {
    let md = '';
    await main({
      secretScan: greenStub, build: greenStub, harness: greenStub,
      deps: () => ({status: 'YELLOW', findings: ['stale'], details: [], ignored: [GHSA_IG], stale: [STALE_IG]}),
      emit: (res) => ({path: 'x', md: md = generateReport(res), exitCode: 0}), log: () => {}, suppression: SUP_OK,
    });
    expect(md).toContain('Ignored: GHSA-vfj7-8cjw-p6xm (braces, high):');
    expect(md).toContain('Stale: GHSA-aaaa-bbbb-cccc (nope, high):');
  });
  // The spawned audit runs alongside the rest of the suite (and inside the audit's own `pnpm test`), so the vitest timeout matches the spawn budget (#334).
  it('CLI entry exits non-zero for RED fixture', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'nightly-audit-red-'));
    const repoAudits = join(process.cwd(), 'harness', 'audits');
    const before = existsSync(repoAudits) ? readdirSync(repoAudits) : [];
    const r = spawnSync(process.execPath, [join(process.cwd(), 'scripts/nightly-audit.mjs')], {
      cwd,
      env: {...process.env, NIGHTLY_AUDIT_FIXTURE: 'red'},
      encoding: 'utf8',
      timeout: 15000,
    });
    const after = existsSync(repoAudits) ? readdirSync(repoAudits) : [];
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain('Overall: RED');
    expect(after).toEqual(before);
    expect(readdirSync(join(cwd, 'harness', 'audits')).some((name) => name.endsWith('.md'))).toBe(true);
  }, 15000);
});
describe('checkDocRefs', () => {
  it('returns nothing to check on 0 refs', () => {
    expect(checkDocRefs(() => ['a.md'], () => 'no links', () => true)).toEqual({status: null, detail: 'Doc refs: nothing to check (0 refs in 1 doc(s))'});
  });
  it('returns detail on N refs with none broken', () => {
    expect(checkDocRefs(() => ['a.md'], () => '[link](b.md)', (p) => p.endsWith('b.md'))).toEqual({status: null, detail: 'Checked 1 ref(s) in 1 doc(s), none broken'});
  });
  it('returns YELLOW on broken ref', () => {
    expect(checkDocRefs(() => ['a.md'], () => '[link](missing.md)', () => false).status).toBe('YELLOW');
  });
  it('returns YELLOW on listing failure', () => {
    expect(checkDocRefs(() => { throw new Error('ENOENT'); }, () => '', () => true)).toEqual({status: 'YELLOW', finding: 'Doc refs: could not run (ENOENT)'});
  });
});

describe('data checks (synthetic)', () => {
  const now = new Date('2099-06-15T09:00:00Z');
  const hoursAgo = (h) => new Date(now - h * 3600000).toISOString();
  const src = (o) => ({id: 's1', name: 'synthetic-src', cadence: 'annual', status: 'active', last_success_at: hoursAgo(5), ...o});
  const counties = (n, vintage, value = 1) => Array.from({length: n}, (_, i) => ({source_id: 's1', indicator_code: 'x', vintage, geo_fips: `49${String(i * 2 + 1).padStart(3, '0')}`, value}));

  it('freshness: GREEN when recent, YELLOW on one failure or stale, RED on two nights', () => {
    expect(evalFreshness([src()], [], now).status).toBe('GREEN');
    expect(evalFreshness([src({last_success_at: null})], [], now).findings).toEqual(['synthetic-src: no success within annual cadence']);
    const fail = (h) => ({source_id: 's1', status: 'error', started_at: hoursAgo(h)});
    expect(evalFreshness([src()], [fail(3)], now)).toMatchObject({status: 'YELLOW', findings: ['synthetic-src: failed in the last 24h']});
    expect(evalFreshness([src()], [fail(3), fail(27)], now).status).toBe('RED');
    expect(evalFreshness([src({status: 'paused', last_success_at: null})], [], now).status).toBe('GREEN');
  });

  it('freshness (#386): an "on request" source is never stale by the calendar, but its failed requests still count', () => {
    const req = src({cadence: 'on request', last_success_at: null});
    expect(evalFreshness([req], [], now)).toMatchObject({status: 'GREEN', findings: [], details: ['synthetic-src: last success never']});
    const fail = (h) => ({source_id: 's1', status: 'error', started_at: hoursAgo(h)});
    expect(evalFreshness([req], [fail(3)], now)).toMatchObject({status: 'YELLOW', findings: ['synthetic-src: failed in the last 24h']});
    expect(evalFreshness([req], [fail(3), fail(27)], now).status).toBe('RED');
  });

  it('sanity: flags missing counties, ±20% row swings and null spikes', () => {
    expect(evalSanity([...counties(29, '2098'), ...counties(29, '2099')], {s1: 'syn'}).status).toBe('GREEN');
    expect(evalSanity(counties(28, '2099'), {s1: 'syn'}).findings).toEqual(['syn/x 2099: 28/29 counties']);
    const swing = evalSanity([...counties(29, '2098'), ...counties(29, '2098').map(r => ({...r, indicator_code: 'x'})), ...counties(29, '2099')], {s1: 'syn'});
    expect(swing.findings).toContain('syn/x 2099: 29 rows vs 58 in 2098');
    expect(evalSanity([...counties(29, '2098'), ...counties(29, '2099', null)], {s1: 'syn'}).findings).toEqual(['syn/x 2099: null spike']);
  });

  it('checkData skips without env and reports query errors as YELLOW', async () => {
    expect(supabaseRest({})).toBeNull();
    expect((await checkData(null)).freshness.status).toBe('SKIPPED');
    const down = supabaseRest({SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'placeholder'}, async () => new Response('', {status: 503}));
    expect((await checkData(down, now)).sanity.findings[0]).toMatch(/HTTP 503/);
  });

  it('checkData queries source_registry, ingest_run and public_indicator', async () => {
    const tables = {source_registry: [src()], ingest_run: [], public_indicator: counties(29, '2099')};
    const paths = [];
    const rest = supabaseRest({SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'placeholder'}, async (url) => {
      const p = String(url).split('/rest/v1/')[1];
      paths.push(p.split('?')[0]);
      return Response.json(tables[p.split('?')[0]]);
    });
    const {freshness, sanity} = await checkData(rest, now);
    expect(paths.sort()).toEqual(['ingest_run', 'public_indicator', 'source_registry']);
    expect(freshness.status).toBe('GREEN');
    expect(sanity.details).toEqual(['synthetic-src/x: latest vintage 2099, 29 rows']);
  });

  it('main folds data checks into overall and the report', async () => {
    const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});
    let report;
    const data = async () => ({freshness: {status: 'YELLOW', findings: ['syn: stale'], details: ['syn: last success never']}, sanity: ok()});
    await main({secretScan: ok, build: ok, deps: ok, harness: ok, data, log: () => {}, suppression: SUP_OK, emit: (res) => { report = generateReport(res); return {path: 'x', exitCode: 0}; }});
    expect(report).toContain('Overall: YELLOW');
    expect(report).toContain('Data freshness: syn: last success never');
  });
});

describe('grants, RLS and main CI checks (synthetic)', () => {
  const now = new Date('2099-06-15T09:00:00Z');
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const g = {id: 'g1', name: 'grants-gov', last_success_at: null};
  const pursuing = [{status: 'pursuing', opportunity: {title: 'Syn Grant', close_date: '2099-06-20'}}, {status: 'pursuing', opportunity: {title: 'Far', close_date: '2099-09-01'}}];

  it('grants: RED when unused 30+ days, YELLOW at 26d, GREEN when recent; lists 14d pursuing deadlines', () => {
    expect(evalGrants([g], [], [], now)).toMatchObject({status: 'RED'});
    expect(evalGrants([g], [{source_id: 'g1', status: 'success', started_at: daysAgo(26)}], [], now)).toMatchObject({
      status: 'YELLOW', findings: ['Grants.gov key at risk of 30-day lapse'],
    });
    expect(evalGrants([g], [{source_id: 'g1', status: 'success', started_at: daysAgo(31)}], [], now)).toMatchObject({status: 'RED'});
    const r = evalGrants([g], [{source_id: 'g1', status: 'success', started_at: daysAgo(3)}], pursuing, now);
    expect(r.status).toBe('GREEN');
    expect(r.details.join(' ')).toContain('Syn Grant 2099-06-20');
    expect(r.details.join(' ')).not.toContain('Far');
    expect(evalGrants([], [], [], now).status).toBe('SKIPPED');
    // Prefer source id grants_gov over a name match.
    const byId = {id: 'grants_gov', name: 'other', last_success_at: daysAgo(3)};
    expect(evalGrants([byId], [{source_id: 'grants_gov', status: 'success', started_at: daysAgo(3)}], [], now).status).toBe('GREEN');
  });

  it('pingGrantsGovKey: SKIPPED without key; GREEN/YELLOW from mocked HTTP status only', async () => {
    expect(await pingGrantsGovKey({})).toMatchObject({status: 'SKIPPED', reason: 'needs SIMPLER_GRANTS_API_KEY'});
    let seenUrl = '';
    const ok = await pingGrantsGovKey({SIMPLER_GRANTS_API_KEY: 'not-a-secret'}, async (url, init) => {
      seenUrl = String(url);
      expect(init.headers['X-API-Key']).toBe('not-a-secret');
      expect(String(init.body)).not.toContain('not-a-secret');
      return new Response('{}', {status: 200});
    });
    expect(ok).toEqual({status: 'GREEN', findings: [], details: ['Grants.gov key ping HTTP 200']});
    expect(JSON.stringify(ok)).not.toContain('not-a-secret');
    expect(seenUrl).toContain('opportunities/search');
    const bad = await pingGrantsGovKey({SIMPLER_GRANTS_API_KEY: 'not-a-secret'}, async () => new Response('', {status: 401}));
    expect(bad).toMatchObject({status: 'YELLOW', findings: ['Grants.gov key ping HTTP 401']});
    expect(JSON.stringify(bad)).not.toContain('not-a-secret');
  });

  it('rls: RED per violating relation, GREEN when none', () => {
    expect(evalRls([{relname: 'syn_table'}])).toMatchObject({status: 'RED', findings: ['RLS/view guard: syn_table']});
    expect(evalRls([]).status).toBe('GREEN');
  });

  it('checkGrantsAndRls calls rpc via POST and skips without env', async () => {
    expect((await checkGrantsAndRls(null)).rls.status).toBe('SKIPPED');
    const seen = [];
    const rest = supabaseRest({SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE_KEY: 'placeholder'}, async (url, init) => {
      const p = String(url).split('/rest/v1/')[1].split('?')[0];
      seen.push(`${init.method ?? 'GET'} ${p}`);
      return Response.json(p === 'rpc/rls_guard_violations' ? [{relname: 'syn'}] : []);
    });
    const {grants, rls} = await checkGrantsAndRls(rest, now);
    expect(seen).toContain('POST rpc/rls_guard_violations');
    expect(rls.status).toBe('RED');
    expect(grants.status).toBe('SKIPPED');
  });

  it('main CI: GREEN on success, RED on failure, SKIPPED without token', async () => {
    const env = {GITHUB_TOKEN: 'placeholder', GITHUB_REPOSITORY: 'o/r'};
    const run = (conclusion) => async () => Response.json({workflow_runs: [{conclusion, head_sha: 'abcdef1234'}]});
    expect((await checkMainCi(env, run('success'))).status).toBe('GREEN');
    expect((await checkMainCi(env, run('failure'))).findings).toEqual(['main CI failure @ abcdef1']);
    expect((await checkMainCi({}, run('success'))).status).toBe('SKIPPED');
  });
});

describe('F-601 QA mutation kills (synthetic)', () => {
  const now = new Date('2099-06-15T09:00:00Z');
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});
  const run = async (o) => {
    let overall;
    await main({secretScan: ok, build: ok, deps: ok, harness: ok, data: async () => ({freshness: ok(), sanity: ok()}),
      mainCi: async () => ok(), deploys: async () => ok(), alerts: async () => ok(), grantsRls: async () => ({grants: ok(), rls: ok()}), log: () => {}, suppression: SUP_OK,
      emit: (res) => { overall = res.overall; return {path: 'x', exitCode: 0}; }, ...o});
    return overall;
  };

  it('grants key last used 26 days ago (within the query window) is YELLOW; 31 days is RED', () => {
    const g = {id: 'g1', name: 'grants-gov', last_success_at: daysAgo(40)};
    expect(evalGrants([g], [{source_id: 'g1', status: 'success', started_at: daysAgo(26)}], [], now)).toMatchObject({
      status: 'YELLOW', findings: ['Grants.gov key at risk of 30-day lapse'],
    });
    expect(evalGrants([g], [{source_id: 'g1', status: 'success', started_at: daysAgo(31)}], [], now)).toMatchObject({status: 'RED'});
  });

  it('past pursuing deadlines are excluded from the 14-day list', () => {
    const p = [{status: 'pursuing', opportunity: {title: 'Syn Past', close_date: '2099-06-10'}}];
    expect(evalGrants([], [], p, now).details).toContain('No pursuing deadlines in 14d');
  });

  it('RLS violation, failed main CI and RED grants each drive overall', async () => {
    const red = {status: 'RED', findings: ['syn'], details: []};
    expect(await run({grantsRls: async () => ({grants: ok(), rls: red})})).toBe('RED');
    expect(await run({mainCi: async () => red})).toBe('RED');
    expect(await run({grantsRls: async () => ({grants: red, rls: ok()})})).toBe('RED');
    expect(await run({})).toBe('GREEN');
  });

  it('main CI HTTP error is YELLOW "could not query"', async () => {
    const r = await checkMainCi({GITHUB_TOKEN: 'placeholder', GITHUB_REPOSITORY: 'o/r'}, async () => Response.json({workflow_runs: [{conclusion: 'success', head_sha: 'abcdef1'}]}, {status: 403}));
    expect(r).toMatchObject({status: 'YELLOW', findings: ['main CI: could not query (HTTP 403)']});
  });
});

describe('deploy health (synthetic)', () => {
  const env = {VERCEL_TOKEN: 'placeholder', VERCEL_PROJECT_ID: 'prj_syn', VERCEL_TEAM_ID: 'team_syn'};
  const states = (prod, prev) => async (url) => {
    const t = new URL(String(url)).searchParams.get('target');
    return Response.json({deployments: [{uid: `dpl_${t}`, readyState: t === 'production' ? prod : prev}]});
  };
  const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});

  it('GREEN when production and preview are READY; queries both targets with team id', async () => {
    const urls = [];
    const r = await checkDeploys(env, async (u, i) => { urls.push(String(u)); return states('READY', 'READY')(u, i); });
    expect(r).toMatchObject({status: 'GREEN', details: ['production deploy READY (dpl_production)', 'preview deploy READY (dpl_preview)']});
    expect(urls.every(u => u.includes('teamId=team_syn') && u.includes('projectId=prj_syn'))).toBe(true);
  });

  it('RED when either latest deploy is ERROR', async () => {
    expect((await checkDeploys(env, states('ERROR', 'READY'))).findings).toEqual(['production deploy ERROR (dpl_production)']);
    expect((await checkDeploys(env, states('READY', 'ERROR'))).status).toBe('RED');
  });

  it('YELLOW on HTTP error or no deployment; SKIPPED without token', async () => {
    expect(await checkDeploys(env, async () => new Response('', {status: 403}))).toMatchObject({status: 'YELLOW', findings: ['deploy health: could not query (HTTP 403)']});
    expect((await checkDeploys(env, async () => Response.json({deployments: []}))).status).toBe('YELLOW');
    expect((await checkDeploys({}, states('READY', 'READY'))).status).toBe('SKIPPED');
  });

  it('deploy ERROR drives overall', async () => {
    let overall;
    await main({secretScan: ok, build: ok, deps: ok, harness: ok, data: async () => ({freshness: ok(), sanity: ok()}),
      mainCi: async () => ok(), grantsRls: async () => ({grants: ok(), rls: ok()}), log: () => {}, suppression: SUP_OK,
      deploys: async () => ({status: 'RED', findings: ['syn'], details: []}),
      emit: (res) => { overall = res.overall; return {path: 'x', exitCode: 0}; }});
    expect(overall).toBe('RED');
  });
});

it('deploy health asks Vercel only for READY/ERROR so canceled deploys never come back', async () => {
  const urls = [];
  const env = {VERCEL_TOKEN: 'placeholder', VERCEL_PROJECT_ID: 'prj_syn'};
  await checkDeploys(env, async (u) => { urls.push(new URL(String(u))); return Response.json({deployments: [{uid: 'dpl_r', readyState: 'READY'}]}); });
  expect(urls.map(u => u.searchParams.get('state'))).toEqual(['READY,ERROR', 'READY,ERROR']);
});

it('deploy health: empty production list is "none found" (not a query failure) while preview is READY', async () => {
  const env = {VERCEL_TOKEN: 'placeholder', VERCEL_PROJECT_ID: 'prj_syn'};
  const r = await checkDeploys(env, async (u) => Response.json({deployments: new URL(String(u)).searchParams.get('target') === 'production' ? [] : [{uid: 'dpl_p', readyState: 'READY'}]}));
  const all = [...r.findings, ...r.details].join('\n');
  expect(r.status).toBe('YELLOW');
  expect(all).toContain('production deploy: none found');
  expect(all).toContain('preview deploy READY');
  expect(all).not.toContain('could not query');
});

describe('ingest alerts (F-201, synthetic)', () => {
  const now = new Date('2026-10-13T12:00:00Z');
  const env = {INGEST_ALERT_WEBHOOK_URL: 'https://n8n.example.test/webhook/x', GITHUB_TOKEN: 'placeholder', GITHUB_REPOSITORY: 'syn/repo'};
  const issue = (n, body, extra = {}) => ({number: n, state: 'open', created_at: '2026-10-13T06:00:00Z', body, ...extra});
  const fake = (probe, issues = []) => async (u) => String(u).includes('api.github.com') ? Response.json(issues) : probe();

  it('classifyProbe: plain n8n 401/403 healthy; cf challenge and other codes challenged', () => {
    expect(classifyProbe(403, {}, 'Authorization data is wrong!').ok).toBe(true);
    expect(classifyProbe(401, {}, '').ok).toBe(true);
    expect(classifyProbe(403, {'cf-mitigated': 'challenge'}, '')).toMatchObject({ok: false, why: 'Cloudflare challenge (cf-mitigated)'});
    expect(classifyProbe(403, new Headers(), '<title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/x">')).toMatchObject({ok: false, why: 'Cloudflare challenge page'});
    expect(classifyProbe(200, {}, '')).toMatchObject({ok: false, why: 'unauthenticated probe got HTTP 200'});
    expect(classifyProbe(200, new Headers({'cf-mitigated': 'challenge'}), '').ok).toBe(false);
  });

  it('unmatchedAlertIssues: open or last-24h issues lacking the n8n marker; skips PRs and old closed', () => {
    const bad = unmatchedAlertIssues([
      issue(1, `Source: syn\n${N8N_MARKER}`),
      issue(2, 'Source: syn\nDelivered-by: app-fallback'),
      issue(3, 'Source: syn', {state: 'closed', created_at: '2026-10-12T13:00:00Z'}),
      issue(4, 'Source: syn', {state: 'closed', created_at: '2026-10-10T00:00:00Z'}),
      issue(5, null, {pull_request: {}}),
      issue(6, null),
    ], now);
    expect(bad.map(i => i.number)).toEqual([2, 3, 6]);
  });

  it('GREEN when probe is rejected by n8n and every issue carries the marker', async () => {
    const r = await checkIngestAlerts(env, fake(() => new Response('Authorization data is wrong!', {status: 403}), [issue(9, N8N_MARKER)]), now);
    expect(r).toMatchObject({status: 'GREEN', findings: []});
    expect(r.details).toContain('webhook rejects unauthenticated probe (HTTP 403)');
  });

  it('probe sends no secret header and a synthetic body', async () => {
    let init;
    await checkIngestAlerts({INGEST_ALERT_WEBHOOK_URL: env.INGEST_ALERT_WEBHOOK_URL}, async (u, i) => { init = i; return new Response('', {status: 401}); }, now);
    expect(Object.keys(init.headers).map(k => k.toLowerCase())).not.toContain('x-fas-alert-secret');
    expect(JSON.parse(init.body).source).toBe('nightly-audit-probe');
  });

  it('YELLOW when challenged, open, or unreachable', async () => {
    const cf = await checkIngestAlerts(env, fake(() => new Response('', {status: 403, headers: {'cf-mitigated': 'challenge'}})), now);
    expect(cf).toMatchObject({status: 'YELLOW', findings: ['webhook challenged: Cloudflare challenge (cf-mitigated)']});
    expect((await checkIngestAlerts(env, fake(() => new Response("ok", {status: 200})), now)).status).toBe('YELLOW');
    const down = await checkIngestAlerts(env, fake(() => { throw new Error('ECONNREFUSED'); }), now);
    expect(down.findings).toEqual(['webhook challenged: probe failed (ECONNREFUSED)']);
  });

  it('YELLOW on fallback-only issues or GitHub query failure; SKIPPED without URL', async () => {
    const r = await checkIngestAlerts(env, fake(() => new Response('', {status: 403}), [issue(7, 'Delivered-by: app-fallback')]), now);
    expect(r).toMatchObject({status: 'YELLOW', findings: ['ingest-alert issue(s) without n8n delivery: #7']});
    const q = await checkIngestAlerts(env, async (u) => new Response('', {status: String(u).includes('api.github') ? 500 : 403}), now);
    expect(q.findings).toEqual(['ingest-alert issues: could not query (HTTP 500)']);
    expect((await checkIngestAlerts({}, fake(() => new Response('', {status: 200})), now)).status).toBe('SKIPPED');
  });

  it('queries ingest-alert label for the last 24h and folds into overall', async () => {
    const urls = [];
    await checkIngestAlerts(env, async (u) => { urls.push(String(u)); return u.includes('api.github') ? Response.json([]) : new Response('', {status: 403}); }, now);
    expect(urls[1]).toContain('labels=ingest-alert');
    expect(urls[1]).toContain('since=2026-10-12T12:00:00.000Z');
    const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});
    let overall;
    await main({secretScan: ok, build: ok, deps: ok, harness: ok, data: async () => ({freshness: ok(), sanity: ok()}), mainCi: async () => ok(),
      deploys: async () => ok(), grantsRls: async () => ({grants: ok(), rls: ok()}), log: () => {}, suppression: SUP_OK,
      alerts: async () => ({status: 'YELLOW', findings: ['syn'], details: []}),
      emit: (res) => { overall = res.overall; return {path: 'x', exitCode: 0}; }});
    expect(overall).toBe('YELLOW');
  });
});

describe('checkBuild', () => {
  it('GREEN when every command passes', () => {
    const ok = {ok: true, ms: 0};
    expect(checkBuild(() => '', () => 0)).toEqual({status: 'GREEN', findings: [], details: ['lint passed', 'typecheck passed', 'test passed'],
      ran: {lint: ok, typecheck: ok, test: ok}});
  });
  it('runs lint, typecheck and test without any of the audit credentials', () => {
    for (const k of [...API_KEYS, ...SERVICE_CREDENTIALS]) vi.stubEnv(k, 'synthetic');
    const envs = [];
    try { checkBuild((cmd, opts) => { envs.push(opts.env); return ''; }, () => 0); } finally { vi.unstubAllEnvs(); }
    expect(envs).toHaveLength(3);
    for (const e of envs) {
      expect(e).toBeDefined();
      for (const k of [...API_KEYS, ...SERVICE_CREDENTIALS]) expect(e).not.toHaveProperty(k);
    }
  });
  it('records each command duration and outcome for check 6', () => {
    let t = 0;
    const r = checkBuild((cmd) => { t += 5000; if (cmd === 'pnpm lint') throw Object.assign(new Error('x'), {stdout: '', stderr: ''}); return ''; }, () => t);
    expect(r.ran).toEqual({lint: {ok: false, ms: 5000}, typecheck: {ok: true, ms: 5000}, test: {ok: true, ms: 5000}});
  });
  it('names the failing test file and assertion, not the whole log', () => {
    const run = (cmd) => {
      if (cmd !== 'pnpm test') return '';
      throw Object.assign(new Error('Command failed'), {status: 1, stdout: Buffer.from(' ✓ lib/a.test.ts\n × b fails 3ms\n FAIL  lib/b.test.ts > b fails\nAssertionError: expected 1 to be 2\n'), stderr: ''});
    };
    const r = checkBuild(run);
    expect(r.status).toBe('RED');
    expect(r.findings).toEqual(['test failed']);
    expect(r.details).toEqual(['lint passed', 'typecheck passed', 'test: × b fails 3ms', 'test: FAIL  lib/b.test.ts > b fails', 'test: AssertionError: expected 1 to be 2']);
  });
  it('reports a timeout or kill signal', () => {
    const run = (cmd) => { if (cmd === 'pnpm test') throw Object.assign(new Error('spawnSync /bin/sh ETIMEDOUT'), {code: 'ETIMEDOUT', signal: 'SIGTERM', stdout: '', stderr: ''}); return ''; };
    expect(checkBuild(run).details).toContain('test: exit ? ETIMEDOUT SIGTERM');
  });
});

describe('F-601 check 4: suppression suite over the evidence packets', () => {
  const finding = (rule) => ({rule, where: 'fas-results.figures[0]', text: 'n = 7', packet: 'org aaaaaaaa · board'});
  it('evalSuppression: clean is GREEN, a small cell, exact date or case field is RED, unsourced only is YELLOW, no org is YELLOW; values never reach the report', () => {
    expect(evalSuppression({checked: ['a', 'b'], findings: []})).toEqual({status: 'GREEN', findings: [], details: ['Suppression suite: 2 packets, no cell under 11, no exact date, no case field']});
    for (const rule of ['small-cell', 'exact-date', 'case-field']) expect(evalSuppression({checked: ['a'], findings: [finding(rule)]}).status).toBe('RED');
    const red = evalSuppression({checked: ['a'], findings: [finding('small-cell')]});
    expect(red.findings).toEqual(['Packet org aaaaaaaa · board: small-cell at fas-results.figures[0]']);
    expect(JSON.stringify(red)).not.toContain('n = 7');
    expect(evalSuppression({checked: ['a'], findings: [finding('unsourced')]}).status).toBe('YELLOW');
    expect(evalSuppression({checked: [], findings: []}).status).toBe('YELLOW');
  });
  it('checkSuppression skips without Supabase env, passes url and key to the loader, and turns a loader error into YELLOW', async () => {
    expect((await checkSuppression({})).status).toBe('SKIPPED');
    const seen = [];
    const env = {SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'not-a-secret'};
    expect((await checkSuppression(env, async (u, k) => { seen.push(u, k); return {checked: ['a'], findings: []}; })).status).toBe('GREEN');
    expect(seen).toEqual(['http://127.0.0.1:1', 'not-a-secret']);
    const err = await checkSuppression(env, async () => { throw new Error('boom'); });
    expect(err).toEqual({status: 'YELLOW', findings: ['suppression suite: could not build packets (boom)'], details: []});
  });
  it('main folds the suppression suite into privacy: RED drives overall, and it is listed as implemented, not todo', async () => {
    const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});
    let res;
    const run = (suppression) => main({secretScan: ok, build: ok, deps: ok, harness: ok, data: async () => ({freshness: ok(), sanity: ok()}), mainCi: async () => ok(),
      deploys: async () => ok(), alerts: async () => ok(), grantsRls: async () => ({grants: ok(), rls: ok()}), log: () => {}, suppression, advisors: async () => ok(), emit: (r) => { res = r; return {path: 'x', exitCode: 0}; }});
    await run(async () => evalSuppression({checked: ['a'], findings: [finding('small-cell')]}));
    expect([res.overall, res.checks.privacy.status, res.checks.privacy.impl]).toEqual(['RED', 'RED', ['Secret scan', 'RLS + view security_invoker guard', 'Suppression suite: no cell < 11 in board/export packets', 'Supabase advisors (fas-dev)']]);
    expect(res.checks.privacy.todo).toEqual([]);
    await run(async () => ({status: 'SKIPPED', reason: 'needs env', findings: [], details: []}));
    expect([res.overall, res.checks.privacy.todo]).toEqual(['GREEN', ['Suppression suite (needs Supabase secrets)']]);
  });
});

describe('F-601 check 6: AGENTS.md commands actually run', () => {
  const scripts = {dev: 'x', lint: 'x', typecheck: 'x', test: 'x', 'test:db': 'x'};
  const cmds = ['dev', 'lint', 'typecheck', 'test', 'test:db'];
  it('reports the fast commands from their real run and the slow ones as exist-only', () => {
    const ok = {ok: true, ms: 12000};
    expect(evalAgentsCommands(cmds, scripts, {lint: ok, typecheck: ok, test: ok})).toEqual({findings: [], details: [
      'pnpm lint ran clean in 12s', 'pnpm typecheck ran clean in 12s', 'pnpm test ran clean in 12s', 'Exist, not run here (need Docker/browser/server): dev, test:db']});
  });
  it('a failing or unrun fast command is a finding, as is a missing script', () => {
    const r = evalAgentsCommands([...cmds, 'gone'], scripts, {lint: {ok: false, ms: 3000}, test: {ok: true, ms: 1}});
    expect(r.findings).toEqual(['Missing commands: gone', 'AGENTS.md: pnpm lint failed (3s)', 'AGENTS.md: pnpm typecheck was not run']);
  });
  it('zero parsed commands is a finding', () => expect(evalAgentsCommands([], scripts).findings).toEqual(['AGENTS.md: parsed 0 commands from ## Commands']));
  it('main hands check 5 results to check 6', async () => {
    let got;
    const ran = {lint: {ok: true, ms: 1}};
    await main({secretScan: greenStub, deps: greenStub, build: () => ({...greenStub(), ran}), harness: (b) => { got = b.ran; return greenStub(); },
      emit: () => ({path: 'x', md: '', exitCode: 0}), log: () => {}, suppression: SUP_OK});
    expect(got).toBe(ran);
  });
});

describe('F-601 runtime: recorded and asserted under 10 minutes', () => {
  it('GREEN under the limit, YELLOW at or over it', () => {
    expect(evalRuntime(95000)).toEqual({status: 'GREEN', findings: [], details: ['Ran in 95s, under the 10-minute target']});
    expect(evalRuntime(RUNTIME_LIMIT_MS)).toEqual({status: 'YELLOW', findings: ['audit took 600s, over the 10-minute target'], details: []});
  });
  it('main records the duration in the report and a slow run turns the audit YELLOW', async () => {
    let t = 0, md = '', res;
    await main({secretScan: greenStub, deps: greenStub, harness: greenStub, build: () => { t += 11 * 60000; return greenStub(); }, clock: () => t,
      emit: (r) => ({path: 'x', md: md = generateReport(res = r), exitCode: 0}), log: () => {}, suppression: SUP_OK});
    expect(res.durationMs).toBe(660000);
    expect(res.checks.runtime.status).toBe('YELLOW');
    expect(res.overall).not.toBe('GREEN');
    expect(md).toContain('Duration: 660s (target under 10 min)');
  });
});

describe('F-601 output: one GitHub issue per Medium+ finding (mocked GitHub, no network)', () => {
  const ENV = {AUDIT_FILE_ISSUES: '1', GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '9'};
  function fakeGitHub(issues = []) {
    const calls = [];
    let next = 100;
    const httpFetch = async (url, init = {}) => {
      const path = url.replace('https://api.github.com/repos/o/r/', ''), method = init.method ?? 'GET', body = init.body ? JSON.parse(init.body) : null;
      calls.push({method, path, body});
      let out = {};
      if (method === 'GET') {
        const q = new URL(`http://x/${path}`).searchParams, label = q.get('labels'), per = Number(q.get('per_page') ?? 30), page = Number(q.get('page') ?? 1);
        out = issues.filter(i => i.state === 'open' && i.labels.some(l => l.name === label)).slice((page - 1) * per, page * per);
      } else if (method === 'POST' && path === 'issues') {
        out = {number: next++, state: 'open', body: body.body, labels: body.labels.map(name => ({name}))};
        issues.push(out);
      } else if (method === 'PATCH') Object.assign(issues.find(i => `issues/${i.number}` === path), body.state ? {state: body.state} : {});
      return {ok: true, status: 200, json: async () => out};
    };
    return {issues, calls, httpFetch};
  }
  const res = (checks) => ({date: '2026-10-19', checks});
  const writes = (calls) => calls.filter(c => c.method !== 'GET');

  it('severity follows the report: privacy RED critical, RED high, YELLOW medium, GREEN/SKIPPED none', () => {
    const p = plannedIssues(res({privacy: {status: 'RED', findings: ['Packet a: exact-date at x']}, buildHealth: {status: 'RED', findings: ['main CI failure @ abc1234']},
      harnessIntegrity: {status: 'YELLOW', findings: ['2 broken doc ref(s)']}, grants: {status: 'GREEN', findings: []}, costCaps: {status: 'SKIPPED', findings: ['n/a']}}));
    expect(p.map(x => [x.check, x.severity])).toEqual([['privacy', 'critical'], ['buildHealth', 'high'], ['harnessIntegrity', 'medium']]);
  });
  it('the key ignores counts and shas but not the check or the words', () => {
    expect(findingKey('buildHealth', 'main CI failure @ abc1234')).toBe(findingKey('buildHealth', 'main CI failure @ 9f8e7d6'));
    expect(findingKey('harnessIntegrity', '2 broken doc ref(s)')).toBe(findingKey('harnessIntegrity', '5 broken doc ref(s)'));
    expect(findingKey('harnessIntegrity', 'x')).not.toBe(findingKey('buildHealth', 'x'));
    expect(findingKey('a', 'lint failed')).not.toBe(findingKey('a', 'test failed'));
    expect(findingKey('buildHealth', 'production deploy ERROR (dpl_ATJmTP3TuErHoQv9s4tZWQHwDrMz)')).toBe(findingKey('buildHealth', 'production deploy ERROR (dpl_6eKAHpGT8XSpQGTGQ9nx8Rn8HSK8)'));
  });
  it('first run opens one labeled issue per finding plus the report issue with the report as a comment', async () => {
    const gh = fakeGitHub();
    const checks = {privacy: {status: 'RED', findings: ['Packet a: exact-date at x']}, dataSanity: {status: 'YELLOW', findings: ['s/i 2025: 28/29 counties']}};
    const out = await syncAuditIssues(res(checks), '# Nightly Audit — 2026-10-19', ENV, gh.httpFetch);
    expect(out).toEqual({created: [100, 101], updated: [], closed: [], report: 102});
    expect(gh.issues[0].labels.map(l => l.name)).toEqual(['audit', 'critical']);
    expect(gh.issues[0].body).toContain(`<!-- audit-key: ${findingKey('privacy', 'Packet a: exact-date at x')} -->`);
    expect(gh.issues[0].body).toContain('https://github.com/o/r/actions/runs/9');
    expect(gh.issues[2].labels.map(l => l.name)).toEqual(['audit-report']);
    expect(gh.calls.at(-1)).toMatchObject({method: 'POST', path: 'issues/102/comments'});
    expect(gh.calls.at(-1).body.body).toContain('# Nightly Audit — 2026-10-19');
  });
  it('the same finding next night comments on the open issue instead of duplicating, and keeps human labels', async () => {
    const gh = fakeGitHub();
    await syncAuditIssues(res({buildHealth: {status: 'YELLOW', findings: ['main CI cancelled @ abc1234']}}), '', ENV, gh.httpFetch);
    gh.issues[0].labels.push({name: 'triaged'});
    gh.calls.length = 0;
    const out = await syncAuditIssues(res({buildHealth: {status: 'RED', findings: ['main CI cancelled @ 1234abc']}}), '', ENV, gh.httpFetch);
    expect(out).toMatchObject({created: [], updated: [100], closed: []});
    expect(writes(gh.calls).filter(c => c.path === 'issues')).toEqual([]);
    expect(gh.calls.find(c => c.method === 'PATCH').body.labels).toEqual(['audit', 'triaged', 'high']);
    expect(gh.calls.find(c => c.path === 'issues/100/comments').body.body).toContain('Still present in the 2026-10-19 audit, severity high');
  });
  it('pages through open audit issues, so a match past the first 100 still dedupes', async () => {
    const other = Array.from({length: 100}, (_, n) => ({number: n + 1, state: 'open', body: `<!-- audit-key: x:${n} -->`, labels: [{name: 'audit'}]}));
    const key = findingKey('buildHealth', 'lint failed');
    const gh = fakeGitHub([...other, {number: 500, state: 'open', body: `<!-- audit-key: ${key} -->`, labels: [{name: 'audit'}, {name: 'high'}]}]);
    const out = await syncAuditIssues(res({buildHealth: {status: 'RED', findings: ['lint failed']}}), '', ENV, gh.httpFetch);
    expect(out.created.filter(n => n !== out.report)).toEqual([]);
    expect(out.updated).toEqual([500]);
    expect(gh.calls.filter(c => c.method === 'GET' && c.path.includes('labels=audit&')).map(c => c.path.match(/&page=(\d+)/)[1])).toEqual(['1', '2']);
  });
  it('closes the issue when its check runs clean, but not when the check was skipped, partial or could not run', async () => {
    for (const [check, closes] of [[{status: 'GREEN', findings: []}, true], [{status: 'SKIPPED', findings: []}, false],
      [{status: 'GREEN', findings: [], todo: ['Deploy health (needs VERCEL_TOKEN)']}, false], [{status: 'YELLOW', findings: ['main CI: could not query (HTTP 502)']}, false]]) {
      const gh = fakeGitHub();
      await syncAuditIssues(res({buildHealth: {status: 'RED', findings: ['lint failed']}}), '', ENV, gh.httpFetch);
      const out = await syncAuditIssues(res({buildHealth: check}), '', ENV, gh.httpFetch);
      expect(out.closed).toEqual(closes ? [100] : []);
      expect(gh.issues[0].state).toBe(closes ? 'closed' : 'open');
      if (closes) expect(gh.calls.find(c => c.method === 'PATCH').body).toEqual({state: 'closed', state_reason: 'completed'});
    }
    expect(canClear(undefined)).toBe(false);
  });
  it('reuses the open report issue', async () => {
    const gh = fakeGitHub();
    await syncAuditIssues(res({}), 'r1', ENV, gh.httpFetch);
    const out = await syncAuditIssues(res({}), 'r2', ENV, gh.httpFetch);
    expect([out.report, gh.issues.length]).toEqual([100, 1]);
  });
  it('does nothing without AUDIT_FILE_ISSUES=1 or a token, and main never files issues unless the CLI asks', async () => {
    const gh = fakeGitHub();
    expect((await syncAuditIssues(res({}), '', {...ENV, AUDIT_FILE_ISSUES: '0'}, gh.httpFetch)).skipped).toMatch(/AUDIT_FILE_ISSUES/);
    expect((await syncAuditIssues(res({}), '', {...ENV, GITHUB_TOKEN: ''}, gh.httpFetch)).skipped).toMatch(/GITHUB_TOKEN/);
    expect(gh.calls).toEqual([]);
    const logs = [];
    await main({secretScan: greenStub, deps: greenStub, harness: greenStub, build: greenStub, emit: () => ({path: 'x', md: '', exitCode: 0}),
      log: (l) => logs.push(l), suppression: SUP_OK});
    expect(logs).toContain('Audit issues: skipped (not the CLI run)');
  });
  it('a GitHub error fails the run with a warning, not silently', async () => {
    const logs = [];
    const code = await main({secretScan: greenStub, deps: greenStub, harness: greenStub, build: greenStub, emit: () => ({path: 'x', md: '', exitCode: 0}),
      log: (l) => logs.push(l), suppression: SUP_OK, issues: (r, md) => syncAuditIssues(r, md, ENV, async () => ({ok: false, status: 403}))});
    expect(code).toBe(1);
    expect(logs.at(-1)).toBe('::warning::Audit issues: could not sync (GET issues: HTTP 403)');
  });
});

describe('F-601b check 7: D-009 dollar caps (mocked fetch, no network)', () => {
  const json = (body, status = 200) => async () => ({ok: status < 400, status, json: async () => body});
  const rec = (body) => { const calls = []; const f = async (url, init) => { calls.push({url, init}); return {ok: true, status: 200, json: async () => body(init)}; }; f.calls = calls; return f; };
  it('unset keys: no request, SKIPPED naming the env var (Supabase plan always SKIPPED: no public endpoint)', async () => {
    const f = async () => { throw new Error('must not fetch'); };
    expect((await readOpenRouterSpend({}, f)).details).toEqual(['LLM spend vs $25/mo: SKIPPED, needs OPENROUTER_API_KEY']);
    const c = await checkCostCaps({}, f);
    expect(c.status).toBe('SKIPPED');
    expect(c.details[1]).toBe('Supabase plan usage vs $60/mo: SKIPPED, the Management API has no public usage or invoice endpoint');
    expect(c.todo).toHaveLength(1);
    expect(canClear(c)).toBe(false);
  });
  it('OpenRouter: reads data.usage_monthly with the bearer key; RED at 80% of $25', async () => {
    const f = rec(() => ({data: {label: 'x', usage: 99, usage_monthly: 19.99}}));
    const g = await readOpenRouterSpend({OPENROUTER_API_KEY: 'k1'}, f);
    expect(f.calls[0].url).toBe('https://openrouter.ai/api/v1/key');
    expect(f.calls[0].init.headers.authorization).toBe('Bearer k1');
    expect(g.status).toBe('GREEN');
    expect(g.details[0]).toBe('LLM spend vs $25/mo: $19.99 of $25.00 (80%, OpenRouter /api/v1/key usage_monthly, this UTC month)');
    const r = await readOpenRouterSpend({OPENROUTER_API_KEY: 'k1'}, json({data: {usage_monthly: 20}}));
    expect(r.status).toBe('RED');
    expect(r.findings[0]).toMatch(/\$20\.00 of \$25\.00 .*at or over 80% of the D-009 cap$/);
  });
  it('no Cursor reader: the Cursor plan was dropped (D-048), so no Cursor request or line, even with a Cursor key set', async () => {
    const f = rec(() => ({data: {usage_monthly: 0}}));
    const c = await checkCostCaps({OPENROUTER_API_KEY: 'k1', CURSOR_ADMIN_API_KEY: 'ck'}, f);
    expect(f.calls.map(x => x.url)).toEqual(['https://openrouter.ai/api/v1/key']);
    expect(JSON.stringify(c)).not.toMatch(/cursor/i);
    expect(c.status).toBe('GREEN');
    expect(canClear(c)).toBe(true);
  });
  it('API error or bad shape: YELLOW "could not query", never the key, and the check cannot close issues', async () => {
    const e = await readOpenRouterSpend({OPENROUTER_API_KEY: 'secret-k'}, json({}, 401));
    expect(e).toEqual({status: 'YELLOW', findings: ['LLM spend vs $25/mo: could not query (HTTP 401)'], details: []});
    expect((await readOpenRouterSpend({OPENROUTER_API_KEY: 'k1'}, json({nope: 1}))).findings).toEqual(['LLM spend vs $25/mo: could not query (response has no data.usage_monthly)']);
    const c = await checkCostCaps({OPENROUTER_API_KEY: 'secret-k'}, async () => { throw new Error('ECONNRESET'); });
    expect(c.status).toBe('YELLOW');
    expect(JSON.stringify(c)).not.toContain('secret-k');
    expect(canClear(c)).toBe(false);
  });
  it('the audit\'s own test run never receives the API keys', () => {
    expect(testEnv({PATH: '/bin', OPENROUTER_API_KEY: 'a', SUPABASE_ACCESS_TOKEN: 'c'})).toEqual({PATH: '/bin'});
  });
});

describe('F-601b check 4: Supabase advisors, fas-dev only (mocked fetch, no network)', () => {
  const TODAY = '2026-10-19';
  const allow = JSON.parse(readFileSync('harness/advisor-allowlist.json', 'utf-8'));
  const sd = (name) => ({name: 'authenticated_security_definer_function_executable', title: 'Signed-In Users Can Execute SECURITY DEFINER Function', level: 'WARN', metadata: {name, schema: 'public'}});
  const leaked = {name: 'auth_leaked_password_protection', title: 'Leaked Password Protection Disabled', level: 'WARN', metadata: {type: 'auth', entity: 'Auth'}};
  // Mechanics fixture: the real allowlist is empty since fas-dev turned leaked-password protection on (F-602).
  const fixture = [{lint: leaked.name, name: 'Auth', reason: 'test fixture', reviewer: 'test', expires: '2026-12-31'}];
  const api = (sec, perf = [], status = 200) => {
    const calls = [];
    const f = async (url, init) => { calls.push({url, init}); return {ok: status < 400, status, json: async () => ({lints: url.endsWith('/security') ? sec : perf})}; };
    f.calls = calls;
    return f;
  };
  it('refuses any project ref but fas-dev before any request (prod jhgkqedyflfranngnodr included)', async () => {
    const f = api([]);
    for (const ref of ['jhgkqedyflfranngnodr', 'dhlvtisumrvhnqbeidlt']) {
      const r = await checkAdvisors({SUPABASE_ACCESS_TOKEN: 't'}, f, {ref});
      expect(r.status).toBe('YELLOW');
      expect(r.findings[0]).toContain(`refused project ref ${ref}`);
      expect(canClear(r)).toBe(false);
    }
    expect((await checkAdvisors({SUPABASE_ACCESS_TOKEN: 't', SUPABASE_PROJECT_REF: 'jhgkqedyflfranngnodr'}, f)).findings[0]).toContain('refused');
    expect(f.calls).toHaveLength(0);
  });
  it('SKIPPED without SUPABASE_ACCESS_TOKEN; with it reads both advisor sets for fas-dev with the bearer token', async () => {
    expect(await checkAdvisors({}, api([]))).toMatchObject({status: 'SKIPPED', reason: 'needs SUPABASE_ACCESS_TOKEN'});
    const f = api([leaked, {...leaked, name: 'x_info', level: 'INFO'}]);
    const r = await checkAdvisors({SUPABASE_ACCESS_TOKEN: 'tok'}, f, {allow: fixture, today: TODAY});
    expect(f.calls.map(c => c.url)).toEqual([`https://api.supabase.com/v1/projects/${FAS_DEV_REF}/advisors/security`, `https://api.supabase.com/v1/projects/${FAS_DEV_REF}/advisors/performance`]);
    expect(f.calls[0].init.headers.authorization).toBe('Bearer tok');
    expect(r.status).toBe('GREEN');
    expect(r.details).toContain('security advisors: 1 WARN/ERROR lint(s)');
    // F-602: org_settings_save and intake_rollback are service-role only now, so the lint showing up again is a finding, not allowlisted.
    for (const fn of ['org_settings_save', 'intake_rollback']) expect(evalAdvisors({security: [sd(fn)]}, allow, TODAY).status).toBe('YELLOW');
    // F-602: leaked-password protection is on in fas-dev, so the lint coming back (protection turned off) is a finding too.
    expect(evalAdvisors({security: [leaked]}, allow, TODAY)).toMatchObject({status: 'YELLOW', findings: ['advisor security WARN auth_leaked_password_protection on Auth: Leaked Password Protection Disabled']});
  });
  it('unlisted WARN is YELLOW, unlisted security ERROR is RED, grouped MCP form is read, expired or invalid entries are findings', () => {
    const w = evalAdvisors({security: [sd('other_fn')]}, allow, TODAY);
    expect(w).toMatchObject({status: 'YELLOW', findings: ['advisor security WARN authenticated_security_definer_function_executable on other_fn: Signed-In Users Can Execute SECURITY DEFINER Function']});
    expect(evalAdvisors({security: [{name: 'rls_disabled_in_public', title: 'RLS Disabled', level: 'ERROR', metadata: {name: 't1'}}]}, allow, TODAY).status).toBe('RED');
    expect(evalAdvisors({performance: [{name: 'unindexed_foreign_keys', title: 'FK', level: 'ERROR', metadata: {name: 't1'}}]}, allow, TODAY).status).toBe('YELLOW');
    const grouped = {name: sd('').name, title: 't', level: 'WARN', findings: [{metadata: {name: 'new_fn'}}]};
    expect(evalAdvisors({security: [grouped]}, allow, TODAY).findings).toEqual(['advisor security WARN authenticated_security_definer_function_executable on new_fn: t']);
    const exp = evalAdvisors({security: [leaked]}, fixture, '2027-01-01');
    expect(exp.status).toBe('YELLOW');
    expect(exp.findings[0]).toMatch(/auth_leaked_password_protection on Auth: allowlist entry expired 2026-12-31/);
    expect(evalAdvisors({security: [leaked]}, [{lint: leaked.name, name: 'Auth'}], TODAY).findings[0]).toMatch(/allowlist entry 1 invalid/);
  });
  it('API error: YELLOW "could not query", never closes issues', async () => {
    const r = await checkAdvisors({SUPABASE_ACCESS_TOKEN: 'tok'}, api([], [], 403), {allow, today: TODAY});
    expect(r).toEqual({status: 'YELLOW', findings: ['advisors: could not query (HTTP 403)'], details: []});
    expect(canClear(r)).toBe(false);
  });
  it('main folds advisors into privacy and the dollar caps into costCaps and the Spend line', async () => {
    const ok = () => ({status: 'GREEN', findings: [], details: [], ignored: [], stale: []});
    let res;
    await main({secretScan: ok, build: ok, deps: ok, harness: ok, data: async () => ({freshness: ok(), sanity: ok()}), mainCi: async () => ok(), deploys: async () => ok(),
      alerts: async () => ok(), grantsRls: async () => ({grants: ok(), rls: ok()}), suppression: async () => ok(), log: () => {},
      advisors: async () => ({status: 'YELLOW', findings: ['advisor security WARN x on y: t'], details: []}),
      costCaps: async () => ({status: 'GREEN', todo: [], findings: [], details: ['LLM spend vs $25/mo: $1.00 of $25.00']}),
      emit: (r) => { res = r; return {path: 'x', md: '', exitCode: 0}; }});
    expect(res.checks.privacy.findings).toContain('advisor security WARN x on y: t');
    expect(res.checks.privacy.impl).toContain('Supabase advisors (fas-dev)');
    expect(generateReport(res)).toContain('Spend: LLM spend vs $25/mo: $1.00 of $25.00');
  });
});

describe('F-201 stale-source re-alert (synthetic)', () => {
  const now = new Date('2099-06-15T09:00:00Z');
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const src = (o) => ({name: 'synthetic-src', cadence: 'weekly', status: 'active', last_success_at: daysAgo(1), ...o});
  const issue = (o) => ({number: 4, title: 'Ingest failed: synthetic-src', state: 'open', created_at: daysAgo(20), ...o});

  it('alerts a source past its cadence however old the failure, once per open issue; skips on-request and paused sources', () => {
    expect(staleAlertActions([src({last_success_at: daysAgo(30)})], [], now)).toEqual([
      {kind: 'failure', source: 'synthetic-src', error: `no successful run since ${daysAgo(30).slice(0, 10)} (weekly cadence)`}]);
    expect(staleAlertActions([src({last_success_at: null, cadence: 'annual'})], [], now)[0].error).toBe('no successful run since ever (annual cadence)');
    expect(staleAlertActions([src({last_success_at: null, cadence: 'on request'})], [], now)).toEqual([]);
    expect(staleAlertActions([src({last_success_at: daysAgo(7)})], [], now)).toEqual([]);
    expect(staleAlertActions([src({last_success_at: daysAgo(30)})], [issue()], now)).toEqual([]);
    expect(staleAlertActions([src({last_success_at: daysAgo(30), status: 'paused'})], [], now)).toEqual([]);
    expect(staleAlertActions([src({last_success_at: daysAgo(30)})], [issue({state: 'closed'}), issue({pull_request: {}})], now)).toHaveLength(1);
  });

  it('sends recovered when the source succeeded after its issue opened', () => {
    expect(staleAlertActions([src()], [issue()], now)).toEqual([{kind: 'recovered', source: 'synthetic-src', issueNumber: 4}]);
    expect(staleAlertActions([src({last_success_at: daysAgo(25)})], [issue()], now)).toEqual([]);
  });

  it('delivers only when INGEST_REALERT=true, goes YELLOW when an alert is undelivered, and the audit job never hands its test run these vars', async () => {
    const env = {GITHUB_TOKEN: 'synth', GITHUB_REPOSITORY: 'o/r', INGEST_REALERT: 'true'};
    const rest = async () => [src({name: 'a-src', last_success_at: null}), src()];
    const f = async () => Response.json([issue()]);
    const sent = [];
    expect(await checkStaleAlerts(rest, env, f, now, async (p) => { sent.push(p); return true; }))
      .toMatchObject({status: 'GREEN', details: ['a-src: failure alert sent', 'synthetic-src: recovered alert sent']});
    expect(sent.map((p) => [p.source, p.kind, p.issueNumber])).toEqual([['a-src', 'failure', undefined], ['synthetic-src', 'recovered', 4]]);
    expect(await checkStaleAlerts(rest, env, f, now, async () => false))
      .toMatchObject({status: 'YELLOW', findings: ['a-src: failure alert not delivered', 'synthetic-src: recovered alert not delivered']});
    const dry = await checkStaleAlerts(rest, {...env, INGEST_REALERT: 'false'}, f, now, async () => { throw new Error('must not send'); });
    expect(dry.details).toEqual(['a-src: would send failure alert (INGEST_REALERT not true)', 'synthetic-src: would send recovered alert (INGEST_REALERT not true)']);
    expect((await checkStaleAlerts(null, env, f, now)).status).toBe('SKIPPED');
    expect((await checkStaleAlerts(rest, env, async () => new Response(null, {status: 403}), now)).findings).toEqual(['stale re-alert: could not run (issues HTTP 403)']);
    expect(Object.keys(testEnv({INGEST_REALERT: 'true', INGEST_ALERT_SECRET: 's', INGEST_ALERT_GITHUB_TOKEN: 't', PATH: '/bin'}))).toEqual(['PATH']);
  });
});

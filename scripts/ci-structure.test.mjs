import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { assertCi, parseYaml } from './ci-structure.mjs';

const yaml = readFileSync('.github/workflows/ci.yml', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

function under(name, line) {
  const needle = `- name: ${name}\n`;
  const at = yaml.indexOf(needle);
  if (at < 0) throw new Error(`no step ${name}`);
  const nl = yaml.indexOf('\n', at);
  return yaml.slice(0, nl + 1) + line + yaml.slice(nl + 1);
}

describe('ci.yml structure (#26)', () => {
  it('accepts the workflow and the pinned package.json scripts', () => {
    expect(() => assertCi(yaml, pkg)).not.toThrow();
  });

  it('rejects a quoted if that would skip a check', () => {
    expect(() => assertCi(under('Lint', '        "if": ${{ false }}\n'), pkg)).toThrow(/forbidden key if/);
  });

  it.each([
    ['if: ${{ false }}', '        if: ${{ false }}\n', /forbidden key if/],
    ['continue-on-error', '        continue-on-error: true\n', /continue-on-error/],
    ['shell override', '        shell: true {0}\n', /forbidden key shell/],
    ['working-directory', '        working-directory: /tmp\n', /working-directory/],
  ])('rejects %s on a check step', (_label, line, re) => {
    expect(() => assertCi(under('Unit tests', line), pkg)).toThrow(re);
  });

  it.each([
    ['exit 0', '        run: pnpm test ; exit 0\n'],
    ['passWithNoTests', '        run: pnpm test --passWithNoTests\n'],
    ['echo', '        run: echo\n'],
    ['or true', '        run: pnpm test || :\n'],
  ])('rejects a weakened unit-test run (%s)', (_label, line) => {
    const broken = yaml.replace('      - name: Unit tests\n        run: pnpm test\n', `      - name: Unit tests\n${line}`);
    expect(() => assertCi(broken, pkg)).toThrow(/run mismatch/);
  });

  it('rejects a uses step in place of a check', () => {
    const broken = yaml.replace(
      '      - name: Lint\n        run: pnpm lint\n',
      '      - name: Lint\n        uses: actions/checkout@v4\n',
    );
    expect(() => assertCi(broken, pkg)).toThrow(/Lint/);
  });

  it('rejects turning the docs-only if into a constant skip', () => {
    const broken = yaml.replace(
      "        if: steps.scope.outputs.docs_only != 'true'\n        run: pnpm test:db\n",
      '        if: ${{ false }}\n        run: pnpm test:db\n',
    );
    expect(() => assertCi(broken, pkg)).toThrow(/if mismatch/);
  });

  it('rejects dropping the push trigger', () => {
    expect(() => assertCi(yaml.replace('  push:\n    branches: [main]\n', ''), pkg)).toThrow(/push/);
  });

  it('rejects dropping or filtering the merge_group trigger the main merge queue needs', () => {
    expect(() => assertCi(yaml.replace(/\n {2}merge_group:\n/, '\n'), pkg)).toThrow(/merge_group/);
    expect(() => assertCi(yaml.replace('  merge_group:\n', '  merge_group:\n    types: [checks_requested]\n'), pkg)).toThrow(/merge_group types filter/);
  });

  it('rejects an unpinned @v4 action', () => {
    const broken = yaml.replace('actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5', 'actions/checkout@v4');
    expect(() => assertCi(broken, pkg)).toThrow(/pinned sha/);
  });

  it('rejects workflow defaults.run.shell', () => {
    const broken = yaml.replace('permissions:\n', 'defaults:\n  run:\n    shell: bash\npermissions:\n');
    expect(() => assertCi(broken, pkg)).toThrow(/forbidden key defaults/);
  });

  it('rejects needs on a skipped job', () => {
    const broken = yaml.replace(
      'jobs:\n  secret-scan:\n',
      'jobs:\n  never:\n    if: false\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - name: Nope\n        run: "true"\n  secret-scan:\n    needs: [never]\n',
    );
    expect(() => assertCi(broken, pkg)).toThrow(/needs|jobs/);
  });

  it('rejects strategy matrix on ci', () => {
    const broken = yaml.replace('  ci:\n    runs-on:', '  ci:\n    strategy:\n      matrix:\n        node: [22]\n    runs-on:');
    expect(() => assertCi(broken, pkg)).toThrow(/forbidden key strategy/);
  });

  it('rejects a duplicate job name', () => {
    const extra = '\n  ci:\n    runs-on: ubuntu-latest\n    timeout-minutes: 45\n    steps: []\n';
    expect(() => parseYaml(yaml + extra)).toThrow(/duplicate key ci/);
  });

  it('rejects removing the secret-scan job', () => {
    expect(() => assertCi(yaml.replace('  secret-scan:\n', '  secret-scan-off:\n'), pkg)).toThrow(/jobs/);
  });

  it('rejects a package.json script that no longer runs the check', () => {
    const weakened = { ...pkg, scripts: { ...pkg.scripts, test: 'vitest run --passWithNoTests' } };
    expect(() => assertCi(yaml, weakened)).toThrow(/package.json script test/);
  });
});

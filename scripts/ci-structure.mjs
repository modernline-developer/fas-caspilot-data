const PINS = {
  checkout: 'actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5',
  node: 'actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020',
  pnpm: 'pnpm/action-setup@fc06bc1257f339d1d5d8b3a19a8cae5388b55320',
  supabase: 'supabase/setup-cli@1dedf2c611547ede7232d26866dd3c56ab903bbb',
  upload: 'actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02',
};

const DOCS_IF = "steps.scope.outputs.docs_only != 'true'";
const UPLOAD_IF = "always() && steps.scope.outputs.docs_only != 'true'";

const DETECT_RUN = [
  'docs_only=false',
  'if [ "$EVENT_NAME" = "pull_request" ]; then',
  '  changed="$(git diff --no-renames --name-only "$BASE_SHA...$HEAD_SHA")"',
  '  echo "$changed"',
  "  other=\"$(printf '%s\\n' \"$changed\" | grep -v -E '^docs/.*\\.md$|\\.md$' | grep -v '^$' || true)\"",
  '  if [ -n "$changed" ] && [ -z "$other" ]; then',
  '    docs_only=true',
  '  fi',
  'fi',
  'echo "docs_only=$docs_only" >> "$GITHUB_OUTPUT"',
  'echo "docs_only=$docs_only"',
].join('\n');

const START_RUN = [
  '# The step shell runs with -e, so capture the exit code inline or nothing below runs on failure.',
  'status=0',
  'supabase start > /tmp/supabase-start.log 2>&1 || status=$?',
  "awk 'BEGIN{IGNORECASE=1} /migrat|seed/' /tmp/supabase-start.log",
  'if [ "$status" != 0 ]; then echo "::group::supabase start log (failed)"; tail -n 80 /tmp/supabase-start.log; echo "::endgroup::"; fi',
  'exit $status',
].join('\n');

const ENV_RUN = [
  'eval "$(supabase status -o env)"',
  'umask 077',
  '{',
  "  printf 'NEXT_PUBLIC_SUPABASE_URL=%s\\n' \"$API_URL\"",
  "  printf 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\\n' \"$ANON_KEY\"",
  "  printf 'SUPABASE_SERVICE_ROLE_KEY=%s\\n' \"$SERVICE_ROLE_KEY\"",
  '} > .env.local',
].join('\n');

const SCOPE_ENV = {
  EVENT_NAME: '${{ github.event_name }}',
  BASE_SHA: '${{ github.event.pull_request.base.sha }}',
  HEAD_SHA: '${{ github.event.pull_request.head.sha }}',
};

export const PINNED_SCRIPTS = {
  lint: 'eslint .',
  typecheck: 'tsc --noEmit',
  test: 'vitest run',
  'test:db': 'node scripts/test-db.mjs',
  'test:e2e': 'playwright test',
};

function fail(msg) {
  throw new Error(`ci.yml: ${msg}`);
}

function indentOf(line) {
  if (line.includes('\t')) fail('tab indent');
  return /^( *)/.exec(line)[1].length;
}

function skip(lines, i) {
  while (i < lines.length && (lines[i].trim() === '' || /^\s*#/.test(lines[i]))) i += 1;
  return i;
}

function unquote(s) {
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    return s.slice(1, -1);
  }
  return s;
}

function coerce(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null' || raw === '~' || raw === '') return null;
  if (/^-?\d+$/.test(raw)) return Number(raw);
  return raw;
}

function splitKey(trimmed) {
  const colon = trimmed.indexOf(':');
  if (colon <= 0) fail(`expected key in "${trimmed}"`);
  const k = unquote(trimmed.slice(0, colon).trim());
  let rest = trimmed.slice(colon + 1).trim();
  if (rest === '|' || rest === '|-' || rest === '|+') return { k, raw: '', block: true };
  let quoted = false;
  if (rest.startsWith('"') || rest.startsWith("'")) {
    const q = rest[0];
    const end = rest.indexOf(q, 1);
    if (end < 0) fail(`unclosed quote in ${k}`);
    rest = rest.slice(1, end);
    quoted = true;
  } else {
    rest = rest.replace(/\s+#.*$/, '');
  }
  return { k, raw: rest, block: false, quoted };
}

function parseFlow(raw) {
  const body = raw.replace(/^\[/, '').replace(/\]\s*$/, '').trim();
  if (!body) return [];
  return body.split(',').map((part) => coerce(unquote(part.trim())));
}

function readBlock(lines, i, parentIndent) {
  const raw = [];
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j += 1;
      if (j >= lines.length || indentOf(lines[j]) <= parentIndent) break;
      raw.push('');
      i += 1;
      continue;
    }
    if (indentOf(line) <= parentIndent) break;
    raw.push(line.trimEnd());
    i += 1;
  }
  const indents = raw.filter((l) => l.trim() !== '').map((l) => indentOf(l));
  const min = indents.length ? Math.min(...indents) : 0;
  const value = raw.map((l) => (l.trim() === '' ? '' : l.slice(min))).join('\n');
  return { value, next: i };
}

function applyValue(lines, i, keyIndent, spec) {
  if (spec.block) return readBlock(lines, i, keyIndent);
  if (spec.raw === '') return parseNode(lines, i, keyIndent + 1);
  if (spec.raw.startsWith('[')) return { value: parseFlow(spec.raw), next: i };
  if (spec.quoted) return { value: spec.raw, next: i };
  return { value: coerce(spec.raw), next: i };
}

function parseMap(lines, index, keyIndent, first) {
  const obj = {};
  let i = index;
  const take = (spec, from) => {
    if (Object.prototype.hasOwnProperty.call(obj, spec.k)) fail(`duplicate key ${spec.k}`);
    const applied = applyValue(lines, from, keyIndent, spec);
    obj[spec.k] = applied.value;
    return applied.next;
  };
  if (first) i = take(first, i);
  while (true) {
    i = skip(lines, i);
    if (i >= lines.length || indentOf(lines[i]) < keyIndent) break;
    if (indentOf(lines[i]) !== keyIndent) fail(`line ${i + 1}: unexpected indent`);
    const trimmed = lines[i].slice(keyIndent);
    if (trimmed.startsWith('- ')) break;
    i = take(splitKey(trimmed), i + 1);
  }
  return { value: obj, next: i };
}

function parseList(lines, start, dashIndent) {
  const arr = [];
  let i = start;
  while (true) {
    i = skip(lines, i);
    if (i >= lines.length || indentOf(lines[i]) < dashIndent) break;
    const trimmed = lines[i].slice(dashIndent);
    if (indentOf(lines[i]) !== dashIndent || !trimmed.startsWith('- ')) fail(`line ${i + 1}: expected list item`);
    const rest = trimmed.slice(2).trim();
    i += 1;
    const parsed = parseMap(lines, i, dashIndent + 2, rest ? splitKey(rest) : null);
    arr.push(parsed.value);
    i = parsed.next;
  }
  return { value: arr, next: i };
}

function parseNode(lines, index, minIndent) {
  const i = skip(lines, index);
  if (i >= lines.length || indentOf(lines[i]) < minIndent) return { value: null, next: i };
  const trimmed = lines[i].slice(indentOf(lines[i]));
  if (trimmed.startsWith('- ')) return parseList(lines, i, indentOf(lines[i]));
  return parseMap(lines, i, indentOf(lines[i]));
}

export function parseYaml(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  return parseNode(lines, 0, 0).value;
}

function same(actual, expected, where) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) fail(`${where} mismatch`);
}

function checkStep(step, spec, where) {
  const keys = ['name'];
  if ('uses' in spec) keys.push('uses');
  if ('with' in spec) keys.push('with');
  if ('id' in spec) keys.push('id');
  if ('env' in spec) keys.push('env');
  if ('run' in spec) keys.push('run');
  if ('if' in spec) keys.push('if');
  if (!step || step.name !== spec.name) fail(`${where}: missing step ${spec.name}`);
  for (const k of Object.keys(step)) {
    if (!keys.includes(k)) fail(`${where} ${spec.name}: forbidden key ${k}`);
  }
  for (const k of keys) if (!(k in step)) fail(`${where} ${spec.name}: missing ${k}`);
  if ('uses' in spec && step.uses !== spec.uses) fail(`${where} ${spec.name}: action is not the pinned sha`);
  if ('run' in spec && step.run !== spec.run) fail(`${where} ${spec.name}: run mismatch`);
  if ('if' in spec && step.if !== spec.if) fail(`${where} ${spec.name}: if mismatch`);
  if ('id' in spec && step.id !== spec.id) fail(`${where} ${spec.name}: id mismatch`);
  if ('with' in spec) same(step.with, spec.with, `${where} ${spec.name} with`);
  if ('env' in spec) same(step.env, spec.env, `${where} ${spec.name} env`);
}

function checkSteps(steps, specs, where) {
  if (!Array.isArray(steps)) fail(`${where}: steps missing`);
  if (steps.length !== specs.length) fail(`${where}: step count ${steps.length}`);
  specs.forEach((spec, n) => checkStep(steps[n], spec, where));
}

const docs = { if: DOCS_IF };

const SECRET_STEPS = [
  { name: 'Checkout code', uses: PINS.checkout, with: { 'persist-credentials': false } },
  { name: 'Setup Node.js', uses: PINS.node, with: { 'node-version': '22' } },
  { name: 'Secret scan', run: 'node scripts/nightly-audit.mjs --secrets-only' },
];

const CI_STEPS = [
  { name: 'Checkout code', uses: PINS.checkout, with: { 'persist-credentials': false, 'fetch-depth': 0 } },
  { name: 'Detect docs-only change', id: 'scope', env: SCOPE_ENV, run: DETECT_RUN },
  { name: 'Install pnpm', uses: PINS.pnpm, with: { version: '10.33.3' } },
  { name: 'Setup Node.js', uses: PINS.node, with: { 'node-version': '22', cache: 'pnpm' } },
  { name: 'Install dependencies', run: 'pnpm install --frozen-lockfile' },
  { name: 'Lint', run: 'pnpm lint' },
  { name: 'Typecheck', run: 'pnpm typecheck' },
  { name: 'Unit tests', run: 'pnpm test' },
  { name: 'Setup Supabase CLI', ...docs, uses: PINS.supabase, with: { version: '2.120.0' } },
  { name: 'Start local Supabase', ...docs, run: START_RUN },
  { name: 'Database tests', ...docs, run: 'pnpm test:db' },
  { name: 'Install Playwright Chromium', ...docs, run: 'pnpm exec playwright install --with-deps chromium' },
  { name: 'Write local Next.js env', ...docs, run: ENV_RUN },
  { name: 'E2E smoke', ...docs, run: 'pnpm test:e2e' },
  {
    name: 'Upload e2e screenshots',
    if: UPLOAD_IF,
    uses: PINS.upload,
    with: {
      name: 'e2e-screenshots',
      path: 'test-results/**/*.png\n/opt/cursor/artifacts/**/*.png',
      'if-no-files-found': 'ignore',
      'retention-days': 14,
    },
  },
];

function checkJob(job, where, timeout, steps) {
  if (!job) fail(`missing job ${where}`);
  for (const k of Object.keys(job)) {
    if (!['runs-on', 'timeout-minutes', 'steps'].includes(k)) fail(`${where}: forbidden key ${k}`);
  }
  if (job['runs-on'] !== 'ubuntu-latest') fail(`${where}: runs-on`);
  if (job['timeout-minutes'] !== timeout) fail(`${where}: timeout`);
  checkSteps(job.steps, steps, where);
}

export function assertCi(yamlText, pkg) {
  for (const [name, cmd] of Object.entries(PINNED_SCRIPTS)) {
    if (pkg?.scripts?.[name] !== cmd) fail(`package.json script ${name}`);
  }
  const doc = parseYaml(yamlText);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) fail('not a workflow map');
  for (const k of Object.keys(doc)) {
    if (!['name', 'on', 'permissions', 'concurrency', 'jobs'].includes(k)) fail(`forbidden key ${k}`);
  }
  if (doc.name !== 'CI') fail('name');
  const on = doc.on;
  if (!on || Array.isArray(on) || !('pull_request' in on) || !('push' in on) || !('merge_group' in on)) fail('push, pull_request and merge_group triggers');
  for (const k of Object.keys(on)) if (!['pull_request', 'push', 'merge_group'].includes(k)) fail(`on.${k}`);
  if (on.pull_request !== null) fail('pull_request paths or types filter');
  if (on.merge_group !== null) fail('merge_group types filter');
  same(on.push, { branches: ['main'] }, 'push');
  same(doc.permissions, { contents: 'read' }, 'permissions');
  same(doc.concurrency, {
    group: "ci-${{ github.workflow }}-${{ github.event_name == 'pull_request' && github.ref || github.sha }}",
    'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
  }, 'concurrency');
  const jobs = doc.jobs;
  if (!jobs || Array.isArray(jobs)) fail('jobs');
  same(Object.keys(jobs), ['secret-scan', 'ci'], 'jobs');
  checkJob(jobs['secret-scan'], 'secret-scan', 5, SECRET_STEPS);
  checkJob(jobs.ci, 'ci', 45, CI_STEPS); // 45 since the private-repo move (2-vCPU runner, 2026-12-03)
}

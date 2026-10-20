import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The workflow's grep -v -E pattern, read from ci.yml so the test cannot drift. */
function docsOnlyPattern() {
  const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
  const line = yml.split('\n').find((l) => l.includes('grep -v -E'));
  const match = line?.match(/grep -v -E '([^']+)'/);
  if (!match) throw new Error('docs-only grep not found');
  return new RegExp(match[1]);
}

function docsOnly(files) {
  if (files.length === 0) return false;
  const skip = docsOnlyPattern();
  return files.every((file) => skip.test(file));
}

describe('CI docs-only fast path (#74)', () => {
  it('skips only when every file is Markdown', () => {
    expect(docsOnly(['docs/DESIGN.md'])).toBe(true);
    expect(docsOnly(['docs/design/specs/DS-20.md', 'README.md'])).toBe(true);
    expect(docsOnly(['harness/progress/note.md'])).toBe(true);
  });

  it('runs the full pipeline when docs/ contains a non-Markdown file', () => {
    expect(docsOnly(['docs/design/mockups/gen.py'])).toBe(false);
    expect(docsOnly(['docs/design/mockups/page.html'])).toBe(false);
    expect(docsOnly(['docs/DESIGN.md', 'docs/design/mockups/map.png'])).toBe(false);
    expect(docsOnly(['docs/DESIGN.md', 'app/page.tsx'])).toBe(false);
    expect(docsOnly([])).toBe(false);
  });

  it('does not treat every path under docs/ as docs-only', () => {
    expect(docsOnlyPattern().source).toBe('^docs\\/.*\\.md$|\\.md$');
  });
});
